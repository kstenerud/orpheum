// SPDX-License-Identifier: AGPL-3.0-or-later

package instancedir

import (
	"fmt"
	"os"

	"github.com/kstenerud/orpheum/internal/platform/readonly"
)

// strangerReportsDirectoryName is the cache directory's directory of strangers' reports (D591 §2):
// in the cache, as what a backup leaves out, since what a stranger wrote is not the instance's to
// keep.
const strangerReportsDirectoryName = "stranger-reports"

// OpenStrangerReports opens the directory the reports of pages with no sign-in are kept in (D591 §2),
// creating it with mode 0700 when it is missing, as an os.Root its caller holds and closes.
func (directories *Directories) OpenStrangerReports() (*os.Root, error) {
	cache, err := os.OpenRoot(directories.cacheDirectory)
	if err != nil {
		return nil, fmt.Errorf("open the cache directory: %w", err)
	}
	defer readonly.Close(cache)
	if err = cache.MkdirAll(strangerReportsDirectoryName, directoryMode); err != nil {
		return nil, fmt.Errorf("create %s: %w", strangerReportsDirectoryName, err)
	}
	reports, err := cache.OpenRoot(strangerReportsDirectoryName)
	if err != nil {
		return nil, fmt.Errorf("open %s: %w", strangerReportsDirectoryName, err)
	}
	return reports, nil
}
