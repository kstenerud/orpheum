// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"maps"
	"path"
	"slices"
	"time"

	"golang.org/x/text/unicode/norm"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/pathtree"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// Likeness is how far a folder holds what a folder that moved held, by name: "Is this the right
// folder?" (file-picker.md §5). It changes nothing.

// LikenessQuery asks how far folder Path on node NodeName is folder FromPath on node FromNodeName, which
// moved.
type LikenessQuery struct {
	NodeName, Path         string
	FromNodeName, FromPath string
}

// Likeness is a folder's likeness to one that moved: of the names known below the folder that moved,
// how many the folder holds, a few it lacks and how many of its own are not known; and the folder
// inside it and the one above it holding the most of them, where either holds any.
type Likeness struct {
	KnownCount   int
	MatchCount   int
	MissingNames []string
	ExtraCount   int
	// Inside is the folder directly inside it holding the most known names, and Above the folder it is
	// in; each only where it holds one or more.
	Inside, Above *FolderMatch
	// IsComplete says every folder was listed: false when a limit was reached, or a folder did not
	// answer, and the counts are of what was.
	IsComplete bool
}

// FolderMatch is a folder near the one asked about, and how many known names it holds.
type FolderMatch struct {
	Path       string
	MatchCount int
}

// likenessMissingMost is how many of the names a folder lacks a likeness gives (file-picker.md §5).
const likenessMissingMost = 3

// likenessInsideMost is how many folders inside the folder a likeness lists (file-picker.md §5).
const likenessInsideMost = 200

// likenessWait bounds a likeness's listings in all; past it, it answers what it has (file-picker.md §5).
const likenessWait = 3 * time.Second

// Likeness is how far a folder is one that moved (file-picker.md §5). The names known are the first
// names below the folder that moved of the places known there, live ones or, where there are none,
// removed ones; they are compared in NFC, exactly otherwise, with the names of the folder's folders and
// files, of those of each folder inside it, and of those of the folder above it where its machine gives
// it. A folder with no name known asks no machine. Past likenessInsideMost folders or likenessWait it
// answers what it has, IsComplete false; a caller gone ends it.
func (admin *Admin) Likeness(ctx context.Context, query LikenessQuery) (Likeness, error) {
	for _, folder := range []string{query.Path, query.FromPath} {
		if !pathtree.IsClean(folder) {
			return Likeness{}, fmt.Errorf("%q: %w", folder, ErrNotAFolderPath)
		}
	}
	fromNode, err := store.OrNotFound(admin.database.Read().GetLiveNodeByName(ctx, query.FromNodeName))
	if errors.Is(err, store.ErrNotFound) {
		return Likeness{}, fmt.Errorf("node %q: %w", query.FromNodeName, ErrNoNode)
	}
	if err != nil {
		return Likeness{}, fmt.Errorf("read node %q: %w", query.FromNodeName, err)
	}
	if _, unknown := admin.libraryFolderOn(ctx, query.NodeName, query.Path); unknown != nil {
		return Likeness{}, unknown
	}
	known, err := knownNamesUnder(ctx, admin.database.Read(), fromNode.ID, query.FromPath)
	if err != nil {
		return Likeness{}, err
	}
	likeness := Likeness{KnownCount: len(known), IsComplete: true}
	if len(known) == 0 {
		return likeness, nil
	}
	budget, cancel := context.WithTimeout(ctx, cmp.Or(admin.likenessWait, likenessWait))
	defer cancel()
	look := likenessLook{admin: admin, ctx: ctx, budget: budget, nodeName: query.NodeName, known: known}
	listing, ok, err := look.list(query.Path)
	if err != nil {
		return Likeness{}, err
	}
	if !ok {
		return likenessOfListing(known, nodeproto.FolderListing{State: nodeproto.ProbeNotAnswering}), nil
	}
	likeness = likenessOfListing(known, listing)
	inside, isComplete, err := look.bestInside(query.Path, listing.Folders)
	if err != nil {
		return Likeness{}, err
	}
	likeness.Inside, likeness.IsComplete = inside, isComplete
	above, isAboveComplete, err := look.above(query.Path)
	if err != nil {
		return Likeness{}, err
	}
	likeness.Above, likeness.IsComplete = above, likeness.IsComplete && isAboveComplete
	return likeness, nil
}

// likenessOfListing is a folder's likeness from its own listing alone: complete where it was readable.
func likenessOfListing(known map[string]bool, listing nodeproto.FolderListing) Likeness {
	likeness := Likeness{KnownCount: len(known), IsComplete: listing.State == nodeproto.ProbeReadable}
	var names []string
	if likeness.IsComplete {
		names = listedNames(listing)
	}
	likeness.MatchCount, likeness.ExtraCount = matchesOf(known, names)
	likeness.MissingNames = firstMissing(known, names)
	return likeness
}

