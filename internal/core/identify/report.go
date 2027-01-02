// SPDX-License-Identifier: AGPL-3.0-or-later

package identify

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/facttree"
	"github.com/kstenerud/orpheum/internal/platform/ptr"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// ReportStore keeps reports on the server's disk: instancedir.Directories.
type ReportStore interface {
	WriteReport(name string, contents []byte) (string, error)
	ListReports() ([]instancedir.ReportFile, error)
	ReadReport(name string) ([]byte, error)
	DeleteReport(name string) error
	ReportPath(name string) string
}

// FilingReports are the reports an admin asks for of a work filed wrongly (D306 §3): a Markdown file
// on the server's disk, which says how each of its files was read and filed, for the admin to read,
// edit where it names what is theirs, and post as an issue or send to the project (D920). Nothing
// leaves the server by itself.
type FilingReports struct {
	database *store.Database
	reports  ReportStore
	version  string
	clock    clock.Clock
}

// NewFilingReports returns the reports, kept in reports, naming this build's version.
func NewFilingReports(database *store.Database, reports ReportStore, version string, now clock.Clock) *FilingReports {
	return &FilingReports{database: database, reports: reports, version: version, clock: now}
}

// ErrNothingToReport is a work with no file to report on: none, or none live.
var ErrNothingToReport = errors.New("the work has no file to report on")

// FilingReport is one report as it was written: its name, where it is, and its text.
type FilingReport struct {
	Name     string
	Path     string
	Markdown string
}

// filesReported bounds how many files a report lists: a series of many seasons.
const filesReported = 2000

// sidecarNamesListed bounds how many names a folder's line of sidecars of one kind lists.
const sidecarNamesListed = 30

// Report writes a report of how a film, an episode or a series was filed, and returns it.
func (reports *FilingReports) Report(ctx context.Context, itemID int64) (FilingReport, error) {
	queries := reports.database.Read()
	files, err := queries.ListFilesOfWork(ctx, sqlcgen.ListFilesOfWorkParams{ItemID: itemID, MaxRows: filesReported})
	if err != nil {
		return FilingReport{}, fmt.Errorf("list the files of item %d: %w", itemID, err)
	}
	if len(files) == 0 {
		return FilingReport{}, fmt.Errorf("item %d: %w", itemID, ErrNothingToReport)
	}
	libraryID, err := queries.GetFilingLibraryOfItem(ctx, itemID)
	if err != nil || libraryID == nil {
		return FilingReport{}, fmt.Errorf("find item %d's library: %w", itemID, errors.Join(err, ErrNothingToReport))
	}
	work, err := reports.workOf(ctx, queries, itemID, *libraryID)
	if err != nil {
		return FilingReport{}, err
	}
	sidecars, err := sidecarsOf(ctx, queries, files)
	if err != nil {
		return FilingReport{}, err
	}
	now := reports.clock.Now().UTC()
	text := work.markdownWithin(instancedir.ReportMostBytes, reports.version, now, files, sidecars)
	name := "filed-wrongly-" + strconv.FormatInt(itemID, 10) + "-" + now.Format(instancedir.TimeLayout) + ".md"
	kept, err := reports.reports.WriteReport(name, []byte(text))
	if err != nil {
		return FilingReport{}, fmt.Errorf("keep the report of item %d: %w", itemID, err)
	}
	return FilingReport{Name: name, Path: kept, Markdown: text}, nil
}

// sidecarsOf is every sidecar attached to the files' places: their NFO files, subtitles and images.
func sidecarsOf(
	ctx context.Context, queries *sqlcgen.Queries, files []sqlcgen.ListFilesOfWorkRow,
) ([]sqlcgen.ListSidecarsBesidePlacesRow, error) {
	places := make([]int64, len(files))
	for index, file := range files {
		places[index] = file.PlaceID
	}
	encoded, err := json.Marshal(places)
	if err != nil {
		return nil, fmt.Errorf("encode %d place ids: %w", len(places), err)
	}
	sidecars, err := queries.ListSidecarsBesidePlaces(ctx, sqlcgen.ListSidecarsBesidePlacesParams{
		SidecarKindsJSON: sidecarKindsJSON(nodeproto.SidecarNFO, nodeproto.SidecarSubtitle, nodeproto.SidecarImage),
		PlaceIdsJSON:     string(encoded),
	})
	if err != nil {
		return nil, fmt.Errorf("list the sidecars of %d places: %w", len(places), err)
	}
	return sidecars, nil
}

