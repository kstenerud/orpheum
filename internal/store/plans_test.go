// SPDX-License-Identifier: AGPL-3.0-or-later

package store

import (
	"database/sql"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// listQuery is one of the store's queries, as its file writes it.
type listQuery struct {
	name    string
	kind    string // sqlc's command: one, many, exec…
	sql     string
	comment string // its comment lines, which say why it reads or writes as it does
}

var (
	queryName = regexp.MustCompile(`(?m)^-- name: (\w+) :(\w+)\s*$`)
	queryArg  = regexp.MustCompile(`sqlc\.n?arg\(\w+\)`)
	fullScan  = regexp.MustCompile(`^SCAN (\w+)$`)
	// An INSERT of values, not of a query's rows.
	insertsValues = regexp.MustCompile(`(?is)^\s*INSERT\b[^;]*\bVALUES\b`)
	// A plan line that reads every row of a table, or of an index over all of it, or
	// builds an index for one execution because none serves it (sql.md section 13, DL1).
	// A WITHOUT ROWID table's own key is its rows, so reading all of it is SCAN … USING PRIMARY KEY.
	wholeRead = regexp.MustCompile(
		`^(SCAN (\w+)( USING (COVERING )?INDEX \w+| USING PRIMARY KEY)?|.*AUTOMATIC .*INDEX.*)$`)
)

// queriesIn are every query in the .sql files of directory, their arguments made placeholders.
func queriesIn(t *testing.T, directory string) []listQuery {
	t.Helper()
	paths, err := filepath.Glob(filepath.Join(directory, "*.sql"))
	if err != nil {
		t.Fatal(err)
	}
	var found []listQuery
	for _, path := range paths {
		text, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		marks := queryName.FindAllSubmatchIndex(text, -1)
		for index, mark := range marks {
			end := len(text)
			if index+1 < len(marks) {
				end = marks[index+1][0]
			}
			var body, comment []string
			for line := range strings.SplitSeq(string(text[mark[1]:end]), "\n") {
				if strings.HasPrefix(strings.TrimSpace(line), "--") {
					comment = append(comment, line)
				} else {
					body = append(body, line)
				}
			}
			found = append(found, listQuery{
				name: string(text[mark[2]:mark[3]]), kind: string(text[mark[4]:mark[5]]),
				sql: queryArg.ReplaceAllString(strings.Join(body, "\n"), "?"), comment: strings.Join(comment, "\n"),
			})
		}
	}
	return found
}

// listingQueries are the :many queries named List… in the query files.
func listingQueries(t *testing.T) []listQuery {
	t.Helper()
	return slices.DeleteFunc(queriesIn(t, "queries"), func(query listQuery) bool {
		return query.kind != "many" || !strings.HasPrefix(query.name, "List")
	})
}

// planOf is a query's plan, one line per step, on pool.
func planOf(t *testing.T, pool *sql.DB, query listQuery) []string {
	t.Helper()
	args := make([]any, strings.Count(query.sql, "?"))
	rows, err := pool.QueryContext(t.Context(), "EXPLAIN QUERY PLAN "+query.sql, args...)
	if err != nil {
		t.Fatalf("%s: %v", query.name, err)
	}
	defer func() { _ = rows.Close() }() //nolint:errcheck // read-only
	var lines []string
	for rows.Next() {
		var id, parent, unused int
		var detail string
		if err := rows.Scan(&id, &parent, &unused, &detail); err != nil {
			t.Fatal(err)
		}
		lines = append(lines, detail)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return lines
}

// fullyScannedTables are the tables a query's plan reads whole, without an index.
func fullyScannedTables(t *testing.T, database *Database, query listQuery) []string {
	t.Helper()
	var scanned []string
	for _, line := range planOf(t, database.readers, query) {
		if match := fullScan.FindStringSubmatch(line); match != nil {
			scanned = append(scanned, match[1])
		}
	}
	return scanned
}

// wholeReads are the lines of a query's plan that read a whole table or index, or build an index
// for one execution.
func wholeReads(t *testing.T, pool *sql.DB, query listQuery) []string {
	t.Helper()
	var reads []string
	for _, line := range planOf(t, pool, query) {
		if wholeRead.MatchString(line) {
			reads = append(reads, line)
		}
	}
	return reads
}

// searchQueries are search's hand-written statements: those that find hits, and those that find the
// ids a searched list holds.
func searchQueries() []listQuery {
	return []listQuery{
		{name: "SearchWords", sql: searchWordsSQL},
		{name: "SearchTrigram", sql: searchTrigramSQL},
		{name: "SearchSubstring", sql: searchSubstringSQL},
		{name: "MatchWords", sql: matchWordsSQL},
		{name: "MatchTrigram", sql: matchTrigramSQL},
		{name: "MatchSubstring", sql: matchSubstringSQL},
		{name: "FindTitlesWords", sql: findTitlesWordsSQL},
		{name: "FindTitlesTrigram", sql: findTitlesTrigramSQL},
		{name: "FindTitlesSubstring", sql: findTitlesSubstringSQL},
		{name: "FindPeopleWords", sql: findPeopleWordsSQL},
		{name: "FindPeopleTrigram", sql: findPeopleTrigramSQL},
		{name: "FindPeopleSubstring", sql: findPeopleSubstringSQL},
	}
}

// Every query in both databases, and each of search's statements, reads by an index, or is listed
// in wholeReadsAllowed with why it may read a whole table: the plan check reads them all, not only
// the listing queries (D303, DL1; the access audit's A6 was a Get… that scanned every file). The
// plans are read on empty databases: without statistics SQLite plans the same whatever the rows.
func TestQueryPlans_EveryQueryReadsByAnIndexOrSaysWhy(t *testing.T) {
	t.Parallel()
	database := openMigrated(t)
	cache := openCacheAt(t, filepath.Join(t.TempDir(), "cache.db"))
	allowed := wholeReadsAllowed()
	check := func(pool *sql.DB, prefix string, queries []listQuery) {
		for _, query := range queries {
			name := prefix + query.name
			if insertsValues.MatchString(query.sql) {
				// The plan of an INSERT … VALUES lists the child tables' foreign-key bookkeeping,
				// which runs only while a deferred violation is outstanding, and none is deferred.
				continue
			}
			reads := wholeReads(t, pool, query)
			reason, isAllowed := allowed[name]
			delete(allowed, name)
			switch {
			case len(reads) > 0 && !isAllowed:
				t.Errorf("%s reads %q; give it an index, or list it in wholeReadsAllowed with why that is right "+
					"(sql.md section 13)", name, reads)
			case len(reads) == 0 && isAllowed:
				t.Errorf("%s no longer reads a whole table; take it off wholeReadsAllowed (%s)", name, reason)
			}
		}
	}
	check(database.readers, "", queriesIn(t, "queries"))
	check(database.readers, "", searchQueries())
	check(cache.database.readers, "cache.", queriesIn(t, filepath.Join("cache", "queries")))
	for name := range allowed {
		t.Errorf("wholeReadsAllowed names %s, which is no query", name)
	}
}

// wholeReadsAllowed are the queries that read a whole table or index, each with why that is right.
// A new one fails until it is listed here, and a listed one that no longer does fails until it is
// taken off. An entry naming D303 is a defect the redesign removes (sql.md section 13).
func wholeReadsAllowed() map[string]string {
	const (
		few   = "a household has a handful: "
		sweep = "a background sweep over the library, which D303 phase C makes incremental: "
		// folders is a read of whether a place is covered, through place_library, version_library or
		// library_place: the library folders on its node, a handful, read whole (D363).
		folders = "a household has a handful of library folders, those on a place's node read whole for " +
			"whether they cover it (D363): "
		// nested is library_place's read of which live folders lie inside another, every library
		// folder read whole once for the statement, a handful, so that a place pays one look among its
		// own folder's (D671 §3; refscale_folders_test.go measured a look for each place a fifth slower).
		nested = "a household has a handful of library folders, read whole once for which lie inside " +
			"another (D671): "
	)
	return map[string]string{
		// Lists reading library_place, by version_library or directly: nested's read alone.
		"CountFilmsListed":      nested + "the libraries owning its places",
		"CountLibraryFilings":   nested + "the libraries owning its places",
		"CountOrderingMembers":  nested + "the libraries owning its places",
		"CountOtherListed":      nested + "the libraries owning its places",
		"IsFileInSystemLibrary": nested + "the libraries owning its places",
		"IsFileReached":         nested + "the libraries owning its places",
		"cache.ListUnownedFileRecords": "the files no library owns, few but for a folder retired, read whole " +
			"to bring the record up to persistent.db's after each folder change and at start (D671 section 9)",
		"cache.ListUnownedFilesNotYetEvictable": "the files no library owns, few but for a folder retired, " +
			"read whole by the artwork ceiling's sweep under pressure (D671 section 9)",
		"ListOwnersOfFilesUnder": nested + "the libraries owning the places a folder change previews (D671 section 6)",
		"ListTitlesFiledUnder":   nested + "the titles filed under a folder a change previews (D671 section 6)",
		"ListUnownedFiles": nested + "every live place, after each folder change and at start, for those " +
			"no library owns (D671 section 9)",
		"ListEpisodesNotInOrdering":            nested + "the libraries owning its places",
		"ListFileWorks":                        nested + "the libraries owning its places",
		"ListFilesPage":                        nested + "the libraries owning its places",
		"ListFilesToReadThrough":               nested + "the libraries owning its places",
		"ListFilmsByAdded":                     nested + "the libraries owning its places",
		"ListFilmsByAddedAscending":            nested + "the libraries owning its places",
		"ListFilmsByName":                      nested + "the libraries owning its places",
		"ListFilmsByNameDescending":            nested + "the libraries owning its places",
		"ListFilmsByReleased":                  nested + "the libraries owning its places",
		"ListFilmsByReleasedAscending":         nested + "the libraries owning its places",
		"ListFilmsUndated":                     nested + "the libraries owning its places",
		"ListFirstEpisodes":                    nested + "the libraries owning its places",
		"ListLibrariesOfFile":                  nested + "the libraries owning its places",
		"ListLibraryNFOBodies":                 nested + "the libraries owning its places",
		"ListLibraryRecordedTimes":             nested + "the libraries owning its places",
		"ListLibraryVersionWorks":              nested + "the libraries owning its places",
		"ListLiveFileIDsOfLibrary":             nested + "the libraries owning its places",
		"ListLiveFileLocationsOfSeries":        nested + "the libraries owning its places",
		"ListLiveFileLocationsOfWorks":         nested + "the libraries owning its places",
		"ListOrderingMemberFilesWithPositions": nested + "the libraries owning its places",
		"ListOtherByAdded":                     nested + "the libraries owning its places",
		"ListOtherByAddedAscending":            nested + "the libraries owning its places",
		"ListOtherByFileName":                  nested + "the libraries owning its places",
		"ListOtherByFileNameDescending":        nested + "the libraries owning its places",
		"ListOtherByName":                      nested + "the libraries owning its places",
		"ListOtherByNameDescending":            nested + "the libraries owning its places",
		"ListOtherByRecorded":                  nested + "the libraries owning its places",
		"ListOtherByRecordedAscending":         nested + "the libraries owning its places",
		"ListOtherVideosOfLibrary":             nested + "the libraries owning its places",
		"ListRecentPlayPositions":              nested + "the libraries owning its places",
		"ListSeasonEpisodeDetails":             nested + "the libraries owning its places",
		"ListSeriesByProviderID":               nested + "the libraries owning its places",
		"ListSeriesEpisodeDetails":             nested + "the libraries owning its places",
		"ListSubtitleTracksOfVideo":            nested + "the libraries owning its places",
		"ListSystemVideos":                     nested + "the libraries owning its places",
		"ListUncoveredFilesUnder":              nested + "the libraries owning its places",
		"ListVideoFilesOfLibrary":              nested + "the libraries owning its places",
		"ListVideosForTrickplay":               nested + "the libraries owning its places",
		"ListWorkExtras":                       nested + "the libraries owning its places",
		"ListWorksByIdentification":            nested + "the libraries owning its places",
		"ListWorksByProviderID":                nested + "the libraries owning its places",
		"ListWorksNoLibraryLists":              nested + "the libraries owning its places",
		"ListWorksOfFileNoLibraryLists":        nested + "the libraries owning its places",
		"ListWorksToAdopt":                     nested + "the libraries owning its places",
		"ListWatchedToCarry": nested + "and every watched mark, a household's few hundred, once a pass, for " +
			"what it carries to a title filed anew as another kind's (D671 §7)",
		// Tables a household keeps small.
		"ListProviderMatchedLibraryIDs": few + "libraries; the first-match sweep lists them",
		"ListLiveLibraryIDs":            few + "libraries; the identification sweep lists them",
		"GetLiveLibraryByName":          few + "libraries; a name is checked when one is made or renamed",
		"ListLibraries":                 few + "libraries",
		"ListProblemReportKnownNames": "a problem report's download looks for every name that can say whose it is in " +
			"its free text, every title, root, library, person, device and node (D524)",
		"ListNodeFolders": "a problem report's download lists every folder of the live nodes, by id and path, a " +
			"household's handful of roots and library folders (proposals-2026-12-02 E1)",
		"ListUnknownFailures": "an admin's export and Needs attention page show every failure of unknown cause, " +
			"as many as the kinds and subjects that failed (D509 section 3)",
		"ListPlayerFailures": "an admin's list of the files that failed reads every player's failure kept as its " +
			"file's fault, as many as the files and codes that failed (D590 section 1)",
		"ListFailedFileFacts": "an admin's list of the files that failed, and its count in what needs them, " +
			"read every row of the four tables keeping such facts for the few with a failure, never every " +
			"live place (TestQueryPlans_ASmallTableDrivesItsJoin); no failure column has an index (D583; " +
			"code-debt.md)",
		"ListFilesWithNoPicture": "an admin's list of the files that failed, and its count in what needs them, " +
			"read every live place for the few a scan found no picture in; no filing reason has an index " +
			"(media-kinds-and-sets.md section 11.2)",
		"cache.ListTrickplayFailures": "an admin's list of the files that failed reads every row of scrub-bar " +
			"pictures for the few that failed; the failure has no index (D583; code-debt.md)",
		"ListUnknownFailuresOfStartsBefore": "every failure of unknown cause is what it reads, once a start, " +
			"for the failures an earlier start left to try once more (D511 section 4)",
		"DeleteUnknownFailuresOfSubjects": "every failure of unknown cause is what it reads, as many as the " +
			"kinds and subjects that failed, for those of a rescan's subjects, of any kind, once a rescan " +
			"(D535 section 8)",
		"MoveProgressHidesToItem": few + "people; a title merged into another gives it each one's hiding, " +
			"found by its key",
		"cache.SummarizeResourceUse": "every row kept is what it sums: a minute's row for the core and each node, " +
			"pruned past a month, read when an admin opens the System page",
		"ListWatchedLiveFiles": "every file anyone watched is what it lists, by the covering index of play " +
			"position's files, once a minute, for their work's rung above the background (D324)",
		"ListLibrariesAtOrUnderRoot": few + "roots; a scan finds the libraries under its root once",
		"ListLiveRootPathsOnNode":    few + "roots; a scan's request finds the root it runs under",
		"ListLiveRootsOfNode":        few + "roots; retiring a node reads them",
		"ListLiveLibraryFolders":     few + "roots; an outside tool's request for scans matches its paths against them",
		"ListRootsOfNodeWithRetired": few + "roots, live and retired; a repoint's dry run and the repoint read them",
		// A repoint, which an admin asks for when a folder moved, rarely, counts these once for its dry
		// run: places by their text, which no index of place covers, and an index for so rare a read
		// would cost every scan's writes (repoint-library.md). Its list of places is read by index.
		"CountLookAlikePlacesUnder": "every place, once per repoint's dry run, for the folders spelled in another form",
		"ListCheckedRoots":          few + "roots; the scan schedule reads each one's last scan every 15 minutes",
		"ListUnavailablePlaces": few + "roots and disks in them; the unavailable ones' sweep reads them " +
			"every unavailableRootRescanSeconds (D328)",
		"ListOfflinePlaces": few + "roots and disks in them; the System page lists those offline (D328)",
		"ListWithheldRoots": few + "roots; the System page lists those whose scans wait for the admin",
		"ListLiveNodes":     few + "nodes",
		"ListTraktLinksToRead": few + "people with a Trakt link; whose watching is read, a tick at a time " +
			"(D610, stage c)",
		"ListTraktWriters": few + "people with a Trakt link; whose writes are sent, one each a second " +
			"(D622 section 8)",
		"EndEveryTraktHistoryOffer": few + "people with a Trakt link; the switch off ends every offer at " +
			"linking being sent, once (D622 section 9)",
		"ListRoles":         few + "roles and people; the admin lists them (D243 section 4)",
		"ListRoleLibraries": few + "roles' libraries; the admin lists them (D243 section 4)",
		"DeleteRole":        few + "people, whose roles a removed role's check reads",
		// Removing a person, which is rare, reads these once (D305).
		"ClearSettingsSetByRemovedUser":      few + "settings, a hundred or so",
		"ClearSecretsSetByRemovedUser":       few + "keys",
		"ClearOverridesSetByRemovedUser":     "the overrides people typed, a few hundred at most",
		"DeleteGrantsOfRemovedUser":          "every credential ever made, which retention bounds",
		"DeleteLocatorsOfRemovedUser":        "every credential, for the removed person's sessions' locators",
		"DeleteInvitationLinksOfRemovedUser": "every credential, for the removed person's invitations' links",
		"DeleteGrantsDerivedFromRemovedUser": "every credential, for those derived from the removed person's",
		"DeleteDevicesOfRemovedUser":         few + "devices",
		// The daily retention sweep over every credential, which it bounds (D304 section 6).
		"DeleteLocatorsOfEndedGrants":         "every credential, for the ended ones' locators; a daily sweep",
		"DeleteInvitationLinksOfEndedGrants":  "every credential, for the invitations' ended links; a daily sweep",
		"DeleteWaitingInvitationsWithNoLinks": few + "invitations, for those whose every link went; a daily sweep",
		"DeleteEndedGrants":                   "every credential, for the ended ones; a daily sweep that bounds them",
		// A union of reads each narrowed by an index, read once as it is made (D306 section 8).
		"FoldWatchingOfPurgedFiles":  "the spans and finishes of a batch of deleted files, each found by its file",
		"DemoteAdministrators":       few + "people and roles; the operator's reset-admin reads them",
		"CountLiveUsers":             few + "people; setup counts them",
		"GetLiveUserByName":          few + "people; a name is checked when one is made or renamed",
		"ListLiveUsers":              few + "people; the admin lists them",
		"ListInvitations":            few + "roles and invitations; the admin lists the invitations",
		"ListLiveInvitationLinks":    few + "invitations, each one's links by their index; the admin lists them",
		"ListAllSealedSecrets":       few + "secrets; doctor lists them",
		"ListSettings":               few + "settings, a fixed registry; the admin lists them",
		"ListSeriesByIdentification": "the needs-a-match list's series, which are few",
		"CountWaitingForAPerson": "it reads item_ambiguous and item_waiting, indexes of the few items it counts, " +
			"the few fetch_failure rows, and library_root, a handful, for whether a library lists each",
		"SearchSubstring": "a query too short for either full-text index reads every name once, by design " +
			"(D48): a household's names take milliseconds",
		"MatchSubstring": "a list searched by a query too short for either full-text index reads every name " +
			"once, as search does (D48)",
		"DeleteSortKeysOfOtherLocales": "runs once, when the sort locale changes",
		"cache.ListTrickplayPayloadHashes": "the removed files' sweep reads every payload hash kept, to forget " +
			"those no file names, once a day",
		"cache.ListTrickplaysEndedNewest": "the scrub pictures' sweep reads every run kept, for the newest " +
			"version each file's pictures ended at, which a raise that concerns some files alone compares " +
			"with the version each file wants (D649 section 1)",
		"cache.ListTrickplaysKept": "the removed files' sweep reads every run and sheet kept, once a day, " +
			"for the versions whose index file is not written yet (D649 section 5)",
		"cache.ListTrickplaysSuperseded": "the removed files' sweep reads every run and sheet kept, once a " +
			"day, for the versions a newer one done supersedes (D649 section 3)",
		"cache.HasAnyTrickplay": "a start asks whether any scrub picture is kept at all, which stops at the " +
			"first row of either table (D649 section 5)",
		"cache.ListArtServed":      "the artwork ceiling's sweep reads when every image was served, once a day",
		"cache.ListJobHolders":     few + "assigned jobs' holders",
		"cache.ListRescansGivenUp": few + "libraries, and only those whose rescan gave up",
		"cache.ListScans":          few + "scans at a time, one per root",
		"cache.ListRescans":        few + "rescans at a time, one per library or item an admin pressed (D357)",
		"cache.ListRematches": "the rescans' sweep queues every film and series they wait on, which a rescan's " +
			"jobs delete as they run (D357)",
		// Small tables the planner reads whole by the committed statistics (D303, DL15).
		"ListFilesOfWork": "the series' orderings, which are few, for the aired one; an admin's report of a " +
			"work's filing, which is rare (D306 section 3)",
		"ListUnnumberedEpisodeFiles": "the series' orderings, which are few (one or two a series), each searched " +
			"for its positions; Needs attention looks for episodes read wrongly (D306 section 6)",
		"ListFilmsWithoutSound": "every film's files are checked for a sound track, by index each; Needs " +
			"attention reads it once a look, and the list stops at its bound",
		"CountFilmsWithoutSound": "every film's files are checked for a sound track, by index each, as the list " +
			"is; Needs attention counts once a look, for its true total (D432 section 4)",
		"ListUnreadablePaths":   few + "nodes, which the errored files are joined to",
		"ListLibraryRootStates": few + "roots and nodes",
		"ListLiveRealmKeys":     few + "people, whose realm keys a discovery lists",
		"ListLivePersonKeys":    few + "people, whose away-from-home keys a sign-in from away is matched against",
		"ListLibraryIDsOfRole":  few + "libraries",
		"ListLibrarySeries":     "a library's series, which are few, read whole by the statistics",
		"ListLibraryUnnumberedEpisodePaths": "the series' orderings, which are few, each searched for its " +
			"unnumbered positions; a pass reads it once (D307 section 2)",
		"ListSeasonVideos": "the series' orderings, which are few, for the aired one's seasons: the repeats sweep " +
			"reads every season's videos, after a pass and hourly, and a job its one season's (D101)",
		"ListSeriesAwaitingMatch": "the first-match sweep reads the series, which are few",
		"ListWorksAwaitingMatch":  sweep + "the first-match sweep reads the titles never answered",
		// Whether a library covers a place (D363).
		"ListLibrariesOfItem":      folders + "the libraries a title's or a series' page goes up to (D367)",
		"ListPlacesOfFile":         folders + "the libraries covering each of a file's places",
		"IsItemReached":            folders + "whether a person reaches a title or a series",
		"GetPersonReached":         folders + "whether a person reaches someone credited",
		"IsArtworkReached":         folders + "whether a person reaches an image's title",
		"ListArtworkSourceSha256s": folders + "the images of the titles a person reaches",
		"SearchWords":              folders + "the hits a person reaches",
		"SearchTrigram":            folders + "the hits a person reaches",
		"MatchWords":               folders + "the ids a searched list holds that a person reaches",
		"MatchTrigram":             folders + "the ids a searched list holds that a person reaches",
		"FindTitlesWords":          folders + "a grouped search's titles",
		"FindTitlesTrigram":        folders + "a grouped search's titles",
		"FindPeopleWords":          folders + "the titles crediting a grouped search's people",
		"FindPeopleTrigram":        folders + "the titles crediting a grouped search's people",
		// The doctor's check of the NFOs beside a file's places reads every place once for the copies
		// (D363 section 9).
		"ListNFOsOfFilesAtSeveralPlaces": "the doctor reads every place once for those holding a copy",
		// No index leads from an extra to its film: the relation's few rows (a film's handful of extras)
		// are read once as an extra's page or playing opens (D367 section 2).
		"GetFilmOfExtra": "the extras' relations, few, read as an extra's page or " +
			"playing opens (D367)",
		"ListIdentifyFiles": folders + "the identification pass, once",
		// Every list's other direction, and films and series by release date (D366), as their twins.
		"ListSeriesByName":              folders + "a series' episodes a person reaches",
		"ListSeriesByNameDescending":    folders + "a series' episodes a person reaches",
		"ListSeriesByAdded":             folders + "a series' episodes a person reaches",
		"ListSeriesByAddedAscending":    folders + "a series' episodes a person reaches",
		"ListSeriesByReleased":          folders + "a series' episodes a person reaches",
		"ListSeriesByReleasedAscending": folders + "a series' episodes a person reaches",
		"ListSeriesUndated":             folders + "a series' episodes a person reaches",
		"CountSeriesListed":             folders + "a series' episodes a person reaches",
		"ListGenresWithCounts": few + "genres, a few dozen from TMDB and the NFOs, each counted once as " +
			"the genre chips open; " + folders + "the titles counted",
		"ListFilteredItemIDs": "a list's genre, person, decade or unwatched filter reads the films and series " +
			"once, as MatchSubstring reads every name for a short query (D48): a household's titles take " +
			"milliseconds",
		"ListWorkFiles": folders + "a title's files at the places its person reaches",
		"ListPlacesOfFilesForKind": folders + "the places of a pass's copied videos, and of the titles it " +
			"may adopt, once a pass (D664)",
		"FindTitlesSubstring": "a grouped search's query too short for either full-text index reads every " +
			"name once, as search does (D48); " + folders + "its titles",
		"FindPeopleSubstring": "a grouped search's query too short for either full-text index reads every " +
			"name once, as search does (D48); " + folders + "the titles crediting its people",
		"ListRefreshRequests":   "the refresh sweep reads every request a person made, a handful",
		"ListLiveLocators":      few + "signed-in devices, one locator each; a discovery lists them",
		"cache.CountJobsByKind": "the System page counts the queue, which pruning holds to what ended lately",
		"cache.ListJobs":        "the job view walks the newest jobs by id and stops at its LIMIT",
		// Whole-library sweeps the derivation split makes incremental.
		"ListItemsDueRecheck":                   sweep + "the recheck sweep reads every image",
		"ListItemsWithLiveUnchosenLocalArtwork": sweep + "each pass reads every image",
		"ListResponsesAskedBefore":              sweep + "the rolling refresh reads every provider response",
		"ListSeriesOwingOrderingParts": sweep + "the sweep of what should have been fetched reads every series, " +
			"hourly, for the few owed a part of their orderings (D335)",
		"CountItemsMissingSortKey":       sweep + "start counts the names with no key in the locale",
		"ListNamesWithSortAndSearchKeys": sweep + "the key refresh reads every name, each with its key by item",
		"ListOtherVideoFileNames": sweep + "the key refresh reads every other video's file name with its key, " +
			"as it reads every name (D349)",
		"ListFilesProbedBefore": sweep + "the files a probe raise concerns are listed once a start, every kept " +
			"probe's version read to choose which (D649 sections 1 and 6)",
		"ListFilesByUse": sweep + "owed work is put in order of use once a pass, every live file's latest play " +
			"and first find read by play_position_file and place_file (D649 section 4)",
		"ListPartwayPositions": "owed work is put in order of use once a pass, from every position past a " +
			"file's start, a row per person and file played (D649 section 4)",
	}
}

// The queries that read a small table whole read that one, never the large table they join: the
// refresh requests, not every item; the locators, not every grant ever issued (D303, DL2); the
// tables keeping a file's failures as facts, not every live place, which cost production's
// GET /api/v1/me 3.5 s (measured 2026-11-30).
func TestQueryPlans_ASmallTableDrivesItsJoin(t *testing.T) {
	t.Parallel()
	database := openMigrated(t)
	drivenBy := map[string][]string{
		"ListRefreshRequests": {"refresh_request"},
		"ListLiveLocators":    {"locator"},
		"ListFailedFileFacts": {"loudness", "subtitle_text", "video_timeline", "whole_file_hash"},
	}
	for _, query := range queriesIn(t, "queries") {
		tables, isChecked := drivenBy[query.name]
		if !isChecked {
			continue
		}
		for _, read := range wholeReads(t, database.readers, query) {
			isOfOne := slices.ContainsFunc(tables, func(table string) bool {
				return strings.HasPrefix(read, "SCAN "+table)
			})
			if !isOfOne {
				t.Errorf("%s reads %q whole; want only %s whole", query.name, read, strings.Join(tables, ", "))
			}
		}
	}
}

// indexSearch is a plan line that narrows by an index: the table, the index (the table's own name
// for a WITHOUT ROWID primary key, "" for a rowid), and the terms it binds.
var indexSearch = regexp.MustCompile(
	`^SEARCH (\w+)(?: AS \w+)? USING (?:COVERING )?(?:INDEX (\w+)|(PRIMARY KEY)|INTEGER PRIMARY KEY) \((.+)\)`)

// rowsPerSearch is how many rows SQLite's statistics say a search reads for each value it binds:
// the stat's figure for as many leading columns as the search binds with =.
func rowsPerSearch(stats map[string]string, table, index, terms string) (rows, total int) {
	stat, isKnown := stats[table+"/"+index]
	if !isKnown {
		return 0, 0
	}
	figures := strings.Fields(stat)
	bound := strings.Count(terms, "=?")
	if bound == 0 || bound >= len(figures) {
		return 0, 0
	}
	total, totalErr := strconv.Atoi(figures[0])
	rows, rowsErr := strconv.Atoi(figures[bound])
	if totalErr != nil || rowsErr != nil {
		return 0, 0
	}
	return rows, total
}

// weakSearchesAllowed are the queries whose search binds only columns with few values, each with
// why. A keyset page, which stops at its LIMIT, needs none.
func weakSearchesAllowed() map[string]string {
	const (
		library = "it reads a library's files or items, all of them, by design: "
		node    = "it reads a node's files, all of them, by design: "
		person  = "it reads a person's history, all of it, by design: "
		// snapshot is the identification pass's read of its library at its start.
		snapshot = "the identification pass's snapshot"
	)
	return map[string]string{
		"ListTraktBackfillPlays": person + "the plays from before they linked, which the offer at linking " +
			"sends (D622 section 9)",
		"ListOwnersOfFilesUnder": node + "a folder change's preview reads every place under the folder " +
			"(D671 section 6)",
		"DeleteWorkPlaysOfUser":    person + "a person's removal takes every play of theirs (D173 section 4.6)",
		"ForgetTraktEntriesOfUser": person + "unlinking forgets the entry of every play of theirs (D622 section 12)",
		"GetWorkPlayByTraktHistoryID": "the reference library links no one to Trakt, so every play's entry " +
			"is null there; the index is unique, and an entry's id names one live play of a person",
		"ListSystemVideos": library + "the system library's folder, which holds only the few videos the " +
			"server made for itself (D435)",
		"DeleteDevicesOfRemovedUser": person + "the check that no play names a device deleted, whose plays " +
			"removing the person deleted first (D305)",
		"ListLiveFilesUnder": library + "a scan's comparison and its removals, of the places under its " +
			"root",
		"ListLiveFilesForAttaching":       library + "a scan's attaching of sidecars",
		"ListFilesToCompare":              library + "a scan's comparison",
		"ListFilesAHeldBackScanDidNotSee": library + "what a withheld scan would remove",
		"ListIdentifyFiles":               library + "the identification pass",
		"ListWorksToAdopt": library + "the identification pass, once, the titles of its videos another " +
			"library files, each with its files, whose places say which library files them (D664 section 4)",
		"ListLibrarySeriesWithFetchedGroups": library + "a pass's last step, its series with an episode group " +
			"fetched, whose episodes it keeps placed (episode-orderings.md)",
		"ListLibrarySeriesFilesOrderings": library + "the identification pass, once, its series whose files " +
			"are numbered in an order not aired (D210 section 1)",
		"ListLibraryWorks": library + "the identification pass",
		// Every page of a list but one from a name counts the whole list, of each kind it names, so the
		// grid reserves its room before the other pages come (the owner, 2026-11-11).
		"CountFilmsListed":  library + "a list's count of its films, on every page but one from a name",
		"CountSeriesListed": library + "a list's count of its series, on every page but one from a name",
		"CountOtherListed":  library + "a list's count of its other videos, on every page but one from a name",
		// What the pass reads of its library at its start, once a pass, so that it runs no
		// statement per file (D303, DL7).
		"ListLibraryWorksForPass":        library + snapshot,
		"ListLibraryOverrides":           library + snapshot,
		"ListLibraryProviderIDs":         library + snapshot,
		"ListLibraryOriginalTexts":       library + snapshot,
		"ListLibraryAiredPositions":      library + snapshot,
		"ListLibrarySeriesForPass":       library + snapshot,
		"ListLibrarySeriesEpisodePlaces": library + snapshot,
		"ListLibraryProviderResponses":   library + snapshot,
		"ListLibraryOtherVideos":         library + snapshot,
		"ListLibraryLiveEpisodeSources":  library + snapshot,
		"ListLibraryExtraRelations":      library + snapshot,
		"ListLibraryCredits":             library + snapshot,
		"ListLibraryItemGenres":          library + snapshot,
		"ListWorksNoLibraryLists":        library + "a retire's titles no library lists any more",
		// A library's places, read by the range of their paths under each of its folders (D363).
		"ListOtherVideosOfLibrary": library + "its other videos",
		"ListVideoFilesOfLibrary":  library + "its video files, for its folders (D539 §7)",
		"ListLiveFileIDsOfLibrary": library + "its rescan forgets the attempts given up on of its files (D535 §8)",
		"ListLiveItemIDsOfLibrary": library + "its rescan forgets the attempts given up on of its items (D535 §8)",
		"ListFileWorks":            library + "the identification pass",
		"ListLibraryVersionWorks":  library + "the identification pass",
		"ListLibraryNFOBodies":     library + snapshot,
		"ListLibraryRecordedTimes": library + snapshot,
		"CountLibraryFilings":      library + "the count of its files by how each is filed",
		"ListUncoveredFilesUnder":  library + "a retired folder's places no other library covers",
		"ListLiveFilesByNode":      node + "the System page's files of a node",
		"ListLiveFileIDsOfNode": node + "its hello with another FFmpeg build forgets the failures FFmpeg " +
			"made of its files (D535 §9)",
		"DeletePlaySpansOfUser":     person + "their removal",
		"DeletePlayPositionsOfUser": person + "their removal",
		"DeleteWorksWatchedOfUser":  person + "their removal",
		"ListSeriesWithEpisodesAhead": person + "Home's Next Up, the series they finished an episode of " +
			"with one still unwatched (plans/b1.md §A)",
	}
}

// A search by an index narrows to a few rows for each value it binds: one that binds only a column
// with a handful of values (a locale, a kind, a state) reads most of the table, though the plan says
// SEARCH (D303, DL2; the access audit's A1, SEARCH sort_key USING PRIMARY KEY (locale=?)). Measured
// by the committed statistics.
func TestQueryPlans_EverySearchNarrowsToAFewRows(t *testing.T) {
	t.Parallel()
	database := openMigrated(t)
	stats := map[string]string{}
	for _, row := range queryRows(t, database, "SELECT tbl, coalesce(idx, ''), stat FROM sqlite_stat1", 3) {
		stats[row[0]+"/"+row[1]] = row[2]
	}
	allowed := weakSearchesAllowed()
	for _, query := range append(queriesIn(t, "queries"), searchQueries()...) {
		if regexp.MustCompile(`(?is)\bLIMIT\b`).MatchString(query.sql) || insertsValues.MatchString(query.sql) {
			continue // a page, or a first match, stops at its LIMIT; an insert's plan is foreign-key bookkeeping
		}
		reason, isAllowed := allowed[query.name]
		weak := weakSearches(t, database, stats, query)
		switch {
		case len(weak) > 0 && !isAllowed:
			t.Errorf("%s: %v for each value it binds; bind a column with many values first, or list it in "+
				"weakSearchesAllowed with why", query.name, weak)
		case len(weak) == 0 && isAllowed:
			t.Errorf("%s no longer searches weakly; take it off weakSearchesAllowed (%s)", query.name, reason)
		}
	}
}

// The measure sees the access audit's A1: a search of sort_key that binds only the locale, of
// which there is one, reads every key, though the plan says SEARCH.
func TestRowsPerSearch_SeesASearchThatBindsOnlyTheLocale(t *testing.T) {
	t.Parallel()
	stats := map[string]string{"sort_key/sort_key": "20000 20000 10000 1 1"}
	if rows, total := rowsPerSearch(stats, "sort_key", "sort_key", "locale=?"); rows != 20000 || total != 20000 {
		t.Errorf("a search by the locale reads %d of %d rows; want all 20000", rows, total)
	}
	whole := "locale=? AND listing=? AND collation_key=?"
	if rows, _ := rowsPerSearch(stats, "sort_key", "sort_key", whole); rows != 1 {
		t.Errorf("a search by the whole key reads %d rows; want 1", rows)
	}
}

// weakSearches are the lines of a query's plan that read many rows for each value they bind.
func weakSearches(t *testing.T, database *Database, stats map[string]string, query listQuery) []string {
	t.Helper()
	var weak []string
	for _, line := range planOf(t, database.readers, query) {
		match := indexSearch.FindStringSubmatch(line)
		if match == nil {
			continue
		}
		index := match[2]
		if match[3] != "" {
			index = match[1]
		}
		if rows, total := rowsPerSearch(stats, match[1], index, match[4]); rows > 64 && rows*4 > total {
			weak = append(weak, fmt.Sprintf("%q reads about %d of %d rows", line, rows, total))
		}
	}
	return weak
}
