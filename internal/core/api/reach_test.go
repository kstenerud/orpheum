// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/hex"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/textindex"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// artSha256 is the source hash of the film's poster in shelveReachableFilm.
const artSha256 = "abababababababababababababababababababababababababababababababab"

// shelveReachableFilm is shelveFilms with film 2 a listed, named, searchable title with a poster
// and a position the partner reached in it, in library 1.
func (harness testHarness) shelveReachableFilm(t *testing.T, partnerID int64) {
	t.Helper()
	harness.shelveFilms(t)
	harness.identifyFilm(t)
	sorter, err := textindex.NewSorter("en")
	if err != nil {
		t.Fatal(err)
	}
	storetest.ExecRaw(t, harness.databasePath,
		"INSERT INTO item_text (item_id, language, is_original, name, search_alternates) "+
			"VALUES (30, 'und', 1, 'Film', 'film')",
		"INSERT INTO sort_key (item_id, locale, listing, collation_key) VALUES (30, 'en', 'movie', X'"+
			hex.EncodeToString(sorter.Key("Film"))+"')",
		"INSERT INTO artwork (item_id, kind, source, source_ref, source_sha256, is_chosen) "+
			"VALUES (30, 'poster', 'tmdb', '/p.jpg', X'"+artSha256+"', 1)",
		fmt.Sprintf("INSERT INTO play_position (user_id, file_id, position_ms, report_seq, updated_at_ms, "+
			"position_read_at_ms) VALUES (%d, 2, 60000, 1, 1, 1)", partnerID))
	if err = harness.directories.WriteArt(artSha256, "portrait-s.webp", []byte("RIFF....WEBP")); err != nil {
		t.Fatal(err)
	}
}

// A library taken back from a role is gone for its members at their next request, as if it did not
// exist: from every list, search and detail, from Continue Watching, and from a playback started
// before, whose bytes and reports stop (D243 §4, scenario S40).
func TestReach_ALibraryTakenBackIsGoneAtTheNextRequestEverywhere(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	partnerID, err := harness.authService.CreateUser(t.Context(),
		auth.NewUser{Name: "partner", Password: "partner-password", Role: auth.RoleUser})
	if err != nil {
		t.Fatal(err)
	}
	harness.shelveReachableFilm(t, partnerID)
	harness.keepFilmOnesTimeline(t)
	partner := harness.signIn(t, "partner", "partner-password")
	playing := harness.play(t, partner, chrome(1))
	reportPath := "/playback/" + playing.MediaToken + "/report"

	type check struct {
		what  string
		ask   func() response
		shows func(response) bool // whether the answer shows the film, or serves it
	}
	contains := func(text string) func(response) bool {
		return func(answer response) bool {
			return answer.status == http.StatusOK && strings.Contains(answer.body, text)
		}
	}
	served := func(answer response) bool { return answer.status < 400 }
	send := func(method, path string, body any) func() response {
		return func() response { return harness.do(t, method, path, partner, body) }
	}
	get := func(path string) func() response { return send(http.MethodGet, path, nil) }
	offset := map[string]any{"subtitleOffsetMs": 100}
	checks := []check{
		{"the films list", get("/items?kind=film&sort=name&limit=10"), contains(`"name":"Film"`)},
		{"the newest films", get("/items?kind=film&sort=added&limit=10"), contains(`"name":"Film"`)},
		{"the film's page", get("/items/30"), contains(`"name":"Film"`)},
		{"search", get("/search?query=film&limit=10"), contains(`"name":"Film"`)},
		{"Continue Watching", get("/home"), contains(`"name":"Film"`)},
		{"the identified list", get("/items?identification=identified&limit=500"), contains(`"id":30`)},
		{"the libraries", get("/libraries"), contains(`"name":"Films"`)},
		{"whether a file can be read", get("/files/1/availability"), served},
		{"how long a file's work will take", get("/files/1/waits"), served},
		{"a file's segments", get("/files/1/segments"), served},
		{"subtitle candidates", get("/files/2/subtitle-candidates?language=de"), served},
		{"a new playback", send(http.MethodPost, "/playback", chrome(1)), served},
		{"the playing film's bytes", func() response {
			bytes := harness.getBytePath(t, playing.URL, partner, true, "")
			return response{status: bytes.status, body: bytes.body}
		}, served},
		{"the playing film's chunks", func() response {
			master := harness.getBytePath(t, api.Prefix+"/bytes/media/chunks/"+playing.MediaToken+"/master.m3u8",
				partner,
				true, "")
			return response{status: master.status, body: master.body}
		}, contains("picture/stream.m3u8")},
		{"a play report", send(http.MethodPost, reportPath, reportBody(1, 1000, 0)), served},
		{"a file's preferences", send(http.MethodPut, "/files/1/preferences", offset), served},
		{"hiding the film", send(http.MethodPut, "/items/30/hidden", nil), served},
		{"marking the film watched", send(http.MethodPut, "/items/30/watched", nil), served},
		{"marking the film unwatched", send(http.MethodDelete, "/items/30/watched", nil), served},
		{"its poster", func() response {
			art := harness.getBytePath(t, "/api/v1/bytes/art/"+artSha256+"/portrait-s.webp", partner, true, "")
			return response{status: art.status, body: art.body}
		}, contains("RIFF....WEBP")},
	}
	for _, each := range checks {
		if answer := each.ask(); !each.shows(answer) {
			t.Errorf("before: %s = %d %s; want the film", each.what, answer.status, answer.body)
		}
	}

	harness.giveRoleLibraries(t, admin, "user") // the user role reaches no library now
	for _, each := range checks {
		answer := each.ask()
		if each.shows(answer) {
			t.Errorf("after the library was taken back: %s = %d %s; want it gone", each.what, answer.status,
				answer.body)
		}
		if answer.status >= 400 && answer.status != http.StatusNotFound {
			t.Errorf("after the library was taken back: %s = %d %s; want 404, as for what does not exist",
				each.what, answer.status, answer.body)
		}
	}
}