// List lists the reports, newest first.
func (reports *FilingReports) List() ([]instancedir.ReportFile, error) {
	listed, err := reports.reports.ListReports()
	if err != nil {
		return nil, fmt.Errorf("list the reports: %w", err)
	}
	return listed, nil
}

// Read is one report's text; instancedir.ErrNotFound when there is none of that name.
func (reports *FilingReports) Read(name string) (string, error) {
	contents, err := reports.reports.ReadReport(name)
	if err != nil {
		return "", fmt.Errorf("read report %s: %w", name, err)
	}
	return string(contents), nil
}

// Path is where a report is on the core's filesystem, for the admin to find it there.
func (reports *FilingReports) Path(name string) string {
	return reports.reports.ReportPath(name)
}

// Delete removes a report the admin has dealt with; instancedir.ErrNotFound when there is none of
// that name.
func (reports *FilingReports) Delete(name string) error {
	if err := reports.reports.DeleteReport(name); err != nil {
		return fmt.Errorf("delete report %s: %w", name, err)
	}
	return nil
}

// reportedWork is what a report says of the work it is about: its name and year, how it was
// identified, the ids it was matched to, and its library's kind and roots.
type reportedWork struct {
	name, kind, identification string
	year                       int64
	isGuessed                  bool
	providerIDs                []string
	libraryKind                string
	roots                      []string
}

func (reports *FilingReports) workOf(
	ctx context.Context, queries *sqlcgen.Queries, itemID, libraryID int64,
) (reportedWork, error) {
	work := reportedWork{}
	if series, err := store.OrNotFound(queries.GetSeriesDetail(ctx, itemID)); err == nil {
		work.kind, work.name, work.year = "series", ptr.ValueOrZero(series.Name), ptr.ValueOrZero(series.Year)
		work.identification, work.isGuessed = ptr.ValueOrZero(series.IdentificationState), series.IsGuessed
	} else if errors.Is(err, store.ErrNotFound) {
		title, titleErr := queries.GetWorkDetail(ctx, itemID)
		if titleErr != nil {
			return reportedWork{}, fmt.Errorf("read title %d: %w", itemID, titleErr)
		}
		work.kind, work.name, work.year = title.Kind, ptr.ValueOrZero(title.Name), ptr.ValueOrZero(title.Year)
		work.identification, work.isGuessed = ptr.ValueOrZero(title.IdentificationState), title.IsGuessed
	} else {
		return reportedWork{}, fmt.Errorf("read series %d: %w", itemID, err)
	}
	ids, err := queries.ListItemProviderIDs(ctx, itemID)
	if err != nil {
		return reportedWork{}, fmt.Errorf("list item %d's ids: %w", itemID, err)
	}
	for _, id := range ids {
		work.providerIDs = append(work.providerIDs, id.Provider+":"+id.ProviderID)
	}
	held, err := queries.GetLibraryForIdentify(ctx, libraryID)
	if err != nil {
		return reportedWork{}, fmt.Errorf("read library %d: %w", libraryID, err)
	}
	work.libraryKind = held.Kind
	roots, err := queries.ListLibraryRoots(ctx, libraryID)
	if err != nil {
		return reportedWork{}, fmt.Errorf("list library %d's roots: %w", libraryID, err)
	}
	for _, root := range roots {
		work.roots = append(work.roots, root.NodePath)
	}
	return work, nil
}

