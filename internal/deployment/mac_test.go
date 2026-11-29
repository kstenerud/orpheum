// SPDX-License-Identifier: AGPL-3.0-or-later

package deployment

import (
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

// On Docker Desktop for Mac a folder of the Mac shared into Docker's VM refuses a socket's chmod, so
// the core never turns healthy: a Mac's file holds the sockets in one named volume that orpheum-folders
// gives the user, and the core and the node both mount, and no folder of the machine there (D589 §2).
func TestMacCompose_TheSocketsAreInOneVolumeEveryServiceMounts(t *testing.T) {
	t.Parallel()
	text := householdCompose(t, macComposeFile)
	volumes := serviceLists(text, "volumes:")
	for _, service := range []string{"orpheum-folders", "orpheum-core", "orpheum-node"} {
		var atRun []string
		for _, mount := range volumes[service] {
			if strings.HasSuffix(mount, ":/run/orpheum") {
				atRun = append(atRun, mount)
			}
		}
		if want := []string{macRunVolume + ":/run/orpheum"}; !slices.Equal(atRun, want) {
			t.Errorf("%s mounts %v at /run/orpheum; want %v alone", service, atRun, want)
		}
	}
	if !slices.Equal(volumes[""], []string{macRunVolume}) {
		t.Errorf("the file's volumes are %v; want %s alone", volumes[""], macRunVolume)
	}
	if !strings.Contains(text, "/run/orpheum\"]") || strings.Contains(text, "/appdata/run") {
		t.Error("orpheum-folders does not give /run/orpheum to the user, or still makes the data folder's run/")
	}
	docker := householdCompose(t, "../../deploy/docker/compose.yaml")
	if !strings.Contains(docker, "/orpheum/run:/run/orpheum") {
		t.Error("the docker route's file no longer mounts the data folder's run/; it is not the Mac's to change")
	}
}

// Docker Desktop for Mac's host network is its VM's, which no browser reaches, so a Mac's core is in
// a network of its own and publishes its ports: plain HTTP at home, this Mac's port on its loopback
// alone, HTTPS and WebRTC's start port, TCP and UDP, and HTTPS for the internet alone, the away port
// the core is started with, as Docker hands it every request from one address (D593 §4). The node
// keeps no network (D589 §2).
func TestMacCompose_TheCorePublishesItsPortsAndTheNodeHasNoNetwork(t *testing.T) {
	t.Parallel()
	text := householdCompose(t, macComposeFile)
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
