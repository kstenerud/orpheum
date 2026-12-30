// SPDX-License-Identifier: AGPL-3.0-or-later

package backup

import (
	"errors"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/localtime"
)

// The kinds of backup, which a backup's name ends with and its mark covers (web-restore.md §5, D864 §1):
// the scheduled one, one an admin asked for, by the admin interface or `orpheum backup`, and the one a
// restore keeps of what it replaces.
const (
	KindHourly        = "hourly"
	KindByAdmin       = "by-admin"
	KindBeforeRestore = "before-restore"
)

// namePrefix begins the name of every backup made since the names said their kind (web-restore.md §5);
// nameTimeLayout is the minute it was made, in the server's local time, whose zone its manifest holds.
const (
	namePrefix     = "orpheum-backup-"
	nameTimeLayout = "2006-01-02-1504"
)

// The names a release before web-restore.md §5 gave, still read: the server's backups, in UTC to the
// second, and what a restore kept.
const (
	backupStemPrefix     = "backup-"
	preRestoreStemPrefix = "pre-restore-"
)

// NameEndings are the endings a backup's name has, by which a restore's picker takes a file to check
// (D888 §2): an archive, or a database alone, as a migration keeps. The check then reads the file and
// says whether it is one.
func NameEndings() []string { return []string{archiveSuffix, ".sqlite"} }

// ErrNoBackupEnding is a file chosen for a check whose name has none of NameEndings: never opened.
var ErrNoBackupEnding = errors.New("not a backup: its name has no backup's ending")

// HasBackupEnding says whether name ends with one of NameEndings.
func HasBackupEnding(name string) bool {
	return slices.ContainsFunc(NameEndings(), func(ending string) bool { return strings.HasSuffix(name, ending) })
}

// backupStem is the name, without archiveSuffix, of a backup of kind made at madeAt, the server's wall
// clock: the minute, then the kind, then "-2", "-3" and on when taken is true of the name before, as
// another backup of the same kind in the same minute holds it.
func backupStem(kind string, madeAt localtime.Time, taken func(name string) bool) string {
	stem := namePrefix + madeAt.Format(nameTimeLayout) + "-" + kind
	chosen := stem
	for count := 2; taken(chosen + archiveSuffix); count++ {
		chosen = stem + "-" + strconv.Itoa(count)
	}
	return chosen
}

// madeAtOf is when a backup was made, as its name says, and its kind: an old name's in UTC, whose kind
// is the server's own, hourly or an admin's, which its name does not tell apart; a new name's in zone,
// the server's, to the minute. False for a name no backup of the server's has.
func madeAtOf(name string, zone localtime.Zone) (madeAt time.Time, kind string, isBackup bool) {
	parts, isBackup := splitName(name)
	if !isBackup {
		return time.Time{}, "", false
	}
	var err error
	if parts.isOld {
		madeAt, err = time.Parse(timestampLayout, parts.stamp)
	} else {
		madeAt, err = zone.Parse(nameTimeLayout, parts.stamp)
	}
	if err != nil {
		return time.Time{}, "", false
	}
	return madeAt, parts.kind, true
}

// nameParts are a backup's name taken apart: the time it holds, as written, and its kind, empty for
// an old name of the server's own; isOld for a name a release before web-restore.md §5 gave.
type nameParts struct {
	stamp, kind string
	isOld       bool
}

// splitName takes a backup's name apart; false for a name no backup of the server's has. Its time is
// not read yet.
func splitName(name string) (nameParts, bool) {
	stem, isArchive := strings.CutSuffix(name, archiveSuffix)
	if !isArchive {
		return nameParts{}, false
	}
	if old, isOldName := strings.CutPrefix(stem, backupStemPrefix); isOldName {
		return nameParts{stamp: old, isOld: true}, true
	}
	if old, isOldName := strings.CutPrefix(stem, preRestoreStemPrefix); isOldName {
		return nameParts{stamp: old, kind: KindBeforeRestore, isOld: true}, true
	}
	rest, isNew := strings.CutPrefix(stem, namePrefix)
	if !isNew || len(rest) <= len(nameTimeLayout)+1 || rest[len(nameTimeLayout)] != '-' {
		return nameParts{}, false
	}
	kind := rest[len(nameTimeLayout)+1:]
	if at := strings.LastIndexByte(kind, '-'); at > 0 {
		if count, countErr := strconv.Atoi(kind[at+1:]); countErr == nil && count >= 2 {
			kind = kind[:at]
		}
	}
	if !slices.Contains([]string{KindHourly, KindByAdmin, KindBeforeRestore}, kind) {
		return nameParts{}, false
	}
	return nameParts{stamp: rest[:len(nameTimeLayout)], kind: kind}, true
}

// KindOf is the kind name says a backup is, which a person choosing one is shown (file-picker.md §9.2):
// empty for an old name of the server's own, whose kind it does not say, and for a file whose name no
// backup of the server's has.
func KindOf(name string) string {
	_, kind, _ := madeAtOf(name, localtime.UTC())
	return kind
}

// isMadeByTheServer says whether name is a backup the server made of its running: hourly or an
// admin's, by an old name or a new one, but never what a restore kept, which is not a backup of the
// server's running and is never pruned. Whether a name reads as a time is the same in every zone.
func isMadeByTheServer(name string) bool {
	_, kind, isBackup := madeAtOf(name, localtime.UTC())
	return isBackup && kind != KindBeforeRestore
}

// newestFirst sorts names, each a backup's madeAtOf reads in zone, newest first, by when each was made;
// between two made in the same minute, the later counted ("-3" after "-2", after none), then by name.
func newestFirst(names []string, zone localtime.Zone) []string {
	sorted := slices.Clone(names)
	slices.SortFunc(sorted, func(first, second string) int {
		firstAt, _, _ := madeAtOf(first, zone)
		secondAt, _, _ := madeAtOf(second, zone)
		if byTime := secondAt.Compare(firstAt); byTime != 0 {
			return byTime
		}
		if byCount := countOf(second) - countOf(first); byCount != 0 {
			return byCount
		}
		return strings.Compare(second, first)
	})
	return sorted
}

// countOf is the count a new name holds after its kind, for a second or later backup of the same kind
// in the same minute (backupStem): 1 for none, and for an old name.
func countOf(name string) int {
	stem, _ := strings.CutSuffix(name, archiveSuffix)
	at := strings.LastIndexByte(stem, '-')
	if !strings.HasPrefix(stem, namePrefix) || at <= len(namePrefix)+len(nameTimeLayout) {
		return 1
	}
	if count, err := strconv.Atoi(stem[at+1:]); err == nil && count >= 2 {
		return count
	}
	return 1
}