// markdownWithin is the report's text, listing as many of its files as keep it within most bytes:
// all of them, unless so many have names so long that it would not fit (D919).
func (work reportedWork) markdownWithin(
	most int, version string, at time.Time, files []sqlcgen.ListFilesOfWorkRow,
	sidecars []sqlcgen.ListSidecarsBesidePlacesRow,
) string {
	listed := len(files)
	for {
		text := work.markdown(version, at, files[:listed], sidecars, listed < len(files))
		if len(text) <= most || listed == 1 {
			return text
		}
		listed /= 2
	}
}

// markdown is the report's text. Its files are drawn as a tree of the folders below their
// library's folder, which is what the parser reads; the folder itself, the server's own, is left
// out. Beside each file is what its path was read as, how it was filed and how it is identified,
// each written only where it differs from the one above it; beneath, its sidecars, one line for each
// kind in each folder (D919).
func (work reportedWork) markdown(
	version string, at time.Time, files []sqlcgen.ListFilesOfWorkRow, sidecars []sqlcgen.ListSidecarsBesidePlacesRow,
	isCut bool,
) string {
	var text strings.Builder
	fmt.Fprintf(&text, "# Filed wrongly: %s\n\n", markdownText(work.name))
	fmt.Fprintf(&text, "- Orpheum %s, %s\n", version, at.Format(time.RFC3339))
	fmt.Fprintf(&text, "- A %s library\n", work.libraryKind)
	matched := "no provider id"
	if len(work.providerIDs) > 0 {
		matched = strings.Join(work.providerIDs, ", ")
	}
	guess := ""
	if work.isGuessed {
		guess = ", a guess no one confirmed"
	}
	fmt.Fprintf(&text, "- Filed as the %s %q%s, %s (%s%s)\n\n", work.kind, work.name, yearText(work.year),
		work.identification, matched, guess)
	text.WriteString("Edit anything here you would rather not post, such as names of your own, before posting " +
		"it as an issue.\n\n## Its files\n\n")
	tree := facttree.New("extracted from the path", "filed as: how, why → where", "identification")
	reported := map[int64]bool{}
	for _, file := range files {
		relative := work.relative(file.Path)
		tree.Add(relative, work.readAs(relative), work.filedAs(file), ptr.ValueOrZero(file.IdentificationState))
		reported[file.PlaceID] = true
	}
	work.addSidecars(tree, sidecars, reported)
	drawn := tree.String()
	fence := "```"
	for strings.Contains(drawn, fence) {
		fence += "`"
	}
	text.WriteString(fence + "text\n" + drawn + fence + "\n")
	if isCut || len(files) == filesReported {
		fmt.Fprintf(&text, "\nOnly the first %d files are listed.\n", len(files))
	}
	text.WriteString("\n## What it should have been\n\n(Say here what you expected.)\n")
	return text.String()
}

// sidecarKindName is the words a line of several sidecars of a kind says.
func sidecarKindName(kind string) string {
	switch nodeproto.SidecarKind(kind) {
	case nodeproto.SidecarNFO:
		return "NFO files"
	case nodeproto.SidecarSubtitle:
		return "subtitles"
	case nodeproto.SidecarImage:
		return "images"
	}
	return kind + " files"
}

// addSidecars adds the sidecars of the files reported: one alone in its folder by its name, several
// of a kind in a folder as one line that counts them and names them by what they do not share.
func (work reportedWork) addSidecars(
	tree *facttree.Tree, sidecars []sqlcgen.ListSidecarsBesidePlacesRow, reported map[int64]bool,
) {
	type folderKind struct{ folder, kind string }
	names := map[folderKind][]string{}
	for _, sidecar := range sidecars {
		if !reported[sidecar.PlaceID] {
			continue
		}
		relative := work.relative(sidecar.Path)
		group := folderKind{folder: path.Dir(relative), kind: sidecar.SidecarKind}
		if group.folder == "." {
			group.folder = ""
		}
		names[group] = append(names[group], path.Base(relative))
	}
	for group, named := range names {
		slices.Sort(named)
		named = slices.Compact(named)
		if len(named) == 1 {
			tree.Note(group.folder, named[0])
			continue
		}
		tree.Note(group.folder, fmt.Sprintf("%d %s: %s", len(named), sidecarKindName(group.kind), namesApart(named)))
	}
}