// A metadata editor whose role does not reach a title's library cannot choose its match, change its
// fields or refresh it: it is answered as a title that does not exist (D243 §4).
func TestReach_AnEditorReachesOnlyTheLibrariesTheirRoleLists(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.identifyFilm(t)
	made := harness.do(t, http.MethodPost, "/roles", admin, map[string]any{
		"name": "editors", "capabilities": []string{"editMetadata"}, "libraries": []any{},
	})
	if made.status != http.StatusCreated {
		t.Fatalf("POST /roles = %d %s", made.status, made.body)
	}
	if _, err := harness.authService.CreateUser(t.Context(),
		auth.NewUser{Name: "editor", Password: "editor-password", Role: "editors"}); err != nil {
		t.Fatal(err)
	}
	editor := harness.signIn(t, "editor", "editor-password")
	for _, request := range []struct {
		method, path string
		body         any
	}{
		{http.MethodGet, "/items/30/candidates", nil},
		{http.MethodPost, "/items/30/match", map[string]any{"provider": "tmdb", "providerId": "1"}},
		{http.MethodPost, "/items/30/match-by-link", map[string]any{"link": "tt0234567"}},
		{http.MethodPost, "/items/30/confirm-match", nil},
		{http.MethodGet, "/items/30/candidates?name=Stonework", nil},
		{http.MethodPut, "/interest/page", map[string]int64{"item": 30}},
		{http.MethodPut, "/items/30/overrides/name", map[string]any{"value": "Other"}},
		{http.MethodDelete, "/items/30/overrides/name", nil},
		{http.MethodPost, "/items/30/refresh", nil},
	} {
		wantError(t, harness.do(t, request.method, request.path, editor, request.body), http.StatusNotFound,
			api.CodeNotFound)
	}
	// The tiles of a list it does not reach raise nothing (D362 §4).
	tiles := harness.do(t, http.MethodPut, "/interest/tiles", editor, map[string][]int64{"items": {30}})
	if looks := harness.looks.Looks(time.Minute); tiles.status != http.StatusNoContent || len(looks) != 1 ||
		len(looks[0].Tiles) != 0 {
		t.Errorf("PUT /interest/tiles of a title not reached = %d, looks %+v; want its tiles shown as none",
			tiles.status, looks)
	}
}

