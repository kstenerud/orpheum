// SPDX-License-Identifier: AGPL-3.0-or-later

package secrets

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"

	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// ErrRestoreKeysUnopened is a restore order's keys that do not open under this key for this order: the
// secret.key they were sealed under is not the one there now, or the order's keys are another's.
var ErrRestoreKeysUnopened = errors.New("the restore order's keys do not open under this server's key")

// SealRestoreKeys seals files, the server's keys a backup's sealed keys opened to, under key for the
// restore order restoreID alone, so the order a request writes holds them for the start that carries
// it out and no one reading the restore directory reads them (file-picker.md §9.3).
func (key Key) SealRestoreKeys(random io.Reader, restoreID string, files map[string][]byte) ([]byte, error) {
	plain, err := json.Marshal(files)
	if err != nil {
		return nil, fmt.Errorf("encode the restore's keys: %w", err)
	}
	return key.sealBound(random, restoreKeysIdentity(restoreID), plain)
}

// OpenRestoreKeys opens what SealRestoreKeys sealed under key for the same order;
// ErrRestoreKeysUnopened otherwise.
func (key Key) OpenRestoreKeys(restoreID string, sealed []byte) (map[string][]byte, error) {
	plain, err := key.openBound(restoreKeysIdentity(restoreID), sealed)
	if err != nil {
		return nil, ErrRestoreKeysUnopened
	}
	var files map[string][]byte
	if err = strictjson.Unmarshal(plain, &files); err != nil {
		return nil, ErrRestoreKeysUnopened
	}
	return files, nil
}

// restoreKeysIdentity is the bound identity a restore order's keys are sealed for, in a namespace no
// row's identity has.
func restoreKeysIdentity(restoreID string) string {
	return "restore order\x00" + restoreID
}
