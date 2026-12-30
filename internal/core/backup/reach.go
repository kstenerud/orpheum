// SPDX-License-Identifier: AGPL-3.0-or-later

package backup

import (
	"context"
	"errors"
	"fmt"
	"net"
	"slices"
	"strconv"

	"github.com/BurntSushi/toml"

	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// The persistent files that say where the server is reached: the core's config, and the network
// settings the Network page keeps, which every start writes into it (deployment.NetworkFile).
const (
	configFileName  = "config.toml"
	networkFileName = "network.toml"
)

// reachFileCeiling is the most of a reach file a check reads: either is a few hundred bytes.
const reachFileCeiling = 1 << 20

// Reach is where a server is reached, as its config and network settings say: the names and ports a
// page that was open on it comes back to (file-picker.md §9.3).
type Reach struct {
	Domain          string
	HTTPSListen     string
	HTTPSAwayListen string
	Listen          string
	HostNames       []string
	HTTPSPort       int
	WebRTCPort      int
}

// reachFiles is the part of the config and the network settings Reach reads; every other key is
// ignored.
type reachFiles struct {
	Server struct {
		Listen    string   `toml:"listen"`
		HostNames []string `toml:"host_names"`
	} `toml:"server"`
	HTTPS struct {
		Domain     string `toml:"domain"`
		Listen     string `toml:"listen"`
		AwayListen string `toml:"away_listen"`
	} `toml:"https"`
	HTTPSPort  int `toml:"https_port"`
	WebRTCPort int `toml:"webrtc_port"`
}

// reachOf is the Reach config and network say, either absent when nil.
func reachOf(config, network []byte) (Reach, error) {
	var files reachFiles
	if _, err := toml.Decode(string(config), &files); err != nil {
		return Reach{}, fmt.Errorf("the config's addresses: %w", err)
	}
	if _, err := toml.Decode(string(network), &files); err != nil {
		return Reach{}, fmt.Errorf("the network settings: %w", err)
	}
	return Reach{
		Domain: files.HTTPS.Domain, HTTPSListen: files.HTTPS.Listen, HTTPSAwayListen: files.HTTPS.AwayListen,
		Listen: files.Server.Listen, HostNames: files.Server.HostNames, HTTPSPort: files.HTTPSPort,
		WebRTCPort: files.WebRTCPort,
	}, nil
}

// Equal says whether reach and other name the same names and ports.
func (reach Reach) Equal(other Reach) bool {
	return reach.Domain == other.Domain && reach.HTTPSListen == other.HTTPSListen &&
		reach.HTTPSAwayListen == other.HTTPSAwayListen && reach.Listen == other.Listen &&
		slices.Equal(reach.HostNames, other.HostNames) && reach.HTTPSPort == other.HTTPSPort &&
		reach.WebRTCPort == other.WebRTCPort
}

// Address is the address a page opens to reach the server: its domain over HTTPS, at the network
// settings' port or else its HTTPS listener's; or else its first host name over plain HTTP, at its
// listener's port. Empty when it names neither.
func (reach Reach) Address() string {
	if reach.Domain != "" {
		port := reach.HTTPSPort
		if port == 0 {
			port = portOf(reach.HTTPSListen)
		}
		return withPort("https://"+reach.Domain, port, 443) //nolint:mnd // HTTPS's own port
	}
	if len(reach.HostNames) > 0 {
		return withPort("http://"+reach.HostNames[0], portOf(reach.Listen), 80) //nolint:mnd // HTTP's own port
	}
	return ""
}

// withPort is address with :port, unless port is unknown or the scheme's own.
func withPort(address string, port, schemesOwn int) string {
	if port == 0 || port == schemesOwn {
		return address
	}
	return address + ":" + strconv.Itoa(port)
}

// portOf is the port of a listen address, 0 when it names none.
func portOf(listen string) int {
	_, text, err := net.SplitHostPort(listen)
	if err != nil {
		return 0
	}
	port, err := strconv.Atoi(text)
	if err != nil {
		return 0
	}
	return port
}

// presentReach is where the server is reached now, by its persistent directory's files.
func presentReach(directories *instancedir.Directories) (Reach, error) {
	config, err := readPersistentIfThere(directories, configFileName)
	if err != nil {
		return Reach{}, err
	}
	network, err := readPersistentIfThere(directories, networkFileName)
	if err != nil {
		return Reach{}, err
	}
	return reachOf(config, network)
}

// restoredReach is where the server is reached once the backup at sourcePath is restored: by its
// files, and by the present ones it does not hold, which the restore keeps (file-picker.md §9.2).
func restoredReach(ctx context.Context, directories *instancedir.Directories, sourcePath string) (Reach, error) {
	held, err := instancedir.ReadBackupFiles(ctx, sourcePath, []string{configFileName, networkFileName},
		reachFileCeiling)
	if err != nil {
		return Reach{}, err
	}
	for _, name := range []string{configFileName, networkFileName} {
		if _, isHeld := held[name]; isHeld {
			continue
		}
		if held[name], err = readPersistentIfThere(directories, name); err != nil {
			return Reach{}, err
		}
	}
	return reachOf(held[configFileName], held[networkFileName])
}

// planReach says in plan whether its restore changes where the server is reached, and where it is
// reached then. A database-only backup holds neither file, and changes neither.
func planReach(ctx context.Context, directories *instancedir.Directories, plan *Plan) error {
	if plan.IsDatabaseOnly {
		return nil
	}
	present, err := presentReach(directories)
	if err != nil {
		return err
	}
	restored, err := restoredReach(ctx, directories, plan.SourcePath)
	if err != nil {
		return err
	}
	plan.IsReachChanged, plan.RestoredAddress = !restored.Equal(present), restored.Address()
	return nil
}

// readPersistentIfThere is the persistent file name, nil when there is none.
func readPersistentIfThere(directories *instancedir.Directories, name string) ([]byte, error) {
	contents, err := directories.ReadPersistentFile(name)
	if errors.Is(err, instancedir.ErrNotFound) {
		return nil, nil
	}
	return contents, err
}

// administersFromAway is the setting shouldAdministerFromAway the backup's database at path keeps:
// its starting value, off, when it keeps none (D866).
func administersFromAway(ctx context.Context, path string) (bool, error) {
	value, isKept, err := store.ReadBackupSetting(ctx, path, string(settings.ShouldAdministerFromAway))
	if err != nil || !isKept {
		return false, err
	}
	var isOn bool
	if err = strictjson.Unmarshal(value, &isOn); err != nil {
		return false, fmt.Errorf("the backup's %s: %w", settings.ShouldAdministerFromAway, err)
	}
	return isOn, nil
}
