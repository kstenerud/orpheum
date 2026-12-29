// SPDX-License-Identifier: AGPL-3.0-or-later

package hardware

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// A folder that is a mount point, a container's bind mount of its host's folder among them, is told
// with its file system; one fstab names a volume for that is not mounted there is told with the
// volume as fstab names it, its options never; a swap area, a comment and a folder neither names are
// told nothing (D884 §6).
func TestVolumesAt_TellsAMountPointAndAnUnmountedVolumeTheSystemsTableNames(t *testing.T) {
	t.Parallel()
	directory := t.TempDir()
	mountInfo := filepath.Join(directory, "mountinfo")
	writeFixture(t, mountInfo, `20 1 0:30 / / rw - overlay root rw
30 20 8:1 /srv/videos /media/films rw,relatime - ext4 /dev/sda1 rw
31 20 0:52 / /media/shared\040disk rw - nfs4 nas:/videos rw
`)
	fstab := filepath.Join(directory, "fstab")
	writeFixture(t, fstab, `# /media/old was a disk
UUID=1234 /media/films ext4 defaults 0 2
UUID=5678 /media/archive/ ext4 noauto 0 2
//nas/old /media/old cifs password=hunter2 0 0
UUID=9abc none swap sw 0 0
`)
	volumes := &Volumes{
		mounts:    &MountTable{path: mountInfo, hasChanged: func(*os.File) bool { return true }},
		fstabPath: fstab,
	}
	for path, want := range map[string]*nodeproto.FolderVolume{
		"/media/films":       {IsMountPoint: true, FileSystem: "ext4"},
		"/media/shared disk": {IsMountPoint: true, FileSystem: "nfs4"},
		"/media/archive":     {UnmountedSource: "UUID=5678", UnmountedFileSystem: "ext4"},
		"/media/old":         {UnmountedSource: "//nas/old", UnmountedFileSystem: "cifs"},
		"/media":             nil,
		"none":               nil,
	} {
		got := volumes.At(path)
		if (got == nil) != (want == nil) || (got != nil && *got != *want) {
			t.Errorf("%s tells of %+v, want %+v", path, got, want)
		}
	}
}

// A system without an fstab, as a container often is, tells only of mount points.
func TestVolumesAt_WithoutAnFstabTellsOnlyOfMountPoints(t *testing.T) {
	t.Parallel()
	mountInfo := filepath.Join(t.TempDir(), "mountinfo")
	writeFixture(t, mountInfo, "30 20 8:1 / /media rw - ext4 /dev/sda1 rw\n")
	volumes := &Volumes{
		mounts:    &MountTable{path: mountInfo, hasChanged: func(*os.File) bool { return true }},
		fstabPath: filepath.Join(t.TempDir(), "fstab"),
	}
	if got := volumes.At("/media"); got == nil || !got.IsMountPoint {
		t.Errorf("/media tells of %+v, want a mount point", got)
	}
	if got := volumes.At("/media/films"); got != nil {
		t.Errorf("/media/films tells of %+v, want nothing", got)
	}
}

func writeFixture(t *testing.T, path, content string) {
	t.Helper()
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
}