// likenessLook lists folders on one machine for a likeness, within its budget.
type likenessLook struct {
	admin    *Admin
	ctx      context.Context //nolint:containedctx // the caller's, and the budget within it, for one likeness
	budget   context.Context //nolint:containedctx // see ctx
	nodeName string
	known    map[string]bool
}

// list lists a folder's folders and files, without counts: ok false when it did not answer or the
// budget is spent, an error only when the caller is gone.
func (look *likenessLook) list(folder string) (nodeproto.FolderListing, bool, error) {
	if look.budget.Err() != nil {
		return nodeproto.FolderListing{}, false, look.ctx.Err()
	}
	listing, err := look.admin.Folders(look.budget, look.nodeName,
		nodeproto.FoldersRequest{Path: folder, IncludesFiles: true, OmitsCounts: true})
	if err != nil {
		if look.ctx.Err() != nil {
			return nodeproto.FolderListing{}, false, look.ctx.Err()
		}
		return nodeproto.FolderListing{}, false, nil
	}
	return listing.FolderListing, listing.State == nodeproto.ProbeReadable, nil
}

// bestInside is the folder inside folder holding the most known names, of the first likenessInsideMost.
func (look *likenessLook) bestInside(folder string, inside []string) (*FolderMatch, bool, error) {
	isComplete := len(inside) <= likenessInsideMost
	var best *FolderMatch
	for _, name := range inside[:min(len(inside), likenessInsideMost)] {
		child := path.Join(folder, name)
		listing, ok, err := look.list(child)
		if err != nil {
			return nil, false, err
		}
		if !ok {
			isComplete = false
			continue
		}
		count, _ := matchesOf(look.known, listedNames(listing))
		if count > 0 && (best == nil || count > best.MatchCount) {
			best = &FolderMatch{Path: child, MatchCount: count}
		}
	}
	return best, isComplete, nil
}

// above is the folder that holds folder, where its machine gives it and it holds a known name.
func (look *likenessLook) above(folder string) (*FolderMatch, bool, error) {
	parent := path.Dir(folder)
	if parent == folder {
		return nil, true, nil
	}
	if _, err := look.admin.libraryFolderOn(look.ctx, look.nodeName, parent); err != nil {
		// Above the machine's folders: no folder above to compare.
		return nil, true, nil //nolint:nilerr // a folder the machine does not give is no folder above
	}
	listing, ok, err := look.list(parent)
	if err != nil || !ok {
		return nil, false, err
	}
	if count, _ := matchesOf(look.known, listedNames(listing)); count > 0 {
		return &FolderMatch{Path: parent, MatchCount: count}, true, nil
	}
	return nil, true, nil
}

// knownNamesUnder are the first names below folder on a node of the places known there, in NFC: the
// live places', or where there are none the removed ones'.
func knownNamesUnder(
	ctx context.Context, queries *sqlcgen.Queries, nodeID int64, folder string,
) (map[string]bool, error) {
	after, before := PathRange(folder)
	params := sqlcgen.ListLiveFirstNamesUnderParams{NodeID: nodeID, After: after, Before: before}
	raw, err := queries.ListLiveFirstNamesUnder(ctx, params)
	if err != nil {
		return nil, fmt.Errorf("list the names under %s: %w", folder, err)
	}
	if len(raw) == 0 {
		raw, err = queries.ListRemovedFirstNamesUnder(ctx, sqlcgen.ListRemovedFirstNamesUnderParams(params))
		if err != nil {
			return nil, fmt.Errorf("list the removed names under %s: %w", folder, err)
		}
	}
	known := make(map[string]bool, len(raw))
	for _, name := range raw {
		known[PathText(name)] = true
	}
	return known, nil
}

// listedNames are a listing's folders and files, by name.
func listedNames(listing nodeproto.FolderListing) []string {
	return slices.Concat(listing.Folders, listing.Files)
}

// matchesOf is how many of names are known, compared in NFC, and how many are not.
func matchesOf(known map[string]bool, names []string) (matchCount, extraCount int) {
	seen := make(map[string]bool, len(names))
	for _, name := range names {
		text := norm.NFC.String(name)
		if seen[text] {
			continue
		}
		seen[text] = true
		if known[text] {
			matchCount++
		} else {
			extraCount++
		}
	}
	return matchCount, extraCount
}

// firstMissing are the first likenessMissingMost known names, in order, that names lacks.
func firstMissing(known map[string]bool, names []string) []string {
	present := make(map[string]bool, len(names))
	for _, name := range names {
		present[norm.NFC.String(name)] = true
	}
	missing := make([]string, 0, likenessMissingMost)
	for _, name := range slices.Sorted(maps.Keys(known)) {
		if len(missing) == likenessMissingMost {
			break
		}
		if !present[name] {
			missing = append(missing, name)
		}
	}
	return missing
}
