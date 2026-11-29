// SPDX-License-Identifier: AGPL-3.0-or-later

package deployment

import (
	"path"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// serviceLists are the entries of each service's list under key (volumes:, ports:), by service, and
// of the top level's key itself under "", each trimmed and with its "- " and quotes taken off.
func serviceLists(text, key string) map[string][]string {
	lists := map[string][]string{}
	section, service, current := "", "", ""
	for line := range strings.SplitSeq(text, "\n") {
		trimmed := strings.TrimSpace(line)
		if trimmed == "" || strings.HasPrefix(trimmed, "#") {
			continue
		}
		switch indent := len(line) - len(strings.TrimLeft(line, " ")); {
		case indent == 0:
			section, service, current = trimmed, "", ""
		case section == key && indent == 2:
			lists[""] = append(lists[""], strings.TrimSuffix(trimmed, ":"))
		case section != "services:":
		case indent == 2:
			service, current = strings.TrimSuffix(trimmed, ":"), ""
		case indent == 4:
			current = trimmed
		case current == key && strings.HasPrefix(trimmed, "- "):
			lists[service] = append(lists[service], strings.Trim(strings.TrimPrefix(trimmed, "- "), `"'`))
		}
	}
	return lists
}

// vmComposeFiles are the files whose core runs in Docker's VM with its ports published, a Mac's and
// Windows's (InstallRoute.RunsInDockersVM), by the path the tests read them at, each with the named
// volumes it declares.
var vmComposeFiles = map[string][]string{
	macComposeFile:     {vmRunVolume},
	windowsComposeFile: {vmRunVolume, windowsDataVolume, windowsEmptyVolume},
}

// On Docker Desktop for Mac, and for Windows, a folder of the machine shared into Docker's VM refuses
// a socket's chmod, so the core never turns healthy: such a file holds the sockets in one named volume
// that orpheum-folders gives the user, and the core and the node both mount, and no folder of the
// machine there (D589 §2, D594 §2).
func TestMacCompose_TheSocketsAreInOneVolumeEveryServiceMounts(t *testing.T) {
	t.Parallel()
	for name, declared := range vmComposeFiles {
		text := householdCompose(t, name)
		volumes := serviceLists(text, "volumes:")
		for _, service := range []string{"orpheum-folders", "orpheum-core", "orpheum-node"} {
			var atRun []string
			for _, mount := range volumes[service] {
				if strings.HasSuffix(mount, ":/run/orpheum") {
					atRun = append(atRun, mount)
				}
			}
			if want := []string{vmRunVolume + ":/run/orpheum"}; !slices.Equal(atRun, want) {
				t.Errorf("%s: %s mounts %v at /run/orpheum; want %v alone", name, service, atRun, want)
			}
		}
		if !slices.Equal(volumes[""], declared) {
			t.Errorf("%s: the file's volumes are %v; want %v", name, volumes[""], declared)
		}
		if !strings.Contains(text, "/run/orpheum\"]") || strings.Contains(text, "/appdata/run") {
			t.Errorf("%s: orpheum-folders does not give /run/orpheum to the user, or still makes the data "+
				"folder's run/", name)
		}
	}
	docker := householdCompose(t, "../../deploy/docker/compose.yaml")
	if !strings.Contains(docker, "/orpheum/run:/run/orpheum") {
		t.Error("the docker route's file no longer mounts the data folder's run/; it is not the Mac's to change")
	}
}

// Docker Desktop's host network, on a Mac or Windows, is its VM's, which no browser reaches, so such a
// core is in a network of its own and publishes its ports: plain HTTP at home, this machine's port on
// its loopback alone, HTTPS and WebRTC's start port, TCP and UDP, and HTTPS for the internet alone,
// the away port the core is started with, as Docker hands it every request from one address (D593 §4,
// D594 §1). The node keeps no network (D589 §2).
func TestMacCompose_TheCorePublishesItsPortsAndTheNodeHasNoNetwork(t *testing.T) {
	t.Parallel()
	for name := range vmComposeFiles {
		t.Run(path.Base(path.Dir(name)), func(t *testing.T) {
			t.Parallel()
			coreInDockersVM(t, householdCompose(t, name))
		})
	}
}

// coreInDockersVM checks a file's core publishes its ports and its node has no network.
func coreInDockersVM(t *testing.T, text string) {
	t.Helper()
	services := composeServices(text)
	core, node := services["orpheum-core"], services["orpheum-node"]
	if core == nil || node == nil {
		t.Fatalf("services %v; want orpheum-core and orpheum-node", services)
	}
	if core.networkMode != "" || !core.isPublishing {
		t.Errorf("the core's network_mode %q, publishing %v; want none and publishing", core.networkMode,
			core.isPublishing)
	}
	if node.networkMode != "none" || node.isPublishing {
		t.Errorf("the node's network_mode %q, publishing %v; want none, not publishing", node.networkMode,
			node.isPublishing)
	}
	start := StartingValues(Release).HTTP
	http := "${ORPHEUM_HTTP_PORT:-" + strconv.Itoa(start.Port) + "}"
	thisMachine := "${ORPHEUM_THIS_MACHINE_PORT:-" + strconv.Itoa(start.ThisMachinePort) + "}"
	https := strconv.Itoa(ComposeHTTPSPort)
	want := []string{
		http + ":" + http, "127.0.0.1:" + thisMachine + ":" + thisMachine, https + ":" + https,
		https + ":" + https + "/udp", "8445:8445",
	}
	if got := serviceLists(text, "ports:")["orpheum-core"]; !slices.Equal(got, want) {
		t.Errorf("the core publishes %v; want %v", got, want)
	}
	if !strings.Contains(text, "      - --away-port\n      - \"8445\"\n") {
		t.Error("the core is not started with --away-port 8445, the port the file publishes for away")
	}
}
