// SPDX-License-Identifier: AGPL-3.0-or-later

package identify

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"time"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/core/textindex"
	"github.com/kstenerud/orpheum/internal/platform/ptr"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// Refusals a person's request can meet.
var (
	// ErrNoItem is a film, episode or series that does not exist or was removed.
	ErrNoItem = errors.New("no such title or series")
	// ErrNotChoosable is an episode: its series is what is matched (D209).
	ErrNotChoosable = errors.New("an episode takes its match from its series; choose the series'")
	// ErrNeverMatched is an other video, which is never matched online (D349 §10).
	ErrNeverMatched = errors.New("an other video is never matched online")
	// ErrUnknownProvider is a provider this server has no client for.
	ErrUnknownProvider = errors.New("no such provider")
	// ErrUnknownField is a field that cannot be overridden on this item.
	ErrUnknownField = errors.New("no such field")
	// ErrBadValue is an override value the field cannot hold.
	ErrBadValue = errors.New("the value does not fit the field")
	// ErrNoOverride is a field with no override to remove.
	ErrNoOverride = errors.New("the field has no override")
	// ErrNotGuessed is an item whose match is no guess the matcher made, so nothing to confirm.
	ErrNotGuessed = errors.New("its match is no guess to confirm")
)

// IdentificationStates are the states of identification a list can ask for.
func IdentificationStates() []string {
	return []string{
		identificationIdentified, identificationAmbiguous, identificationUnidentified, identificationConfirmed,
	}
}

// OverridableFields are the fields a person can override on a title (D183); a series has fewer.
func OverridableFields() []string {
	return []string{fieldName, fieldOverview, fieldTagline, fieldYear, fieldRuntimeMs}
}

func seriesOverridableFields() []string { return []string{fieldName, fieldOverview, fieldYear} }

// otherOverridableFields are an other video's: its name and overview, and when it was recorded
// (D349 §4).
func otherOverridableFields() []string { return []string{fieldName, fieldOverview, fieldRecordedAt} }

// Chooser is what a person does about identification: see the titles and series in a state,
// see an ambiguous one's candidates, choose its match, and override a field (D172, D183, D209).
type Chooser struct {
	matcher *Matcher
	pass    *Pass
}

// NewChooser returns the chooser.
func NewChooser(matcher *Matcher, pass *Pass) *Chooser {
	return &Chooser{matcher: matcher, pass: pass}
}

// ItemSummary is one title or series in a list.
type ItemSummary struct {
	ID                  int64
	Kind                string // a title's kind, or "series"
	Name                string
	Year                int64
	IdentificationState string
	FollowedSource      string
	FollowedSourceID    string
	// FetchFailure is why its last fetch failed through its own fault, and when; nil when it did
	// not. A person's refresh, "try again", clears it (D231 §4).
	FetchFailure *FetchFailure
	// RefreshRequestedAt is when a person asked for it to be refreshed, while no fetch has
	// answered yet; zero when nobody is waiting.
	RefreshRequestedAt time.Time
}

// FetchFailure is an item's own failure to be fetched: what the provider or the job said, and
// when.
type FetchFailure struct {
	Failure  string
	FailedAt time.Time
}

// fetchFailureOf is a failure as a list's row has it, or nil.
func fetchFailureOf(failure *string, failedAt *int64) *FetchFailure {
	if failure == nil {
		return nil
	}
	return &FetchFailure{Failure: *failure, FailedAt: time.UnixMilli(ptr.ValueOrZero(failedAt))}
}

// requestedAtOf is a refresh request's time as a list's row has it, or zero.
func requestedAtOf(requestedAt *int64) time.Time {
	if requestedAt == nil {
		return time.Time{}
	}
	return time.UnixMilli(*requestedAt)
}

// ItemsPage is one page of the titles and series in a state of identification.
type ItemsPage struct {
	Items []ItemSummary
	// NextCursor is the next page's cursor; empty on the last page.
	NextCursor string
}

