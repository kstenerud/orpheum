// SPDX-License-Identifier: AGPL-3.0-or-later

package deployment

import (
	"slices"
	"strings"
	"testing"
)

// Windows's file alone has the core write a copy of each backup to a folder of Windows beside it,
// mounted at /backups, which outlives the data volume; orpheum-folders mounts it too, to give it to
// the server's user (TestWindowsCompose_TheBackupsFolderIsGivenToTheServersUser), the node never, and
// every other route's file has neither (D595).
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
			mayMount := service == "orpheum-core" || service == "orpheum-folders"
			if !mayMount && slices.ContainsFunc(mounted, func(each string) bool {
				return strings.Contains(each, "/backups")
			}) {
				t.Errorf("%s: %s mounts the backups folder; only the core writes it, and orpheum-folders gives it",
					route.PublishedPath(), service)
			}
		}
	}
}

// Windows's orpheum-folders mounts the backups folder and gives it to the server's user before the
// volumes, a folder it cannot give not stopping the start: Docker, restarted while the folder is
// deleted, makes it root's, and every copy then failed until someone deleted it again with the server
// down (measured on the Windows VM, 2026-11-30; D595 §7).
func TestWindowsCompose_TheBackupsFolderIsGivenToTheServersUser(t *testing.T) {
	t.Parallel()
	const mount = "${ORPHEUM_BACKUPS:-./backups}:/backups"
	const give = "&& { chown ${APPUSER_PUID:-1000}:${APPUSER_PGID:-100} /backups || true; } &&"
	for _, route := range ComposeRoutes() {
		text := householdCompose(t, "../../"+route.PublishedPath())
		isWindows := route == ByWindows
		hasMount := slices.Contains(serviceLists(text, "volumes:")["orpheum-folders"], mount)
		hasGive := strings.Contains(text, give)
		if hasMount != isWindows || hasGive != isWindows {
			t.Errorf("%s: orpheum-folders mounts %s %v, gives /backups to the user %v; want both %v",
				route.PublishedPath(), mount, hasMount, hasGive, isWindows)
		}
	}
}
