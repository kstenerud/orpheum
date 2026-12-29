// SPDX-License-Identifier: AGPL-3.0-or-later

package backup

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// manifestVersion is the manifest's format, which a manifest of another is not read as.
const manifestVersion = 1

// manifest is what a backup says of itself, as JSON, the first entry of its archive
// (instancedir.BackupManifestName): its kind, when it was made, with the zone its name's local time is
// in (web-restore.md §5, D864 §1); its database's SHA-256; its mark, by a key derived from secret.key,
// over that hash and its kind, which alone says this server made it (file-picker.md §10); and the
// server's keys sealed by the key the backups password made, naming the database too, once an admin
// chose that password (D864 §2). What it says of itself but the mark and the keys proves nothing: a
// planted backup can say anything.
type manifest struct {
	Version        int    `json:"version"`
	Kind           string `json:"kind"`
	MadeAt         string `json:"madeAt"`
	Zone           string `json:"zone"`
	DatabaseSHA256 string `json:"databaseSha256"`
	Mark           []byte `json:"mark,omitempty"`
	Keys           []byte `json:"keys,omitempty"`
}

// makeManifest is the manifest of the backup how makes, whose database is the snapshot snapshotName in
// the backups directory: marked when there is a secret.key, the keys sealed inside when how.sealer has
// the backups password.
func makeManifest(
	ctx context.Context, directories *instancedir.Directories, snapshotName string, how writing,
) ([]byte, error) {
	databaseSHA256, err := directories.BackupFileSHA256(ctx, snapshotName)
	if err != nil {
		return nil, err
	}
	made := manifest{
		Version: manifestVersion, Kind: how.kind, MadeAt: how.zone.Of(how.madeAt).Format(time.RFC3339),
		Zone: how.zone.Name(), DatabaseSHA256: hex.EncodeToString(databaseSHA256[:]),
	}
	keys, err := serverKeyFiles(directories)
	if err != nil {
		return nil, err
	}
	if contents, isKey := keys[secrets.KeyFileName]; isKey {
		key, keyErr := secrets.ParseKeyFile(contents)
		if keyErr != nil {
			return nil, fmt.Errorf("read %s to mark the backup: %w", secrets.KeyFileName, keyErr)
		}
		made.Mark = key.MarkBackup(how.kind, databaseSHA256)
	}
	if how.sealer != nil {
		sealed, sealErr := how.sealer.SealBackupKeysFor(ctx, keys, databaseSHA256)
		switch {
		case errors.Is(sealErr, secrets.ErrNotSet) || errors.Is(sealErr, secrets.ErrNeedsReentry):
			// No password chosen, or none the server can use: the backup holds no sealed keys.
		case sealErr != nil:
			return nil, fmt.Errorf("seal the keys inside the backup: %w", sealErr)
		default:
			made.Keys = sealed
		}
	}
	encoded, err := json.Marshal(made)
	if err != nil {
		return nil, fmt.Errorf("encode the backup's manifest: %w", err)
	}
	return encoded, nil
}

// madeHere is the kind of backup this server's key, or the key before it while it keeps that one
// (secret-previous.key), marked a backup of manifest whose database, as read, has databaseSHA256; empty
// when no key of this server's made the mark, as for another server's backup, one planted or altered,
// one made before the mark, or this server with no key yet (file-picker.md §10). The manifest's own
// hash is not trusted: the mark is checked against the database's.
func madeHere(directories *instancedir.Directories, read manifest, databaseSHA256 [sha256.Size]byte) (string, error) {
	if len(read.Mark) == 0 {
		return "", nil
	}
	for _, name := range []string{secrets.KeyFileName, secrets.PreviousKeyFileName} {
		contents, err := directories.ReadPersistentFile(name)
		if errors.Is(err, instancedir.ErrNotFound) {
			continue
		}
		if err != nil {
			return "", err
		}
		key, err := secrets.ParseKeyFile(contents)
		if err != nil {
			continue // a key this server cannot read made no mark it can check
		}
		if key.IsBackupMarkOf(read.Kind, databaseSHA256, read.Mark) {
			return read.Kind, nil
		}
	}
	return "", nil
}

// readManifest reads the manifest a backup at archivePath holds; false when it holds none, as one made
// before manifests, or one this release does not read, which is a backup whose origin can't be checked,
// not a backup refused.
func readManifest(ctx context.Context, archivePath string) (manifest, bool, error) {
	contents, err := instancedir.ReadBackupManifest(ctx, archivePath)
	if err != nil || contents == nil {
		return manifest{}, false, err
	}
	var read manifest
	isRead := strictjson.Unmarshal(contents, &read) == nil // one not read is no manifest, and no failure
	if !isRead || read.Version != manifestVersion {
		return manifest{}, false, nil
	}
	return read, true, nil
}

// serverKeyFiles are the server's keys there are in the persistent directory, by name: those the keys'
// file and the keys sealed inside a backup hold (keysFileNames).
func serverKeyFiles(directories *instancedir.Directories) (map[string][]byte, error) {
	files := map[string][]byte{}
	for _, name := range keysFileNames() {
		contents, err := directories.ReadPersistentFile(name)
		if errors.Is(err, instancedir.ErrNotFound) {
			continue
		}
		if err != nil {
			return nil, err
		}
		files[name] = contents
	}
	return files, nil
}
