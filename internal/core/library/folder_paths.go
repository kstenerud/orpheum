// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"context"
	"fmt"
	"maps"
	"path"
	"slices"
	"strings"

	"github.com/kstenerud/orpheum/internal/core/auth"
)

// FolderPathsLimit is the most paths a page of a library's folder paths gives, as a node's page of
// the folder search gives (file-picker.md §6).
const FolderPathsLimit = 2000

// FolderPathsQuery asks for a page of a library's folders' paths, for Browse's search
// (file-picker.md §12): those after Cursor, the last path the page before gave, or from the start
// when it is empty; Limit of them at most, FolderPathsLimit when it is 0 or less.
type FolderPathsQuery struct {
	LibraryID int64
	Reach     auth.Reach
	Cursor    string
	Limit     int
}

// FolderPaths is a page of a library's folders' paths: each written below the library's roots as a
// Subfolder's Path is, the cursor of the next page, the last path given, empty once IsDone.
type FolderPaths struct {
	Paths      []string
	NextCursor string
	IsDone     bool
}

// FolderPaths is a page of the paths of every folder Folder lists in a library the caller reaches,
// at any depth, from the core's database alone: no disk is read and no node is asked
// (file-picker.md §12). They come depth first, names compared one by one in byte order, as a node's
// folder search gives them (file-picker.md §6). Nothing is kept between pages: each reads the
// library's places again and starts after the cursor, so a folder gone meanwhile is passed over.
func (browser *Browser) FolderPaths(ctx context.Context, query FolderPathsQuery) (FolderPaths, error) {
	if !query.Reach.Reaches(&query.LibraryID) {
		return FolderPaths{}, fmt.Errorf("library %d: %w", query.LibraryID, ErrNoLibrary)
	}
	relatives, err := browser.placedPaths(ctx, query.LibraryID)
	if err != nil {
		return FolderPaths{}, err
	}
	folders := foldersHolding(relatives)
	start := 0
	if cursor := cleanFolder(query.Cursor); cursor != "" {
		start, _ = slices.BinarySearchFunc(folders, cursor, compareFolders)
		if start < len(folders) && folders[start] == cursor {
			start++
		}
	}
	limit := query.Limit
	if limit <= 0 {
		limit = FolderPathsLimit
	}
	end := min(start+limit, len(folders))
	page := FolderPaths{Paths: append([]string{}, folders[start:end]...), IsDone: end == len(folders)}
	if !page.IsDone {
		page.NextCursor = folders[end-1]
	}
	return page, nil
}

// placedPaths are the paths below a library's roots of the videos its folders count: an other
// library's titles, any other library's video files (D539 §7), as Folder places them.
func (browser *Browser) placedPaths(ctx context.Context, libraryID int64) ([]string, error) {
	kind, roots, err := browser.libraryRoots(ctx, libraryID)
	if err != nil {
		return nil, err
	}
	var relatives []string
	if kind == LibraryKindOther {
		placed, placedErr := browser.placedVideos(ctx, libraryID, roots)
		if placedErr != nil {
			return nil, placedErr
		}
		for _, video := range placed {
			relatives = append(relatives, video.relative)
		}
		return relatives, nil
	}
	placed, err := browser.placedFiles(ctx, libraryID, 0, roots)
	if err != nil {
		return nil, err
	}
	for _, file := range placed {
		relatives = append(relatives, file.relative)
	}
	return relatives, nil
}

// foldersHolding is every folder holding a video at relatives, at any depth, without the top, once
// each, in compareFolders' order.
func foldersHolding(relatives []string) []string {
	held := map[string]bool{}
	for _, relative := range relatives {
		// Up from the video's folder, stopping at one already held: its own are held too.
		for folder := cleanFolder(path.Dir(relative)); folder != "" && !held[folder]; folder = cleanFolder(
			path.Dir(folder)) {
			held[folder] = true
		}
	}
	return slices.SortedFunc(maps.Keys(held), compareFolders)
}

// compareFolders orders folders' paths depth first: names compared one by one in byte order, a folder
// before those inside it, so "a", "a/x", "a b" and "a-b" come in that order (file-picker.md §6).
func compareFolders(first, second string) int {
	return slices.Compare(strings.Split(first, "/"), strings.Split(second, "/"))
}
