// SPDX-License-Identifier: AGPL-3.0-or-later

package instancedir

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"syscall"
	"time"
	"unicode/utf8"
)

// A restore's picker browses any folder the core's process can read, by its absolute path on the
// core's machine, and checks any file in one (D888 §1, file-picker.md §9.1): what the process may read
// is the bound, as the folder picker's on a node is the node's user (D884).
var (
	// ErrNotAnAbsolutePath is a path a restore's picker sent that is not absolute and clean: relative, or
	// with a "." or ".." step, a doubled or a trailing slash, a NUL, or a name not UTF-8.
	ErrNotAnAbsolutePath = errors.New("want an absolute path, with no . or .. step and no doubled or trailing slash")
	// ErrBeingMade is a file chosen for a check that a backup still being made writes (isBeingMade),
	// which no list shows.
	ErrBeingMade = errors.New("a backup still being made")
)

// The states of a folder a restore's picker asked for: listed, not there (or not a folder), or not
// listed for another reason, FolderListing.Failure's.
const (
	FolderReadable = "readable"
	FolderMissing  = "missing"
	FolderFailed   = "failed"
)

// listedFilesCeiling is the most files a folder's listing names, newest first; the rest are counted
// (FolderListing.IsFilesCut), as a node's listing cuts its own (D884 §6).
const listedFilesCeiling = 1000

// FolderListing is a folder a restore's picker browses: its folders, by name in byte order, and its
// files a backup may be, newest first by their modified time. Hidden entries, links, names not UTF-8
// and a backup still being made are counted, never listed (D882); a socket or a device is neither.
type FolderListing struct {
	State string
	// IsNotAllowed is a failure the process's user may not read.
	IsNotAllowed bool
	// Failure is why a failed folder was not listed, in the system's words.
	Failure                                                        string
	Folders                                                        []string
	Files                                                          []string
	HiddenCount, LinkCount, UnreadableNameCount, UnlistedFileCount int
	IsFilesCut                                                     bool
}

// CheckAbsolutePath refuses path, sent by a restore's picker, unless it is absolute and clean, so that
// no step of it climbs or names a place twice (ErrNotAnAbsolutePath).
func CheckAbsolutePath(path string) error {
	if !filepath.IsAbs(path) || filepath.Clean(path) != path || strings.ContainsRune(path, 0) ||
		!utf8.ValidString(path) {
		return fmt.Errorf("%q: %w", path, ErrNotAnAbsolutePath)
	}
	return nil
}

// SplitChosenFile is the folder and the plain name of path, a file chosen for a check: refused unless
// CheckAbsolutePath passes it, its name is plain and not hidden (ErrNotAPlainName), and it is no backup
// still being made (ErrBeingMade). Links in its folder are followed, as the process reads them; the
// file itself must be a regular file (CopyForCheck).
func SplitChosenFile(path string) (folder, name string, err error) {
	if pathErr := CheckAbsolutePath(path); pathErr != nil {
		return "", "", pathErr
	}
	folder, name = filepath.Dir(path), filepath.Base(path)
	if folder == path { // the root, which names no file
		return "", "", fmt.Errorf("%q: %w", path, ErrNotAPlainName)
	}
	if nameErr := checkPlainFileName(name); nameErr != nil {
		return "", "", nameErr
	}
	if isBeingMade(name) {
		return "", "", fmt.Errorf("%s: %w", name, ErrBeingMade)
	}
	return folder, name, nil
}

// ListFolder lists path for a restore's picker; ErrNotAnAbsolutePath for a path CheckAbsolutePath
// refuses. A folder not there, or unreadable, is said in the listing's State, never an error.
func ListFolder(path string) (FolderListing, error) {
	return listFolderCut(path, listedFilesCeiling)
}

func listFolderCut(path string, filesCeiling int) (FolderListing, error) {
	if err := CheckAbsolutePath(path); err != nil {
		return FolderListing{}, err
	}
	entries, err := os.ReadDir(path)
	switch {
	case errors.Is(err, os.ErrNotExist) || errors.Is(err, syscall.ENOTDIR):
		return FolderListing{State: FolderMissing, Folders: []string{}, Files: []string{}}, nil
	case err != nil:
		return FolderListing{
			State: FolderFailed, IsNotAllowed: errors.Is(err, os.ErrPermission), Failure: err.Error(),
			Folders: []string{}, Files: []string{},
		}, nil
	}
	listing := FolderListing{State: FolderReadable, Folders: []string{}, Files: []string{}}
	files := sortEntries(entries, &listing)
	slices.SortFunc(files, func(first, second datedFile) int {
		if byTime := second.modifiedAt.Compare(first.modifiedAt); byTime != 0 {
			return byTime
		}
		return strings.Compare(first.name, second.name)
	})
	if len(files) > filesCeiling {
		listing.IsFilesCut, listing.UnlistedFileCount = true, listing.UnlistedFileCount+len(files)-filesCeiling
		files = files[:filesCeiling]
	}
	for _, file := range files {
		listing.Files = append(listing.Files, file.name)
	}
	return listing, nil
}

// datedFile is a regular file listed for a restore's picker, with its modified time to sort by.
type datedFile struct {
	name       string
	modifiedAt time.Time
}

// sortEntries puts a folder's entries into listing: its folders listed, what is left out counted, and
// its regular files returned, unsorted.
func sortEntries(entries []os.DirEntry, listing *FolderListing) []datedFile {
	var files []datedFile
	for _, entry := range entries {
		name := entry.Name()
		switch {
		case !utf8.ValidString(name):
			listing.UnreadableNameCount++
		case strings.HasPrefix(name, "."):
			listing.HiddenCount++
		case entry.Type()&os.ModeSymlink != 0:
			listing.LinkCount++
		case entry.IsDir():
			listing.Folders = append(listing.Folders, name)
		case !entry.Type().IsRegular():
		case isBeingMade(name):
			listing.UnlistedFileCount++
		default:
			info, infoErr := entry.Info()
			if infoErr != nil { // gone since it was listed
				continue
			}
			files = append(files, datedFile{name: name, modifiedAt: info.ModTime()})
		}
	}
	return files
}
