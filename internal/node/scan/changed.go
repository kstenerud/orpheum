// SPDX-License-Identifier: AGPL-3.0-or-later

package scan

import (
	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// directoryStamp is what a directory's stat says of its entries: the time its inode last changed and
// its modified time, in Unix nanoseconds, each moved by an entry added, removed or renamed in it; or
// that it could not be stat'ed at all.
type directoryStamp struct {
	changedAt  int64
	modifiedAt int64
	isAbsent   bool
}

// readDirectory is a directory the listing read, with its stamp from before it read it.
type readDirectory struct {
	place  location
	before directoryStamp
}

// stampOf is a directory's stamp now. A directory's own stat is the one gone through its root, so
// nothing outside the roots is reached (D206).
func stampOf(place location) directoryStamp {
	info := stat(place)
	if info == nil {
		return directoryStamp{isAbsent: true}
	}
	stamp := directoryStamp{modifiedAt: info.ModTime().UnixNano()}
	if changedAt, known := confine.ChangedAtOf(info); known {
		stamp.changedAt = changedAt.UnixNano()
	}
	return stamp
}

// reportChanged stats again each directory the listing read and says which changed since it stamped
// it before reading it, in the order it read them: an entry added, removed or renamed there
// meanwhile may have been missed, so the core removes nothing under it in this scan (D669 §3). Taken
// at the listing's end, not at each directory's, it also finds a directory read before a folder was
// moved into it.
func (walk *walk) reportChanged() error {
	for _, read := range walk.readDirectories {
		if stampOf(read.place) == read.before {
			continue
		}
		err := walk.emit(nodeproto.ScanRecord{
			Type:               nodeproto.RecordChangedWhileListed,
			ChangedWhileListed: &nodeproto.ChangedWhileListed{Path: toNodePath(read.place.reportedPath)},
		})
		if err != nil {
			return err
		}
	}
	return nil
}
