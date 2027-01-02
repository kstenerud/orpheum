// SPDX-License-Identifier: AGPL-3.0-or-later

package deployment

import (
	"path/filepath"
	"testing"
)

// The values file's reports_to is the core config's [reports] send_to, empty for production's, so
// staging sends its admin's reports to its own Connect (D920 §4).
func TestWrite_TheCoreSendsReportsWhereTheValuesFileSays(t *testing.T) {
	t.Parallel()
	for _, reportsTo := range []string{"", "https://api.example.com"} {
		dir := begun(t, Staging)
		values := filledValues(t, Staging)
		values.ReportsTo = reportsTo
		if err := Write(dir, values, runtime); err != nil {
			t.Fatal(err)
		}
		if got := decodeTOML(t, filepath.Join(dir, coreConfig))["reports"]["send_to"]; got != reportsTo {
			t.Errorf("reports_to %q wrote send_to %v", reportsTo, got)
		}
	}
}
