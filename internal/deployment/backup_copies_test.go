// SPDX-License-Identifier: AGPL-3.0-or-later

package deployment

import (
	"slices"
	"strings"
	"testing"
)

// Windows's file alone has the core write a copy of each backup to a folder of Windows beside it,
// mounted at /backups, which outlives the data volume; no other service mounts the folder, so
// orpheum-folders never changes its owner, and every other route's file has neither (D595).
func TestWindowsCompose_AloneCopiesEachBackupToAFolderBesideIt(t *testing.T) {
	t.Parallel()
	const flag, mount = "      - --backup-copies\n      - /backups\n", "${ORPHEUM_BACKUPS:-./backups}:/backups"
	for _, route := range ComposeRoutes() {
		text := householdCompose(t, "../../"+route.PublishedPath())
		volumes := serviceLists(text, "volumes:")
		isWindows := route == ByWindows
		hasFlag, hasMount := strings.Contains(text, flag), slices.Contains(volumes["orpheum-core"], mount)
		if hasFlag != isWindows || hasMount != isWindows {
			t.Errorf("%s: passes --backup-copies /backups %v, mounts %s %v; want both %v",
				route.PublishedPath(), hasFlag, mount, hasMount, isWindows)
		}
		for service, mounted := range volumes {
			if service != "orpheum-core" && slices.ContainsFunc(mounted, func(each string) bool {
				return strings.Contains(each, "/backups")
			}) {
				t.Errorf("%s: %s mounts the backups folder; only the core writes it", route.PublishedPath(), service)
			}
		}
	}
}
