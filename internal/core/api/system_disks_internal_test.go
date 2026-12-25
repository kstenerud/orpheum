// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"testing"
)

// Two folders on one disk are one disk: the id of the device whose mount is the longest holding each
// (D831 §4), a root's role media and the prepared directory's prepared.
func TestIdentifyNodeDisks_TwoFoldersOnOneDiskShareAnID(t *testing.T) {
	t.Parallel()
	body := SystemNodeBody{
		Name: "attic",
		Devices: []NodeDeviceBody{
			{Key: "disk:sda", MountPaths: []string{"/"}},
			{Key: "zfs:tank", MountPaths: []string{"/media", "/media/films"}},
		},
		Disks: []DiskBody{
			{Path: "/media/films", device: 40},
			{Path: "/media/series", device: 40},
			{Path: "/var/lib/orpheum/prepared"},
			{Path: "/srv/elsewhere"},
		},
	}
	identifyNodeDisks(&body, []string{"/media/films", "/media/series", "/srv/elsewhere"})
	want := []struct{ id, role string }{
		{"node:attic:zfs:tank", diskRoleMedia},
		{"node:attic:zfs:tank", diskRoleMedia},
		{"node:attic:disk:sda", diskRolePrepared},
		{"node:attic:disk:sda", diskRoleMedia},
	}
	for index, disk := range body.Disks {
		if disk.ID != want[index].id || disk.Role != want[index].role {
			t.Errorf("%s is %q, %s; want %q, %s", disk.Path, disk.ID, disk.Role, want[index].id, want[index].role)
		}
	}
	unknown := SystemNodeBody{Name: "attic", Disks: []DiskBody{{Path: "/media/films", device: 40}, {Path: "/p"}}}
	identifyNodeDisks(&unknown, nil)
	if unknown.Disks[0].ID != "node:attic:device:40" || unknown.Disks[1].ID != "node:attic:disk:1" {
		t.Errorf("with no devices known, the ids are %q and %q; want the filesystem's, then the disk's place",
			unknown.Disks[0].ID, unknown.Disks[1].ID)
	}
}

// A node on the server's machine sees the server's disk under its own id: the two are joined by the
// filesystem's id, and a node on another machine, whose filesystems are numbered alike, is not
// (question 6.5).
func TestJoinMachineDisks_OneDiskSeenUnderTwoIDsIsOne(t *testing.T) {
	t.Parallel()
	server := ServerBody{
		Host:  HostBody{Kernel: "6.8.0-1"},
		Disks: []DiskBody{{ID: "server:device:40", Role: diskRoleOrpheum, device: 40}},
	}
	nodes := []SystemNodeBody{
		{Name: "local", Host: &HostBody{Kernel: "6.8.0-1"}, Disks: []DiskBody{
			{ID: "node:local:disk:sda", device: 40},
			{ID: "node:local:disk:sdb", device: 41},
			{ID: "node:local:disk:sda", device: 0},
		}},
		{Name: "attic", Host: &HostBody{Kernel: "6.1.0-9"}, Disks: []DiskBody{{ID: "node:attic:disk:sda", device: 40}}},
	}
	joinMachineDisks(&server, nodes)
	if nodes[0].Disks[0].ID != "server:device:40" || nodes[0].Disks[1].ID != "node:local:disk:sdb" ||
		nodes[0].Disks[2].ID != "node:local:disk:sda" {
		t.Errorf("the local node's disks are %+v; want its first the server's disk, the rest its own", nodes[0].Disks)
	}
	if nodes[1].Disks[0].ID != "node:attic:disk:sda" {
		t.Errorf("another machine's disk is %q; want its own id", nodes[1].Disks[0].ID)
	}
}

// The server's two directories on one disk are one disk, its role Orpheum's own.
func TestServerDisks_TwoDirectoriesOnOneDiskShareAnID(t *testing.T) {
	t.Parallel()
	root := t.TempDir()
	disks := serverDisks(root, root)
	if disks[0].ID != disks[1].ID || disks[0].device == 0 || disks[0].Role != diskRoleOrpheum {
		t.Errorf("the server's disks are %+v; want one id, Orpheum's role", disks)
	}
	gone := measureServerDisk("cache", root+"/gone")
	if gone.ID != "server:cache" || gone.Failure == "" {
		t.Errorf("a directory that cannot be measured is %+v; want its name for an id and the failure", gone)
	}
}
