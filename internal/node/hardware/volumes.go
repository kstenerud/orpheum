// SPDX-License-Identifier: AGPL-3.0-or-later

package hardware

import (
	"bufio"
	"bytes"
	"os"
	"path/filepath"
	"strings"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/bounded"
	"github.com/kstenerud/orpheum/internal/platform/readonly"
)

// fstabMostBytes bounds the system's table of the volumes it mounts as read: a real one is a few
// lines.
const fstabMostBytes = 1 << 20

// Volumes tells what the node can tell of a volume at a folder, for an admin choosing one (D884 §6):
// from the mount table, whether the folder is a mount point and of what file system; from the
// system's table of the volumes it mounts, whether that names one for the folder that is not mounted
// there. It reads the two tables alone, never the folder's disk, and runs no program.
type Volumes struct {
	mounts    *MountTable
	fstabPath string
}

// NewVolumes tells of volumes by mounts, the table the disk gate reads too, and the system's
// /etc/fstab.
func NewVolumes(mounts *MountTable) *Volumes {
	return &Volumes{mounts: mounts, fstabPath: "/etc/fstab"}
}

// At is what can be told of a volume at the folder at path, a clean absolute path; nil when nothing:
// neither a mount point nor a folder fstab names an unmounted volume for.
func (volumes *Volumes) At(path string) *nodeproto.FolderVolume {
	mounted, isMountPoint := volumes.mounts.mountAt(path)
	if isMountPoint {
		return &nodeproto.FolderVolume{IsMountPoint: true, FileSystem: mounted.filesystem}
	}
	named, isNamed := fstabEntryAt(volumes.fstabPath, path)
	if !isNamed {
		return nil
	}
	return &nodeproto.FolderVolume{UnmountedSource: named.source, UnmountedFileSystem: named.filesystem}
}

// mountAt is the mount whose mount point is path, false when none is or the table cannot be read.
func (table *MountTable) mountAt(path string) (mount, bool) {
	table.mutex.Lock()
	defer table.mutex.Unlock()
	if err := table.readIfChanged(); err != nil {
		return mount{}, false
	}
	for _, each := range table.mounts {
		if each.mountPoint == path {
			return each, true
		}
	}
	return mount{}, false
}

// fstabEntryAt is the volume the fstab at fstabPath names for the mount point path, the last line
// naming it, as mount -a mounts them in order; its source and file system alone, its options never
// read further, since a share's may hold a password. False when none does or the table cannot be read.
func fstabEntryAt(fstabPath, path string) (mount, bool) {
	file, err := os.Open(fstabPath) //nolint:gosec // the system's own table of the volumes it mounts
	if err != nil {
		return mount{}, false
	}
	defer readonly.Close(file)
	content, err := bounded.ReadAll(file, fstabMostBytes)
	if err != nil {
		return mount{}, false
	}
	return fstabEntryIn(content, path)
}

// fstabEntryIn is the volume fstab(5)'s content names for the mount point path: the last line whose
// second field, its octal escapes undone, is path. A swap area, whose mount point is "none" or
// "swap", is never one.
func fstabEntryIn(content []byte, path string) (mount, bool) {
	var found mount
	isFound := false
	scanner := bufio.NewScanner(bytes.NewReader(content))
	for scanner.Scan() {
		fields := strings.Fields(scanner.Text())
		if len(fields) < 3 || strings.HasPrefix(fields[0], "#") {
			continue
		}
		mountPoint := unescapeMountField(fields[1])
		if !filepath.IsAbs(mountPoint) || filepath.Clean(mountPoint) != path {
			continue
		}
		found = mount{mountPoint: path, source: unescapeMountField(fields[0]), filesystem: fields[2]}
		isFound = true
	}
	return found, isFound
}