// Items lists a page of the titles and series in one state of identification, by name, of the
// libraries reach reaches (D243 §4): at most limit, after cursor, a page's NextCursor, empty for the
// first; a cursor this server did not give is library.ErrBadCursor (D425 §7).
func (chooser *Chooser) Items(
	ctx context.Context, reach auth.Reach, identification, cursor string, limit int64,
) (ItemsPage, error) {
	afterName, afterID, err := library.DecodeCursor(cursor)
	if err != nil {
		return ItemsPage{}, fmt.Errorf("list by identification: %w", err)
	}
	queries := chooser.matcher.database.Read()
	isEveryLibrary, libraryIDsJSON := reach.QueryArgs()
	// Each kind's next limit+1 after the cursor, merged: the page is the first limit, and one more
	// says another page follows.
	titles, err := queries.ListWorksByIdentification(ctx, sqlcgen.ListWorksByIdentificationParams{
		IdentificationState: ptr.NilIfZero(identification), IsEveryLibrary: isEveryLibrary,
		LibraryIdsJSON: libraryIDsJSON,
		AfterName:      string(afterName), AfterID: afterID, RowLimit: limit + 1,
	})
	if err != nil {
		return ItemsPage{}, fmt.Errorf("list %s titles: %w", identification, err)
	}
	series, err := queries.ListSeriesByIdentification(ctx, sqlcgen.ListSeriesByIdentificationParams{
		IdentificationState: &identification, IsEveryLibrary: isEveryLibrary, LibraryIdsJSON: libraryIDsJSON,
		AfterName: string(afterName), AfterID: afterID, RowLimit: limit + 1,
	})
	if err != nil {
		return ItemsPage{}, fmt.Errorf("list %s series: %w", identification, err)
	}
	items := make([]ItemSummary, 0, len(titles)+len(series))
	for _, row := range titles {
		items = append(items, ItemSummary{
			ID: row.ID, Kind: row.Kind, Name: ptr.ValueOrZero(row.Name),
			Year: ptr.ValueOrZero(row.Year), IdentificationState: ptr.ValueOrZero(row.IdentificationState),
			FollowedSource:     ptr.ValueOrZero(row.FollowedSource),
			FollowedSourceID:   ptr.ValueOrZero(row.FollowedSourceID),
			FetchFailure:       fetchFailureOf(row.FetchFailure, row.FetchFailedAtMs),
			RefreshRequestedAt: requestedAtOf(row.RefreshRequestedAtMs),
		})
	}
	for _, row := range series {
		items = append(items, ItemSummary{
			ID: row.ID, Kind: KindSeries, Name: ptr.ValueOrZero(row.Name),
			Year: ptr.ValueOrZero(row.Year), IdentificationState: ptr.ValueOrZero(row.IdentificationState),
			FollowedSource:     ptr.ValueOrZero(row.FollowedSource),
			FollowedSourceID:   ptr.ValueOrZero(row.FollowedSourceID),
			FetchFailure:       fetchFailureOf(row.FetchFailure, row.FetchFailedAtMs),
			RefreshRequestedAt: requestedAtOf(row.RefreshRequestedAtMs),
		})
	}
	slices.SortStableFunc(items, func(a, b ItemSummary) int {
		return cmp.Or(cmp.Compare(a.Name, b.Name), cmp.Compare(a.ID, b.ID))
	})
	page := ItemsPage{Items: items}
	if int64(len(items)) > limit {
		page.Items = items[:limit]
		last := page.Items[limit-1]
		page.NextCursor = library.EncodeCursor([]byte(last.Name), last.ID)
	}
	return page, nil
}

// WaitingForAPerson counts the films and series whose match waits for a person, as "Needs a
// match" lists them: several found, or none after a search. An episode is its series' (D209), and
// one not searched yet waits for no one. The status tray's warning sign counts them (the owner,
// 2026-10-13), in one query over an index of the few it can be (D303; the access audit's A7).
func (chooser *Chooser) WaitingForAPerson(ctx context.Context) (int, error) {
	count, err := chooser.matcher.database.Read().CountWaitingForAPerson(ctx)
	if err != nil {
		return 0, fmt.Errorf("count what waits for a person's match: %w", err)
	}
	return int(count), nil
}

