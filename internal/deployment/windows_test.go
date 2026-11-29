// SPDX-License-Identifier: AGPL-3.0-or-later

package deployment

import (
	"os"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// Only a Mac's and Windows's routes run the core in Docker's VM with its ports published; every other
// route's core shares the machine's network or names none (D589 §2, D594).
func TestInstallRoute_OnlyAMacsAndWindowssRunInDockersVM(t *testing.T) {
	t.Parallel()
	for _, route := range append(ComposeRoutes(), ByInstallScript, "") {
		want := route == ByMac || route == ByWindows
		if got := route.RunsInDockersVM(); got != want {
			t.Errorf("%q runs in Docker's VM: %v; want %v", route, got, want)
		}
	}
}

// Docker Desktop for Windows shares a folder of Windows into its VM over 9P, which the core refuses
// for SQLite's locking, so Windows's file holds the data in a named volume, in WSL's own filesystem:
// orpheum-folders and the core mount the whole of it, the node its own part, node/, alone; no folder
// of Windows holds data, and PATH_TO_APPDATA is not read (D594 §2).
func TestWindowsCompose_TheDataIsInAVolumeTheNodeMountingItsPartAlone(t *testing.T) {
	t.Parallel()
	text := composeLines(t, windowsComposeFile)
	volumes := serviceLists(text, "volumes:")
	if !slices.Contains(volumes["orpheum-folders"], windowsDataVolume+":/appdata") ||
		!slices.Contains(volumes["orpheum-core"], windowsDataVolume+":/var/lib/orpheum") {
		t.Errorf("orpheum-folders mounts %v, the core %v; want the data volume at /appdata and /var/lib/orpheum",
			volumes["orpheum-folders"], volumes["orpheum-core"])
	}
	node := "      - type: volume\n        source: " + windowsDataVolume + "\n        target: /var/lib/orpheum/node\n" +
		"        volume:\n          subpath: node\n"
	if !strings.Contains(text, node) {
		t.Errorf("%s: the node does not mount the data volume's node/ alone, %q", windowsComposeFile, node)
	}
	if strings.Contains(text, "PATH_TO_APPDATA") {
		t.Errorf("%s reads PATH_TO_APPDATA: its data is in a volume, not a folder of Windows", windowsComposeFile)
	}
	if !slices.Contains(strings.Split(text, "\n"), "name: orpheum") {
		t.Errorf("%s names no project, so its volumes' names hang on its folder's", windowsComposeFile)
	}
}

// A Windows path is no container's, so each media folder is mounted at a fixed path, /media/1 to
// /media/4, which start is given: the first refusing to start when it does not exist, another one not
// set mounting the empty volume and coming to start empty, so it is no folder (D594 §3).
func TestWindowsCompose_EachMediaFolderIsAtAFixedPathAndAnUnsetOneIsNone(t *testing.T) {
	t.Parallel()
	text := composeLines(t, windowsComposeFile)
	for _, want := range []string{
		"      - --media\n      - /media/1\n",
		"        source: ${ORPHEUM_MEDIA:?set ORPHEUM_MEDIA to the folder that holds your films and series}\n" +
			"        target: /media/1\n        read_only: true\n        bind:\n          create_host_path: false\n",
	} {
		if !strings.Contains(text, want) {
			t.Errorf("%s does not say %q", windowsComposeFile, want)
		}
	}
	for number := 2; number <= mediaFolders; number++ {
		name, mountedAt := "ORPHEUM_MEDIA_"+strconv.Itoa(number), WindowsMediaPath(number)
		for _, want := range []string{
			"      - --media\n      - ${" + name + ":+" + mountedAt + "}\n",
			"      - ${" + name + ":-" + windowsEmptyVolume + "}:" + mountedAt + ":ro\n",
		} {
			if !strings.Contains(text, want) {
				t.Errorf("%s does not say %q: %s at %s, or the empty volume, and given to start only when set",
					windowsComposeFile, want, name, mountedAt)
			}
		}
	}
}

// The install guide's Mac and Windows parts tell a household that a forward made by hand on its router
// points at the away port, 8445, never the HTTPS or plain port at home, as a request on those counts
// as at home there (D593 §5, §6; D594).
func TestInstallGuide_AMacsAndWindowssHandMadeForwardPointsAtTheAwayPort(t *testing.T) {
	t.Parallel()
	page, err := os.ReadFile(installPage)
	if err != nil {
		t.Fatal(err)
	}
	for _, heading := range []string{"\n### On a Mac\n", "\n### On Windows\n"} {
		_, section, found := strings.Cut(string(page), heading)
		if !found {
			t.Errorf("%s has no %q section", installPage, strings.TrimSpace(heading))
			continue
		}
		if next := strings.Index(section, "\n### "); next >= 0 {
			section = section[:next]
		}
		if !strings.Contains(section, "port `"+strconv.Itoa(VMAwayPort)+"`") ||
			!strings.Contains(section, "never `"+strconv.Itoa(ComposeHTTPSPort)+"`") {
			t.Errorf("%s's %s section does not say a forward made by hand points at port `%d`, never `%d`",
				installPage, strings.TrimSpace(heading), VMAwayPort, ComposeHTTPSPort)
		}
	}
}

// Windows gives the node no /dev/dri, so Windows's file offers no GPU lines to uncomment, nor the
// render group's variable they read (D594 §4).
func TestWindowsCompose_OffersNoGPU(t *testing.T) {
	t.Parallel()
	text, err := os.ReadFile(windowsComposeFile)
	if err != nil {
		t.Fatal(err)
	}
	for _, unwanted := range []string{"/dev/dri", "RENDER_GID"} {
		if strings.Contains(string(text), unwanted) {
			t.Errorf("%s names %s, which Windows has none of", windowsComposeFile, unwanted)
		}
	}
}
