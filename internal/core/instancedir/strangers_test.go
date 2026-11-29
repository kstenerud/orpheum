// SPDX-License-Identifier: AGPL-3.0-or-later

package instancedir

import (
	"os"
	"path/filepath"
	"testing"
)

// Strangers' reports are kept in a private directory of the cache's (D591 §2), which a second
// opening finds again rather than refusing.
func TestOpenStrangerReports_IsAPrivateDirectoryOfTheCaches(t *testing.T) {
	t.Parallel()
	directories := prepareTemporaryDirectories(t)
	for range 2 {
		reports, err := directories.OpenStrangerReports()
		if err != nil {
			t.Fatal(err)
		}
		if err = reports.Close(); err != nil {
			t.Fatal(err)
		}
	}
	info, err := os.Stat(filepath.Join(directories.cacheDirectory, strangerReportsDirectoryName))
	if err != nil {
		t.Fatal(err)
	}
	if !info.IsDir() || info.Mode().Perm() != directoryMode {
		t.Errorf("the strangers' reports' directory is %v, want a directory of mode 0700", info.Mode())
	}
}