// target is the title or series a request names.
type target struct {
	title    sqlcgen.GetWorkForMatchRow
	series   sqlcgen.GetSeriesForMatchRow
	isSeries bool
}

func (item target) id() int64 {
	if item.isSeries {
		return item.series.ID
	}
	return item.title.ID
}

func (item target) searchQuery() Query {
	if item.isSeries {
		return Query{
			Kind: KindSeries, Name: ptr.ValueOrZero(item.series.Name), Year: int(ptr.ValueOrZero(item.series.Year)),
		}
	}
	return Query{
		Kind: item.title.Kind, Name: ptr.ValueOrZero(item.title.Name), Year: int(ptr.ValueOrZero(item.title.Year)),
	}
}

func (item target) metadataSource() string {
	if item.isSeries {
		return item.series.MetadataSource
	}
	return item.title.MetadataSource
}

func (item target) libraryID() *int64 {
	if item.isSeries {
		return item.series.FilingLibraryID
	}
	return item.title.FilingLibraryID
}

// Candidates are a film's or series' kept search results, best first. When none are kept, as
// after cache.db lost them or for a match settled by one clear winner, it is searched once more:
// an ambiguous one is chosen from them, and a matched one corrected by them, "Identified
// incorrectly" (schema.md, cache.db; D301 §2).
func (chooser *Chooser) Candidates(ctx context.Context, itemID int64) ([]Candidate, string, error) {
	item, err := chooser.readTarget(ctx, itemID)
	if err != nil {
		return nil, "", err
	}
	candidates, provider, err := chooser.matcher.keptCandidates(ctx, itemID)
	if err != nil || len(candidates) > 0 {
		return candidates, provider, err
	}
	return chooser.searchAgain(ctx, item)
}

func (chooser *Chooser) searchAgain(ctx context.Context, item target) ([]Candidate, string, error) {
	provider, known := chooser.matcher.providers[providerOf(item.metadataSource())]
	if !known {
		return []Candidate{}, "", nil // an NFO library's item has no provider to ask
	}
	_, candidates, err := searchWithSpellings(ctx, provider, item.searchQuery())
	if err != nil {
		return nil, "", err
	}
	if err := chooser.matcher.keepCandidates(ctx, provider, item.id(), candidates); err != nil {
		return nil, "", err
	}
	return candidates, provider.Name(), nil
}

// Choose matches a film or series to a work a person chose: fetched, stored and permanent, over
// any NFO and every later pass (D172, D209). The candidates are no longer needed, and the item's
// own failure to be fetched, and a refresh it answers, are settled (D231 §4).
func (chooser *Chooser) Choose(ctx context.Context, itemID int64, providerName, providerID string) error {
	item, err := chooser.readTarget(ctx, itemID)
	if err != nil {
		return err
	}
	if !item.isSeries && item.title.Kind == library.TitleKindEpisode {
		return fmt.Errorf("title %d: %w", itemID, ErrNotChoosable)
	}
	if !item.isSeries && item.title.Kind == library.TitleKindOther {
		return fmt.Errorf("title %d: %w", itemID, ErrNeverMatched)
	}
	provider, known := chooser.matcher.providers[providerName]
	if !known {
		return fmt.Errorf("%q: %w", providerName, ErrUnknownProvider)
	}
	if item.isSeries {
		err = chooser.matcher.database.Write(ctx, func(queries *sqlcgen.Queries) error {
			return queries.DeleteSeasonListings(ctx, sqlcgen.DeleteSeasonListingsParams{
				ItemID: itemID, Provider: provider.Name(),
			})
		})
		if err != nil {
			return fmt.Errorf("drop series %d's season listings: %w", itemID, err)
		}
		err = chooser.matcher.acceptSeries(ctx, provider, item.series, providerID, identificationConfirmed)
	} else {
		err = chooser.matcher.accept(ctx, provider, item.title, providerID, identificationConfirmed)
	}
	if err != nil {
		return err
	}
	err = chooser.matcher.settle(ctx, itemID, chooser.matcher.clock.Now().UnixMilli())
	if err != nil {
		return err
	}
	// A person's choice is no guess, whichever they chose (D301 §4).
	err = chooser.matcher.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		return queries.ClearGuessedMatch(ctx, itemID)
	})
	if err != nil {
		return fmt.Errorf("clear item %d's guess: %w", itemID, err)
	}
	return chooser.matcher.dropCandidates(ctx, itemID)
}