// Every operation is one of three kinds, so a new one cannot serve a library's content unchecked:
// those that check the caller's reach (TestReach_ALibraryTakenBackIsGoneAtTheNextRequestEverywhere
// and TestReach_AnEditorReachesOnlyTheLibrariesTheirRoleLists show each), those only an admin may
// call, who reaches every library (their handlers ask requireAdmin, and those with no body are
// refused to a user here), and those that hold no library content.
func TestReach_EveryOperationChecksReachIsAnAdminsOrHoldsNoLibraryContent(t *testing.T) {
	t.Parallel()
	reachChecked := []string{
		"listItems", "getItem", "getGroup", "search", "getHome",
		"listLibraries",
		"getFileAvailability", "getFileWaits", "getSubtitleCandidates", "fetchFileSubtitle", "startPlayback",
		"getDirect",
		"headDirect", "getChunksMasterPlaylist", "getChunkFile", "headChunkFile",
		// An AirPlay grant serves a playback's chunks as the token does, its holder's reach read
		// again at each request (airPlayPlayback), and its film alone.
		"getAirPlayMasterPlaylist", "getAirPlayFile",
		"getSubtitle", "reportPlayback",
		"setFilePreferences", "markHidden", "getArt", "getItemCandidates", "matchItem", "setOverride",
		"clearOverride", "refreshItem", "matchItemByLink", "confirmItemMatch", "sayPageInterest",
		"sayTilesInterest",
		// TestOrderings_APersonChoosesAmongTheOrderingsASeriesHas.
		"listNotInOrder", "setItemPreferences",
		// What plays after a file, which reaches the file (getUpNext's ReachFile).
		"getUpNext",
		// A file's segments, which reaches the file as getUpNext does
		// (TestReach_ALibraryTakenBackIsGoneAtTheNextRequestEverywhere).
		"getFileSegments",
		// A file's scrub-bar pictures and their sheets, after ReachFile
		// (TestTrickplay_AFilesPicturesAreItsSheetsKeptServedByContentToThoseReachingIt).
		"getFileTrickplay", "getFileTrickplaySheet",
		// An other library's folders (TestBrowse_OneLibrarysListAndALibraryNotReached).
		"getLibraryFolder",
		// A library's folders' paths, reached as its folders are
		// (TestLibraryFolderNames_ReachAndRefuseAsTheLibrarysFoldersDo).
		"getLibraryFolderNames",
		// A viewer's playback is reach-checked against the host's libraries
		// (TestTogether_AViewerPlaysOnlyTheFilmOnInTheHostsLibraries).
		"playTogether",
		// What plays after a viewer's session's film is read with its host's reach
		// (TestTogether_AGuestWithTheRightSeesUpNextAndPutsItOn).
		"getTogetherUpNext",
		// A cast's film is reach-checked as its sender casts it
		// (TestCast_ADeviceCastsOnlyToAnotherOfItsPersonsConnectedNow).
		"startCast",
		// What a cast moves on or back to is reach-checked as a playback is
		// (TestCast_MovesOnToTheNextEpisodeAndItsReceiverIsHandedIt,
		// TestCast_MovesBackToThePreviousEpisodeAndItsReceiverIsHandedIt).
		"moveCastOn", "moveCastBack",
		// A mark by hand (TestReach_ALibraryTakenBackIsGoneAtTheNextRequestEverywhere,
		// TestWatched_ASeriesNotReachedIsNoSuchSeriesToMark).
		"markWatched", "unmarkWatched", "markGroupWatched",
		"unmarkGroupWatched",
		// A film played in a cast is reach-checked as startCast's is (castFilmOf;
		// TestCast_IsASessionInWhichEachFilmPlayedGoesToTheReceiver).
		"playInCast",
		// A credited person, the genres and a search are of the titles the caller reaches
		// (TestPerson_ListsTheReachedTitlesCreditingThem, TestGenres_CountTheReachedTitles,
		// TestSearchGrouped_FindsTitlesPeopleAndGenresFromTheFirstLetter).
		"getPerson", "listGenres", "search",
	}
	noLibraryContent := []string{
		// The caller's own rows, which say nothing of what a library holds.
		"unmarkHidden", "restoreWatched",
		"getMe", "freshLocator", "getOwnLink", "listMyDevices", "changeMyDevice", "removeMyDevice",
		"getMyDeviceDataSaver", "signOutElsewhere", "enterPairingCode", "answerPairingCheck", "castToPairing",
		"changePassword",
		"setMyPreferences", "getMyPreferences", "withdrawPageInterest", "withdrawTilesInterest",
		"getClientSettings", "getTraktLink", "startTraktLink", "cancelTraktLink", "unlinkTrakt",
		// The core's id and key and a link's proof of them, public to the link's holder (D776 §10).
		"proveKeyByLink",
		"answerTraktHistoryOffer",
		// A WebRTC connection, which grants nothing: each request over it checks its own reach (D273 §8).
		"answerRTCOffer",
		// Signing in and setting up, before there is a caller.
		"getHealth", "setup", "getSetup", "signIn", "signOut", "register", "getLinkKind",
		"requestPairing", "getPairingState", "takePairedSession", "handOffSession", "redeemSession",
		"getClientManifest", "getRekeys",
		// A restore onto a new server, by the setup code: places, folders and the check, no library (D888).
		"listSetupRestorePlaces", "listSetupRestoreFolder",
		"checkSetupRestore", "endSetupRestoreCheck", "askSetupRestore",
		// A Watch Together session's own management: a link is the grant (D117, D246 §3), and the host
		// puts on only what they reach (D122, TestHub_TheHostChangesWhatPlaysOnlyToAFilmTheyMayPlay).
		"openTogether", "getTogether", "addTogetherLink", "removeTogetherLink",
		"joinTogether", "checkTogetherLink", "leaveTogether", "takeTogetherBack",
		"listMyTogether", "hostTogetherHere", "takeTogetherPartHere",
		// A person's own devices on their network, and what each plays, its own session's film, which they
		// put on (D872 §1, D875 §7 item 1).
		"listLocalDevices",
		// A person's own casts between their devices: the receiver plays by its own playback, which
		// checks its reach (D337 §1).
		"listMyCasts", "endCast", "acceptCast",
		// A grant for a Google Cast device, and its trade: the guest receiver it signs in plays only its
		// cast's films (guestPlays; TestGuestReceiver_ReachesItsCastAlone), by playback that checks the
		// sender's person's reach (D465 §2).
		"issueGuestGrant", "tradeGuestGrant",
		// A Watch Together guest's grant: the device it gives their part plays only what their session
		// plays, by POST /together/playback, which checks the host's reach (D518 §1, D246 §3).
		"issueTogetherGuestGrant",
		// A Watch Together guest's AirPlay grant: for a playback their membership holds, the session's
		// film in the host's libraries, by POST /together/playback (D519 §1, D246 §3).
		"makeTogetherAirPlayGrant", "revokeTogetherAirPlayGrants",
		"getTogetherICE",
		"ejectFromTogether", "endTogether", "giveTogetherRights",
		// A reachability check's own request: it says only whether this server made the nonce.
		"echoReachability",
		// A page's failure, or how it chose its path to the core, which are only logged and answer nothing.
		"uploadClientLogArchive", "reportStrangerProblem", "reportClientPath",
		// An outside tool's request for scans, which answers 202 whatever its paths matched (D619 §4;
		// TestScanPaths_SaysWhenAnAddressAsksOnlyForFoldersInNoLibrary).
		"scanPaths",
		// A problem report, which answers only its id: the file it names is read for the admin's
		// report, never for its caller (D524 §2).
		"makeProblemReport",
		// An AirPlay grant is made for a playback the caller holds, found by ChunksOf, which
		// checks the reach; Stop answers how many grants it revoked.
		"makeAirPlayGrant", "revokeAirPlayGrants",
		// A player's word that it left its own playback, by a token only its holder may use (D258 §2):
		// it answers nothing (TestLeave_APlayerThatLeavesLetsGoOfTheWorkItsPlaybackAskedFor).
		"leavePlayback",
		// A player's word on which quality of its own playback it wants, by the same token (D309): it
		// answers nothing (TestInterest_ARunOfAQualityThePlayerLeftStops).
		"setPlaybackWants",
		// One of the server's own videos, in the hidden system library no one's reach names: any
		// signed-in person may play it, and the system library alone is exempt
		// (TestReachFile_ASystemVideoIsReachedByAnyoneAndNothingElseIs; D435 §6).
		"getSystemVideo",
		// A start's first read carries Home and an item as getHome and getItem answer them, through
		// the same homeBody and itemDetailBody, which check the reach (D723 §1).
		"start",
	}
	isAdminOnly := adminOnlyHandlers(t)
	harness := newHarness(t)
	harness.createAdminAndSignIn(t)
	if _, err := harness.authService.CreateUser(t.Context(),
		auth.NewUser{Name: "partner", Password: "partner-password", Role: auth.RoleUser}); err != nil {
		t.Fatal(err)
	}
	partner := harness.signIn(t, "partner", "partner-password")
	for _, operation := range api.OperationsIn(harness.server.OpenAPI()) {
		switch {
		case slices.Contains(reachChecked, operation.ID()), slices.Contains(noLibraryContent, operation.ID()):
		case !isAdminOnly(operation.ID()):
			t.Errorf("%s (%s %s) neither checks the caller's reach nor is an admin's; check it, or list it as "+
				"holding no library content", operation.ID(), operation.Method(), operation.Path())
		case operation.Method() == http.MethodGet || operation.Method() == http.MethodDelete:
			concrete := strings.NewReplacer("{id}", "1", "{deviceId}", "1", "{key}", "x", "{name}", "x").
				Replace(operation.Path())
			// A request huma refuses for a missing parameter never reaches the handler, whose
			// requireAdmin the source check holds.
			answer := harness.do(t, operation.Method(), concrete, partner, nil)
			if answer.status != http.StatusForbidden && answer.status != http.StatusUnprocessableEntity {
				t.Errorf("%s (%s %s) = %d for a user; want it refused, an admin's", operation.ID(),
					operation.Method(), concrete, answer.status)
			}
		}
	}
}

// adminOnlyHandlers says whether a handler, named for its operation, asks requireAdmin in this
// package's source.
func adminOnlyHandlers(t *testing.T) func(handler string) bool {
	t.Helper()
	sources, err := filepath.Glob("*.go")
	if err != nil {
		t.Fatal(err)
	}
	var code strings.Builder
	for _, name := range sources {
		if !strings.HasSuffix(name, "_test.go") {
			if _, err := code.Write(readSource(t, name)); err != nil {
				t.Fatal(err)
			}
		}
	}
	text := code.String()
	return func(handler string) bool {
		start := strings.Index(text, "\nfunc (server *Server) "+handler+"(")
		if start < 0 {
			return false
		}
		body := text[start+1:]
		if end := strings.Index(body, "\n}\n"); end >= 0 {
			body = body[:end]
		}
		return strings.Contains(body, "server.requireAdmin(")
	}
}

// readSource is one of this package's source files.
func readSource(t *testing.T, name string) []byte {
	t.Helper()
	text, err := os.ReadFile(name)
	if err != nil {
		t.Fatal(err)
	}
	return text
}