// namesApart is names, sorted, each shown by what follows the start they all share, the first
// sidecarNamesListed of them.
func namesApart(names []string) string {
	shared := names[0]
	for _, name := range names[1:] {
		for !strings.HasPrefix(name, shared) {
			_, size := utf8.DecodeLastRuneInString(shared)
			shared = shared[:len(shared)-size]
		}
	}
	shown := make([]string, 0, min(len(names), sidecarNamesListed))
	for _, name := range names[:min(len(names), sidecarNamesListed)] {
		if shared == "" {
			shown = append(shown, name)
		} else {
			shown = append(shown, "…"+strings.TrimPrefix(name, shared))
		}
	}
	listed := strings.Join(shown, ", ")
	if len(names) > sidecarNamesListed {
		listed += fmt.Sprintf(" and %d more", len(names)-sidecarNamesListed)
	}
	return listed
}

// relative is a path below the library's folder that holds it, or the path as it is under none.
func (work reportedWork) relative(reported string) string {
	relative, _ := belowRoots(reported, work.roots)
	return relative
}

// readAs is what the parser reads from a path in the work's library, as the pass would: the name
// only where it is not the work's.
func (work reportedWork) readAs(relative string) string {
	parsed := ParsePath(relative)
	if work.libraryKind == library.LibraryKindSeries {
		parsed = ParseEpisodePath(relative)
	}
	named := ""
	if parsed.Name != work.name {
		named = fmt.Sprintf("%q ", parsed.Name)
	}
	if parsed.Kind != library.TitleKindEpisode {
		year := strings.TrimSpace(yearText(int64(parsed.Year)))
		return strings.TrimSpace(fmt.Sprintf("%s %s%s", parsed.Kind, named, year))
	}
	if parsed.IsUnnumbered {
		return fmt.Sprintf("%sno number, %q", named, parsed.EpisodeName)
	}
	place := fmt.Sprintf("S%02dE%02d", parsed.Season, parsed.Episode)
	if parsed.EpisodeEnd > parsed.Episode {
		place += fmt.Sprintf("-E%02d", parsed.EpisodeEnd)
	}
	return named + place
}

// filedAs is how a file was filed: its filing, why, and the title it is in.
func (work reportedWork) filedAs(file sqlcgen.ListFilesOfWorkRow) string {
	filed := file.Filing
	if reason := ptr.ValueOrZero(file.FilingReason); reason != "" {
		filed += ", " + reason
	}
	return filed + " → " + work.titleOf(file)
}

// titleOf is the title a file was filed in: an episode by its place and name, another title by its
// kind, and its name and year where they are not the work's.
func (work reportedWork) titleOf(file sqlcgen.ListFilesOfWorkRow) string {
	if file.WorkKind != library.TitleKindEpisode {
		title := file.WorkKind
		if file.WorkName != work.name {
			title += fmt.Sprintf(" %q", file.WorkName)
		}
		if year := ptr.ValueOrZero(file.Year); year != work.year {
			title += yearText(year)
		}
		return title
	}
	title := fmt.Sprintf("season %d, no number", ptr.ValueOrZero(file.GroupNumber))
	if file.NumberInGroup != nil {
		title = fmt.Sprintf("S%02dE%02d", ptr.ValueOrZero(file.GroupNumber), *file.NumberInGroup)
	}
	if file.WorkName != "" {
		title += fmt.Sprintf(" %q", file.WorkName)
	}
	return title
}

// yearText is " (1995)", or nothing for no year.
func yearText(year int64) string {
	if year == 0 {
		return ""
	}
	return " (" + strconv.FormatInt(year, 10) + ")"
}

// markdownText is text that cannot break a table's row: no pipe, no line break.
func markdownText(text string) string {
	return strings.NewReplacer("|", "\\|", "\n", " ", "\r", " ").Replace(text)
}