// ConfirmGuess confirms a match the matcher guessed, a film's or a series' (D301 §4) or an episode
// placed by its name (D307 §2), as it stands: "Identified correctly". It is a person's from then on,
// as a chosen one is, never moved by a later pass (D172), its guess's mark gone and the candidates
// kept for correcting it no longer needed. One already confirmed is left as it is; one not guessed
// is refused, ErrNotGuessed.
func (chooser *Chooser) ConfirmGuess(ctx context.Context, itemID int64) error {
	item, err := chooser.readTarget(ctx, itemID)
	if err != nil {
		return err
	}
	err = chooser.matcher.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		isGuessed, guessedErr := queries.IsGuessedMatch(ctx, itemID)
		if guessedErr != nil {
			return fmt.Errorf("read whether it is a guess: %w", guessedErr)
		}
		if !isGuessed {
			return refuseUnlessConfirmed(ctx, queries, item)
		}
		var confirmErr error
		if item.isSeries {
			confirmErr = queries.ConfirmSeriesMatch(ctx, itemID)
		} else {
			confirmErr = queries.ConfirmWorkMatch(ctx, itemID)
		}
		if confirmErr != nil {
			return fmt.Errorf("confirm its match: %w", confirmErr)
		}
		return queries.ClearGuessedMatch(ctx, itemID)
	})
	if err != nil {
		return fmt.Errorf("confirm item %d's guess: %w", itemID, err)
	}
	return chooser.matcher.dropCandidates(ctx, itemID)
}

// refuseUnlessConfirmed is nil for an item no guess marks that a person confirmed already, as by a
// request sent twice, read in the confirming write; ErrNotGuessed otherwise.
func refuseUnlessConfirmed(ctx context.Context, queries *sqlcgen.Queries, item target) error {
	var state string
	if item.isSeries {
		series, err := queries.GetSeriesForMatch(ctx, item.id())
		if err != nil {
			return fmt.Errorf("read its match: %w", err)
		}
		state = ptr.ValueOrZero(series.IdentificationState)
	} else {
		held, err := queries.GetWorkIdentification(ctx, item.id())
		if err != nil {
			return fmt.Errorf("read its match: %w", err)
		}
		state = ptr.ValueOrZero(held)
	}
	if state == identificationConfirmed {
		return nil
	}
	return fmt.Errorf("item %d: %w", item.id(), ErrNotGuessed)
}

// isSearchField is whether a field is one a search for candidates is made with: changing it makes
// the kept candidates another search's (D223 §7).
func isSearchField(field string) bool {
	return field == fieldName || field == fieldYear
}

// SetOverride sets a field on a title or series to a person's value, which every source and
// pass keeps (D183), and re-derives its library.
func (chooser *Chooser) SetOverride(ctx context.Context, itemID int64, field, value string, setByUserID int64) error {
	// A person's text is cleaned where it enters (principles §22): it is shown to everyone.
	if field == fieldOverview {
		value = textindex.Prose(value)
	} else {
		value = textindex.Line(value)
	}
	item, err := chooser.readTarget(ctx, itemID)
	if err != nil {
		return err
	}
	if checkErr := checkOverride(item, field, value); checkErr != nil {
		return checkErr
	}
	err = chooser.matcher.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		return queries.UpsertOverride(ctx, sqlcgen.UpsertOverrideParams{
			ItemID: itemID, Field: field, OverrideValue: value, SetByUserID: &setByUserID,
			SetAtMs: chooser.matcher.clock.Now().UnixMilli(),
		})
	})
	if err != nil {
		return fmt.Errorf("override item %d's %s: %w", itemID, field, err)
	}
	if isSearchField(field) {
		if err := chooser.matcher.dropCandidates(ctx, itemID); err != nil {
			return err
		}
	}
	return chooser.rederive(ctx, item)
}

