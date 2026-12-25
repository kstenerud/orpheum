// SPDX-License-Identifier: AGPL-3.0-or-later

package backup

import (
	"context"
	"errors"
	"fmt"
	"path/filepath"
	"slices"

	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/core/secrets"
)

// KeysFileName is the keys' file beside the backup copies: the server's keys, which no copy holds,
// sealed by a password an admin chose (D861 §4).
const KeysFileName = "orpheum-keys.sealed"

// KeysSealer keeps the key the keys' file is sealed by, which Argon2id made from the password an admin
// chose, and seals the keys with it: secrets.Store.
type KeysSealer interface {
	SetBackupKeysPassword(ctx context.Context, password secrets.Value, setByUserID *int64) error
	HasBackupKeysPassword(ctx context.Context) (bool, error)
	SealBackupKeys(ctx context.Context, files map[string][]byte) ([]byte, error)
}

// SealKeysWith has the service write the keys' file beside each copy, sealed by sealer, once an admin
// chose its password. Set before the server answers requests.
func (service *Service) SealKeysWith(sealer KeysSealer) {
	service.keys = sealer
}

// SetKeysPassword makes the key the keys' file is sealed by from password, which is never kept, and
// writes the keys' file again with it, so the file the password a person last chose opens is the
// one there (D861 §4). A file that cannot be written is a copy that failed: said, and the password
// stands.
func (service *Service) SetKeysPassword(ctx context.Context, password secrets.Value, setByUserID *int64) error {
	if service.keys == nil {
		return errors.New("the server keeps no key for the keys' file")
	}
	service.mutex.Lock()
	defer service.mutex.Unlock()
	if err := service.keys.SetBackupKeysPassword(ctx, password, setByUserID); err != nil {
		return err
	}
	if copies := service.copiesFor(ctx); copies != nil {
		_, err := service.writeKeysFile(ctx, copies)
		service.sayCopy(ctx, err)
	}
	return nil
}

// HasKeysPassword says whether the keys are copied beside the backups: an admin chose the keys' file's
// password, and the server can still use the key it made from it. Until then no keys are copied.
func (service *Service) HasKeysPassword(ctx context.Context) (bool, error) {
	if service.keys == nil {
		return false, nil
	}
	return service.keys.HasBackupKeysPassword(ctx)
}

// writeKeysFile writes the keys' file into copies, the server's keys sealed by the key the password
// made, and says whether it did: not while no password is chosen, when no keys are copied.
func (service *Service) writeKeysFile(ctx context.Context, copies *instancedir.BackupCopies) (bool, error) {
	if service.keys == nil {
		return false, nil
	}
	files := map[string][]byte{}
	for _, name := range keysFileNames() {
		contents, err := service.directories.ReadPersistentFile(name)
		if errors.Is(err, instancedir.ErrNotFound) {
			continue
		}
		if err != nil {
			return false, err
		}
		files[name] = contents
	}
	sealed, err := service.keys.SealBackupKeys(ctx, files)
	if errors.Is(err, secrets.ErrNotSet) || errors.Is(err, secrets.ErrNeedsReentry) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("seal the keys' file: %w", err)
	}
	if err = copies.Write(KeysFileName, sealed); err != nil {
		return false, fmt.Errorf("write the keys' file: %w", err)
	}
	return true, nil
}

// keysFileNames are the files the keys' file holds: the server's keys, but never what no backup holds.
func keysFileNames() []string {
	return slices.DeleteFunc(serverKeys(), func(name string) bool { return slices.Contains(neverBackedUp(), name) })
}

// keysFileBeside is the keys' file beside the backup at sourcePath, and false when there is none.
func keysFileBeside(sourcePath string) (string, bool, error) {
	path := filepath.Join(filepath.Dir(sourcePath), KeysFileName)
	if _, err := instancedir.ReadFileBeside(path); errors.Is(err, instancedir.ErrNotFound) {
		return "", false, nil
	} else if err != nil {
		return "", false, err
	}
	return path, true, nil
}

// ErrNotTheServersKey is a keys' file that holds a file that is not one of the server's keys.
var ErrNotTheServersKey = errors.New("the keys' file holds a file that is not one of the server's keys")

// OpenKeys opens the keys' file the plan found with password, and returns the plan with the keys it
// installs, which Restore writes in place of the instance's own; secrets.ErrWrongKeysPassword when the
// password does not open it. It changes nothing.
func (plan Plan) OpenKeys(password secrets.Value) (Plan, error) {
	if plan.KeysFilePath == "" {
		return plan, errors.New("there is no keys' file beside the backup")
	}
	file, err := instancedir.ReadFileBeside(plan.KeysFilePath)
	if err != nil {
		return plan, err
	}
	files, err := secrets.OpenBackupKeys(file, password)
	if err != nil {
		return plan, fmt.Errorf("%s: %w", plan.KeysFilePath, err)
	}
	for name := range files {
		if !slices.Contains(keysFileNames(), name) {
			return plan, fmt.Errorf("%s holds %q: %w", plan.KeysFilePath, name, ErrNotTheServersKey)
		}
	}
	plan.keys = files
	return plan, nil
}

// installKeys writes the keys a keys' file held into the persistent directory, and removes each of
// the server's keys it did not hold, which were this machine's and belong with keys it no longer has.
func installKeys(directories *instancedir.Directories, keys map[string][]byte) error {
	for _, name := range keysFileNames() {
		contents, isHeld := keys[name]
		var err error
		if isHeld {
			err = directories.WritePersistentFile(name, contents)
		} else {
			err = directories.RemovePersistentFile(name)
		}
		if err != nil {
			return fmt.Errorf("install the keys: %w", err)
		}
	}
	return nil
}
