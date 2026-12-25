// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"fmt"
	"slices"
	"strings"

	"github.com/kstenerud/orpheum/internal/platform/diskspace"
)

// The roles of a disk, what Orpheum keeps on it (D831 §4): a node's root, a node's prepared copies,
// or the server's own databases and caches.
const (
	diskRoleMedia    = "media"
	diskRolePrepared = "prepared"
	diskRoleOrpheum  = "orpheum"
)

// serverDisks are the disks the server's persistent and cache directories are on, one id for both
// when one disk holds them.
func serverDisks(persistentDirectory, cacheDirectory string) []DiskBody {
	return []DiskBody{
		measureServerDisk("persistent", persistentDirectory), measureServerDisk("cache", cacheDirectory),
	}
}

// measureServerDisk measures the disk that holds the server's directory of a name, or says why it
// could not be measured. Its id is its filesystem's, or, unknown, the directory's name: never a path.
func measureServerDisk(name, path string) DiskBody {
	disk := DiskBody{ID: "server:" + name, Role: diskRoleOrpheum, Path: path}
	if device, err := diskspace.DeviceOf(path); err == nil && device != 0 {
		disk.ID, disk.device = fmt.Sprintf("server:device:%d", device), device
	}
	space, err := diskspace.Measure(path)
	if err != nil {
		disk.Failure = err.Error()
		return disk
	}
	disk.TotalBytes, disk.AvailableBytes = space.TotalBytes, space.AvailableBytes
	return disk
}

// identifyNodeDisks gives each of a node's disks its id, the key of the device whose mount is the
// longest holding it, as the node says a path's device is found (nodeproto.Device), and its role: a
// root's is media, the prepared directory's prepared (question 6.5, no protocol change).
func identifyNodeDisks(body *SystemNodeBody, roots []string) {
	for index := range body.Disks {
		disk := &body.Disks[index]
		disk.Role = diskRolePrepared
		if disk.device != 0 || slices.Contains(roots, disk.Path) {
			disk.Role = diskRoleMedia
		}
		switch key := deviceKeyOf(disk.Path, body.Devices); {
		case key != "":
			disk.ID = "node:" + body.Name + ":" + key
		case disk.device != 0:
			disk.ID = fmt.Sprintf("node:%s:device:%d", body.Name, disk.device)
		default:
			disk.ID = fmt.Sprintf("node:%s:disk:%d", body.Name, index)
		}
	}
}

// deviceKeyOf is the key of the device whose mount path is the longest that holds path; "" for none.
func deviceKeyOf(path string, devices []NodeDeviceBody) string {
	key, longest := "", -1
	for _, device := range devices {
		for _, mount := range device.MountPaths {
			if len(mount) > longest && isUnder(path, mount) {
				key, longest = device.Key, len(mount)
			}
		}
	}
	return key
}

// isUnder is whether path is directory or inside it.
func isUnder(path, directory string) bool {
	if path == directory || directory == "/" {
		return true
	}
	return strings.HasPrefix(path, strings.TrimSuffix(directory, "/")+"/")
}

// joinMachineDisks gives a node's disk the id of the server's disk it is, when the node runs on the
// server's machine: one disk seen under two ids is joined by its filesystem's id (question 6.5). A
// node is taken to share the machine when its kernel is the server's, so that two machines'
// filesystems, numbered alike, are not joined.
func joinMachineDisks(serverFacts *ServerBody, nodes []SystemNodeBody) {
	byDevice := map[uint64]string{}
	for _, disk := range serverFacts.Disks {
		if disk.device != 0 {
			byDevice[disk.device] = disk.ID
		}
	}
	for nodeIndex := range nodes {
		node := &nodes[nodeIndex]
		if node.Host == nil || node.Host.Kernel == "" || node.Host.Kernel != serverFacts.Host.Kernel {
			continue
		}
		for diskIndex := range node.Disks {
			if id, found := byDevice[node.Disks[diskIndex].device]; found && node.Disks[diskIndex].device != 0 {
				node.Disks[diskIndex].ID = id
			}
		}
	}
}