// ClearOverride removes a field's override, so the field follows its source again (D183).
func (chooser *Chooser) ClearOverride(ctx context.Context, itemID int64, field string) error {
	item, err := chooser.readTarget(ctx, itemID)
	if err != nil {
		return err
	}
	if !slices.Contains(fieldsOf(item), field) {
		return fmt.Errorf("%q: %w", field, ErrUnknownField)
	}
	var removed int64
	err = chooser.matcher.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		var deleteErr error
		removed, deleteErr = queries.DeleteOverride(ctx, sqlcgen.DeleteOverrideParams{ItemID: itemID, Field: field})
		return deleteErr //nolint:wrapcheck // wrapped below, outside the transaction
	})
	if err != nil {
		return fmt.Errorf("remove item %d's %s override: %w", itemID, field, err)
	}
	if removed == 0 {
		return fmt.Errorf("item %d's %s: %w", itemID, field, ErrNoOverride)
	}
	if isSearchField(field) {
		if err := chooser.matcher.dropCandidates(ctx, itemID); err != nil {
			return err
		}
	}
	return chooser.rederive(ctx, item)
}

func fieldsOf(item target) []string {
	switch {
	case item.isSeries:
		return seriesOverridableFields()
	case item.title.Kind == library.TitleKindOther:
		return otherOverridableFields()
	}
	return OverridableFields()
}

func checkOverride(item target, field, value string) error {
	if !slices.Contains(fieldsOf(item), field) {
		return fmt.Errorf("%q: %w", field, ErrUnknownField)
	}
	switch field {
	case fieldYear, fieldRuntimeMs, fieldRecordedAt:
		if number, err := strconv.ParseInt(value, 10, 64); err != nil || number <= 0 {
			return fmt.Errorf("%s %q: %w; it takes a whole number above zero", field, value, ErrBadValue)
		}
	case fieldName:
		if value == "" {
			return fmt.Errorf("%s: %w; a name cannot be empty", field, ErrBadValue)
		}
	case fieldOverview, fieldTagline:
	default:
		return fmt.Errorf("%q: %w", field, ErrUnknownField)
	}
	return nil
}

// rederive runs the pass over the item's library, which is how its values are resolved.
func (chooser *Chooser) rederive(ctx context.Context, item target) error {
	libraryID := item.libraryID()
	if libraryID == nil {
		return nil
	}
	if _, err := chooser.pass.IdentifyLibrary(ctx, *libraryID); err != nil {
		return err
	}
	return nil
}

// readTarget reads the title or series an id names.
func (chooser *Chooser) readTarget(ctx context.Context, itemID int64) (target, error) {
	return chooser.matcher.readTarget(ctx, itemID)
}

// readTarget reads the title or series an id names.
func (matcher *Matcher) readTarget(ctx context.Context, itemID int64) (target, error) {
	queries := matcher.database.Read()
	kind, err := store.OrNotFound(queries.GetItemKind(ctx, itemID))
	if errors.Is(err, store.ErrNotFound) {
		return target{}, fmt.Errorf("item %d: %w", itemID, ErrNoItem)
	}
	if err != nil {
		return target{}, fmt.Errorf("read item %d: %w", itemID, err)
	}
	var item target
	if kind == KindSeries {
		item.isSeries = true
		item.series, err = store.OrNotFound(queries.GetSeriesForMatch(ctx, itemID))
	} else {
		item.title, err = store.OrNotFound(queries.GetWorkForMatch(ctx, itemID))
	}
	if errors.Is(err, store.ErrNotFound) {
		return target{}, fmt.Errorf("item %d: %w", itemID, ErrNoItem)
	}
	if err != nil {
		return target{}, fmt.Errorf("read item %d: %w", itemID, err)
	}
	return item, nil
}
