// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"bytes"
	"net"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/relay"
)

// releasedDiscoveryFile is the name each frozen version of deploy/discovery/compose.yaml has, under
// releasedComposeDir's discovery-v<n> (scripts/check_released_compose.py).
const releasedDiscoveryFile = "discovery.yaml"

// discoveryEnvironments are what a household's .env beside the discovery's compose file may say: the
// least it starts with, and every variable set.
var discoveryEnvironments = []map[string]string{
	{"DISCOVERY_STATE": "/srv/discovery"},
	{
		"DISCOVERY_STATE": "/srv/discovery", "RELAY_STATE": "/srv/relay", "COMPOSE_PROFILES": "relay",
		"ORPHEUM_TAG": "v0.9.0",
	},
}

// composeConfigLine is a line of a config file a compose file's comments tell the household to write.
var composeConfigLine = regexp.MustCompile(`^# {3}([a-z_]+ = .+)$`)

// configsInComments are the config files a compose file's comments spell out, each a run of lines
// of `key = value`, in the file's order.
func configsInComments(t *testing.T, name string) []string {
	t.Helper()
	raw, err := os.ReadFile(name)
	if err != nil {
		t.Fatal(err)
	}
	var configs []string
	isInside := false
	for line := range strings.SplitSeq(string(raw), "\n") {
		match := composeConfigLine.FindStringSubmatch(line)
		switch {
		case match == nil:
			isInside = false
		case isInside:
			configs[len(configs)-1] += match[1] + "\n"
		default:
			configs, isInside = append(configs, match[1]+"\n"), true
		}
	}
	return configs
}

// configNaming is the one of configs that sets key, which only one of a file's does.
func configNaming(t *testing.T, configs []string, key string) string {
	t.Helper()
	for _, config := range configs {
		if strings.HasPrefix(config, key+" = ") || strings.Contains(config, "\n"+key+" = ") {
			return config
		}
	}
	t.Fatalf("no config in the file's comments sets %s: %q", key, configs)
	return ""
}

// commandWithConfigAt is a service's arguments after its command's name, its --config pointing at a
// file holding config; the service must mount a file, read-only, at the path the compose file gave it.
func commandWithConfigAt(t *testing.T, service *releasedService, config string) []string {
	t.Helper()
	given := ""
	arguments := append([]string{}, service.command[1:]...)
	for index, argument := range arguments {
		if argument != "--config" || index+1 == len(arguments) {
			continue
		}
		given = arguments[index+1]
		arguments[index+1] = filepath.Join(t.TempDir(), path.Base(given))
		if err := os.WriteFile(arguments[index+1], []byte(config), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	if mount, isThere := service.mountAt(given); !isThere || !mount.isReadOnly {
		t.Fatalf("the command %q reads its config at %q, mounted as %+v; want a file there, read-only",
			service.command, given, mount)
	}
	return arguments
}

// Every compose file a release sent a household to run its own discovery from, and its relay beside,
// still starts both: each command line is taken, the config its comments spell out is read whole, and
// each finds its state, its port and its certificate where the file mounts or publishes one. A
// household keeps the file on its VPS as it keeps the server's (D455, D603, D604).
func TestReleasedCompose_EveryReleasedDiscoveryFileStillStartsThisDiscoveryAndRelay(t *testing.T) {
	t.Parallel()
	for _, version := range releasedFolders(t, "discovery-v") {
		name := filepath.Join(releasedComposeDir, version, releasedDiscoveryFile)
		for index, environment := range discoveryEnvironments {
			t.Run(version+"/env"+strconv.Itoa(index), func(t *testing.T) {
				t.Parallel()
				services := releasedServices(composeResolved(t, name, environment))
				discovery, relayService := services["orpheum-discovery"], services["orpheum-relay"]
				if discovery == nil || relayService == nil {
					t.Fatalf("services %v; want orpheum-discovery and orpheum-relay", services)
				}
				configs := configsInComments(t, name)
				state := checkReleasedDiscovery(t, discovery, configNaming(t, configs, "issuer"))
				checkReleasedRelay(t, relayService, configNaming(t, configs, "mode"), state)
			})
		}
	}
}

// checkReleasedDiscovery checks that this discovery starts from a frozen file's service and the
// config beside it, and is where the service keeps the discovery's state.
func checkReleasedDiscovery(t *testing.T, service *releasedService, config string) releasedMount {
	t.Helper()
	if len(service.command) == 0 || service.command[0] != "discovery" {
		t.Fatalf("the discovery's command %q; want discovery's", service.command)
	}
	arguments := commandWithConfigAt(t, service, config)
	var stderr bytes.Buffer
	read, status := discoveryConfigFromFlags("orpheum discovery", invocation{arguments: arguments, stderr: &stderr})
	if status != exitSuccess {
		t.Fatalf("discovery refuses the command line %q with the config %q: %s", service.command[1:], config,
			stderr.String())
	}
	state, isThere := service.mountAt(read.stateDir)
	if !isThere || state.isReadOnly {
		t.Errorf("the discovery's state_dir %s is mounted as %+v; want a folder there it can write",
			read.stateDir, state)
	}
	_, port, err := net.SplitHostPort(read.listen)
	if err != nil {
		t.Fatalf("the discovery's listen %q: %v", read.listen, err)
	}
	if want := "443:" + port + "/tcp"; len(service.ports) != 1 || service.ports[0] != want {
		t.Errorf("the discovery publishes %q; want %q alone: the VPS's port 443 to where it listens",
			service.ports, want)
	}
	return state
}

// checkReleasedRelay checks that this relay starts from a frozen file's service and the config beside
// it, as a household's, its certificate read from the discovery's state.
func checkReleasedRelay(t *testing.T, service *releasedService, config string, discoveryState releasedMount) {
	t.Helper()
	if len(service.command) == 0 || service.command[0] != "relay" {
		t.Fatalf("the relay's command %q; want relay's", service.command)
	}
	arguments := commandWithConfigAt(t, service, config)
	var stderr bytes.Buffer
	call := invocation{arguments: arguments, stderr: &stderr}
	configPath, status := relayConfigFlag("orpheum relay", call)
	if status != exitSuccess {
		t.Fatalf("relay refuses the command line %q: %s", service.command[1:], stderr.String())
	}
	read, _, err := loadRelayConfig(configPath, call)
	if err != nil {
		t.Fatalf("relay refuses the config %q: %v", config, err)
	}
	if read.Mode != relay.ModeHousehold {
		t.Errorf("the relay's mode %q; want a household's", read.Mode)
	}
	if mount, isThere := service.mountAt(read.StateDir); !isThere || mount.isReadOnly {
		t.Errorf("the relay's state_dir %s is mounted as %+v; want a folder there it can write", read.StateDir, mount)
	}
	for _, file := range []string{read.CertificateFile, read.KeyFile} {
		mount, isThere := service.mountAt(path.Dir(file))
		isTheDiscoverys := mount.source == discoveryState.source && mount.target == discoveryState.target
		if !isThere || !mount.isReadOnly || !isTheDiscoverys {
			t.Errorf("the relay reads %s from the mount %+v; want the discovery's state %+v, read-only",
				file, mount, discoveryState)
		}
	}
}
