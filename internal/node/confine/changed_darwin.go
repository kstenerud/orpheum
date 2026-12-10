// SPDX-License-Identifier: AGPL-3.0-or-later

package confine

import (
	"io/fs"
	"syscall"
	"time"
)

// ChangedAtOf is the time an entry's inode last changed (ctime), and whether the platform gives one:
// a copy that keeps the modified time (cp -p, rsync -t) cannot set it back, and a directory's moves
// with each entry added, removed or renamed in it.
func ChangedAtOf(info fs.FileInfo) (time.Time, bool) {
	system, ok := info.Sys().(*syscall.Stat_t)
	if !ok {
		return time.Time{}, false
	}
	return time.Unix(system.Ctimespec.Sec, system.Ctimespec.Nsec), true
}
