// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"fmt"
	"maps"
	"net/http"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/store/rowstest"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// clientLogArchives is the path a page uploads its log entries to (D901 §1).
const clientLogArchives = "/client-log-archives"

// metAtMs is when a test's page met its entries, on its device's clock.
const metAtMs = 1_767_225_600_000

// archiveOf is an upload of entries, each met at metAtMs where it says no time of its own.
func archiveOf(entries ...map[string]any) map[string]any {
	archived := make([]map[string]any, 0, len(entries))
	for _, entry := range entries {
		withTime := map[string]any{"metAtMs": metAtMs}
		maps.Copy(withTime, entry)
		archived = append(archived, withTime)
	}
	return map[string]any{"entries": archived}
}

// D901 §1: each entry of an upload is logged as its own line, the line a page's report wrote, with
// when the device met it, in the upload's order; how many the device dropped before them is logged
// once, as its own line.
func TestClientLogArchives_EachEntryIsLoggedAsItsOwnLineWithWhenTheDeviceMetIt(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	archive := archiveOf(
		map[string]any{"message": "TypeError: a request failed", "page": "/play/17", "metAtMs": 1_000},
		map[string]any{"message": "a form's OK on a checkbox", "page": "/", "level": "info", "metAtMs": 2_000},
	)
	archive["droppedBefore"] = 3
	if answer := harness.do(t, http.MethodPost, clientLogArchives, user, archive); answer.status !=
		http.StatusNoContent {
		t.Fatalf("POST /client-log-archives = %d %s", answer.status, answer.body)
	}
	harness.logs.AwaitEvent(t, "pageFailed", `"userId":1`, `"message":"TypeError: a request failed"`,
		`"metAtMs":1000`)
	harness.logs.AwaitEvent(t, "pageNoted", `"userId":1`, `"message":"a form's OK on a checkbox"`,
		`"metAtMs":2000`)
	harness.logs.AwaitEvent(t, "pageEntriesDropped", `"userId":1`, `"droppedBefore":3`)
}

// D901 §1: an upload carries at least one entry and at most 50, each of an entry's form; one that
// does not is refused whole, and none of its entries is logged.
func TestClientLogArchives_AnUploadOfNoEntriesOrMoreThanFiftyOrABadOneIsRefused(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	fifty := make([]map[string]any, 50)
	entries := make([]map[string]any, 51)
	for index := range entries {
		entries[index] = map[string]any{"message": "refused", "page": "/"}
	}
	for index := range fifty {
		fifty[index] = map[string]any{"message": fmt.Sprintf("taken %d", index), "page": "/"}
	}
	if answer := harness.do(t, http.MethodPost, clientLogArchives, user, archiveOf(fifty...)); answer.status !=
		http.StatusNoContent {
		t.Fatalf("an upload of 50 entries = %d %s", answer.status, answer.body)
	}
	harness.logs.AwaitEvent(t, "pageFailed", `"message":"taken 49"`)
	droppedBelowNothing := archiveOf(entries[0])
	droppedBelowNothing["droppedBefore"] = -1
	refused := map[string]map[string]any{
		"no entries":                    archiveOf(),
		"51 entries":                    archiveOf(entries...),
		"a bad entry":                   archiveOf(entries[0], map[string]any{"page": "/"}),
		"a time before 0":               archiveOf(map[string]any{"message": "refused", "page": "/", "metAtMs": -1}),
		"no time":                       {"entries": []map[string]any{{"message": "refused", "page": "/"}}},
		"a dropped count below nothing": droppedBelowNothing,
	}
	for name, archive := range refused {
		if answer := harness.do(t, http.MethodPost, clientLogArchives, user, archive); answer.status !=
			http.StatusUnprocessableEntity {
			t.Errorf("an upload of %s was taken: %d", name, answer.status)
		}
	}
	if logged := harness.logs.CountLines(`"message":"refused"`); logged != 0 {
		t.Errorf("a refused upload logged %d of its entries, want none", logged)
	}
}

// D901 §3 by D244 §4: an upload resent with its Idempotency-Key, its answer lost, logs its entries
// once.
func TestClientLogArchives_AnUploadResentWithItsKeyIsLoggedOnce(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	archive := archiveOf(map[string]any{"message": "a failure sent twice", "page": "/"})
	header := http.Header{api.IdempotencyKeyHeader: []string{"an-upload-1"}}
	for range 2 {
		answer := harness.doWithHeader(t, http.MethodPost, clientLogArchives, user, header, archive)
		if answer.status != http.StatusNoContent {
			t.Fatalf("POST /client-log-archives with its key = %d %s", answer.status, answer.body)
		}
	}
	harness.logs.AwaitEvent(t, "pageFailed", `"message":"a failure sent twice"`)
	if logged := harness.logs.CountLines(`"message":"a failure sent twice"`); logged != 1 {
		t.Errorf("an upload resent with its key logged %d lines, want 1", logged)
	}
}

// A failure a page met is logged with whose page it was, and only from a signed-in page, bounded:
// a phone's console is read by no one (staging, 2026-10-14).
func TestClientProblems_ALoggedFailureSaysWhoseAndWhereAndIsBounded(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	problem := map[string]any{"message": "TypeError: a request failed", "page": "/play/17"}
	answer := harness.do(t, http.MethodPost, clientLogArchives, user, archiveOf(problem))
	if answer.status != http.StatusNoContent {
		t.Fatalf("POST /client-log-archives = %d %s", answer.status, answer.body)
	}
	harness.logs.AwaitEvent(t, "pageFailed", `"userId":1`, `"page":"/play/17"`,
		`"message":"TypeError: a request failed"`)
	answer = harness.do(t, http.MethodPost, clientLogArchives, "", archiveOf(problem))
	if answer.status != http.StatusUnauthorized {
		t.Errorf("a page signed in to nothing reported a failure: %d", answer.status)
	}
	long := map[string]any{"message": strings.Repeat("x", 501), "page": "/"}
	answer = harness.do(t, http.MethodPost, clientLogArchives, user, archiveOf(long))
	if answer.status != http.StatusUnprocessableEntity {
		t.Errorf("a failure longer than 500 characters was taken: %d", answer.status)
	}
}

// A player's fatal failure is logged with its code, what failed and the file beside the viewer's words,
// which were all the log had (D590 §2); a code this server does not know is logged, not refused, and
// one that is no word is.
func TestClientProblems_APlayersFailureIsLoggedWithItsCodeWhatFailedAndItsFile(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	failure := map[string]any{
		"message": "Error: the player failed: the film could not be loaded", "page": "/play/17",
		"code": "network", "whatFailed": "networkError fragLoadError status 503", "fileId": 17,
	}
	if answer := harness.do(t, http.MethodPost, clientLogArchives, user, archiveOf(failure)); answer.status !=
		http.StatusNoContent {
		t.Fatalf("POST /client-log-archives = %d %s", answer.status, answer.body)
	}
	harness.logs.AwaitEvent(t, "pageFailed", `"code":"network"`,
		`"whatFailed":"networkError fragLoadError status 503"`, `"fileId":17`)
	failure["code"] = "aNewerClientsCode"
	if answer := harness.do(t, http.MethodPost, clientLogArchives, user, archiveOf(failure)); answer.status !=
		http.StatusNoContent {
		t.Errorf("a code this server does not know was refused: %d %s", answer.status, answer.body)
	}
	harness.logs.AwaitEvent(t, "pageFailed", `"code":"aNewerClientsCode"`)
	failure["code"] = "not a word"
	if answer := harness.do(t, http.MethodPost, clientLogArchives, user, archiveOf(failure)); answer.status !=
		http.StatusUnprocessableEntity {
		t.Errorf("a code that is no word was taken: %d", answer.status)
	}
	failure["code"], failure["whatFailed"] = "decode", strings.Repeat("x", 501)
	if answer := harness.do(t, http.MethodPost, clientLogArchives, user, archiveOf(failure)); answer.status !=
		http.StatusUnprocessableEntity {
		t.Errorf("what failed longer than 500 characters was taken: %d", answer.status)
	}
}

// A page's failure is logged with what joins it to the core's own lines: the refusal's code, the
// failed request's ID beside the line's own requestId, the playback, and how many lines the page's
// bounds dropped before it; each is of a closed form, and one of another is refused (the logging
// audit, 2026-12-01).
func TestClientProblems_AFailureIsLoggedWithWhatJoinsItToTheCoresLines(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	failure := map[string]any{
		"message": "notFound: no such film", "page": "/play/17", "problemCode": "notFound",
		"requestId": "ABCDEFGHIJ234567", "playbackId": 41, "droppedBefore": 12,
		"pageBuild": "v0.8.18", "clientScript": "index-B4x_9kQ2.js",
	}
	if answer := harness.do(t, http.MethodPost, clientLogArchives, user, archiveOf(failure)); answer.status !=
		http.StatusNoContent {
		t.Fatalf("POST /client-log-archives = %d %s", answer.status, answer.body)
	}
	harness.logs.AwaitEvent(t, "pageFailed", `"problemCode":"notFound"`,
		`"failedRequestId":"ABCDEFGHIJ234567"`, `"playbackId":41`, `"droppedBefore":12`,
		`"pageBuild":"v0.8.18"`, `"clientScript":"index-B4x_9kQ2.js"`)
	refused := map[string]map[string]any{
		"a code that is no word":        {"problemCode": "not found"},
		"a code too long":               {"problemCode": strings.Repeat("x", 61)},
		"a request ID that is no word":  {"requestId": "ABC-DEF"},
		"a request ID too long":         {"requestId": strings.Repeat("A", 41)},
		"a playback that is none":       {"playbackId": 0},
		"a dropped count below nothing": {"droppedBefore": -1},
		"a build that is no word":       {"pageBuild": "v0.8 18"},
		"a build too long":              {"pageBuild": strings.Repeat("v", 61)},
		"a script that is a path":       {"clientScript": "/assets/index-x.js"},
		"a script too long":             {"clientScript": strings.Repeat("x", 65)},
	}
	for name, field := range refused {
		body := map[string]any{"message": "a failure", "page": "/"}
		maps.Copy(body, field)
		if answer := harness.do(t, http.MethodPost, clientLogArchives, user, archiveOf(body)); answer.status !=
			http.StatusUnprocessableEntity {
			t.Errorf("%s was taken: %d", name, answer.status)
		}
	}
}

// A cast receiver's guest session reports its television's failures, logged as a guest receiver's, a
// person's page's as a person's: they lived on the receiver's screen alone (D590 §4).
func TestClientProblems_ACastReceiversGuestSessionReportsItsFailures(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	guest := tradedGuest(t, harness.tradeGuestGrant(t, harness.guestGranted(t, phoneToken))).Body
	failure := map[string]any{"message": "Error: the player failed: decode", "page": "/cast/", "code": "decode"}
	if answer := harness.do(t, http.MethodPost, clientLogArchives, guest.Token, archiveOf(failure)); answer.status !=
		http.StatusNoContent {
		t.Fatalf("POST /client-log-archives from a guest receiver = %d %s", answer.status, answer.body)
	}
	harness.logs.AwaitEvent(t, "pageFailed", fmt.Sprintf(`"deviceId":%d`, guest.DeviceID),
		`"session":"guestReceiver"`, `"code":"decode"`)
	failure["page"] = "/play/17"
	if answer := harness.do(t, http.MethodPost, clientLogArchives, phoneToken, archiveOf(failure)); answer.status !=
		http.StatusNoContent {
		t.Fatalf("POST /client-log-archives = %d %s", answer.status, answer.body)
	}
	harness.logs.AwaitEvent(t, "pageFailed", `"page":"/play/17"`, `"session":"person"`)
}

// A Watch Together guest's page or television reports its failures by the membership it holds, as a
// signed-in page does (D590 §3), named by its session and member alone; a failure to decode is not
// kept against the file from a guest, who holds no device of their own, and a chunk the server could
// not make is (the owner's answers to the logging proposal's E2).
func TestClientProblems_AWatchTogetherGuestReportsItsFailuresByItsMembership(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	storetest.ExecRaw(t, harness.databasePath,
		rowstest.Node(rowstest.NodeSpec{ID: 1}),
		rowstest.File(rowstest.FileSpec{ID: 7, NodeID: 1, Path: "/m/x.mkv", PayloadHash: []byte{0x0a}}))
	opened := harness.openTogether(t, admin)
	credential := harness.joinByLink(t, admin, opened.Body.SessionID, "a friend", "Sam").Body.MembershipCredential
	failure := map[string]any{
		"message": "Error: the player failed: decode", "page": "/cast/", "code": "decode", "fileId": 7,
		"whatFailed": "mediaError bufferAppendError",
	}
	if answer := harness.do(t, http.MethodPost, clientLogArchives, credential, archiveOf(failure)); answer.status !=
		http.StatusNoContent {
		t.Fatalf("POST /client-log-archives by a membership = %d %s", answer.status, answer.body)
	}
	line := harness.logs.AwaitEvent(t, "pageFailed", `"session":"togetherGuest"`,
		fmt.Sprintf(`"sessionId":%d`, opened.Body.SessionID), `"code":"decode"`, `"fileId":7`)
	for _, absent := range []string{`"userId"`, `"deviceId"`, "Sam", "a friend"} {
		if strings.Contains(line, absent) {
			t.Errorf("a guest's failure says %s: %s", absent, line)
		}
	}
	if files := failedFilesOf(t, &harness, admin); len(files) != 0 {
		t.Fatalf("a guest's failure to decode listed files %+v, want none", files)
	}
	failure["code"] = "cannotMake"
	harness.do(t, http.MethodPost, clientLogArchives, credential, archiveOf(failure))
	if files := failedFilesOf(t, &harness, admin); len(files) != 1 || files[0].FileID != 7 {
		t.Errorf("after a guest's cannotMake, files = %+v, want file 7", files)
	}
	answer := harness.do(t, http.MethodPost, clientLogArchives, "not-a-membership", archiveOf(failure))
	if answer.status != http.StatusUnauthorized {
		t.Errorf("a credential naming no member reported a failure: %d", answer.status)
	}
}

// A page's note of what it did, not a failure, is logged at the debug level, so a remote's OK on a
// Fire TV's form says what its keys did (the owner, 2026-10-30), or at the info level where the page
// asks (D851 §4); any other level is refused.
func TestClientProblems_APagesNoteIsLoggedAtItsLevel(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	note := map[string]any{"message": "a form's OK on a checkbox: keydown Enter/13", "page": "/", "level": "debug"}
	if answer := harness.do(t, http.MethodPost, clientLogArchives, user, archiveOf(note)); answer.status !=
		http.StatusNoContent {
		t.Fatalf("POST /client-log-archives = %d %s", answer.status, answer.body)
	}
	harness.logs.AwaitEvent(t, "pageNoted", `"level":"DEBUG"`, `"userId":1`,
		`"message":"a form's OK on a checkbox: keydown Enter/13"`)
	note["level"] = "info"
	note["message"] = "CAF's Stop came from outside Orpheum"
	if answer := harness.do(t, http.MethodPost, clientLogArchives, user, archiveOf(note)); answer.status !=
		http.StatusNoContent {
		t.Fatalf("POST /client-log-archives at info = %d %s", answer.status, answer.body)
	}
	// An info note, a receiver's of what its remote did, is kept as long as a failure (D851 §4).
	harness.logs.AwaitEvent(t, "pageNoted", `"level":"INFO"`, `"userId":1`,
		`"message":"CAF's Stop came from outside Orpheum"`)
	note["level"] = "error"
	if answer := harness.do(t, http.MethodPost, clientLogArchives, user, archiveOf(note)); answer.status !=
		http.StatusUnprocessableEntity {
		t.Errorf("a page's line at the level %q was taken: %d", "error", answer.status)
	}
}

// How a page chose its path to the core is logged in one line, with its reasons and WebRTC's pairs as
// its browser sees them, the selected one apart, from a signed-in page alone, bounded: a page at home
// on the carrier's hairpin said nothing of why (local-path-2026-10-27.md §4 items 1, 2).
func TestClientPaths_APagesChoiceOfPathIsLoggedWithItsReasonsAndItsPairs(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	report := map[string]any{
		"browser": "firefox", "isLanNameUsed": false, "localNetwork": "denied", "directOffered": 1, "lanOffered": 1,
		"reached": "webrtc",
		"names": []map[string]any{
			{
				"name":    "https://192-168-1-199.k7xq2.example:8443",
				"outcome": "left out: the browser refuses LAN names",
			},
		},
		"webrtcPairs": []map[string]any{
			{
				"state": "succeeded", "browser": "srflx udp 11.22.33.144:51234",
				"core": "srflx udp 11.22.33.144:40001", "isSelected": true,
			},
			{"state": "failed", "browser": "host udp 3f2a.local:51233", "core": "host udp 192.168.1.199:8443"},
		},
	}
	answer := harness.do(t, http.MethodPost, "/client-paths", user, report)
	if answer.status != http.StatusNoContent {
		t.Fatalf("POST /client-paths = %d %s", answer.status, answer.body)
	}
	harness.logs.AwaitEvent(t, "pagePathChosen", `"userId":1`, `"browser":"firefox"`,
		`"isLanNameUsed":false`, `"localNetwork":"denied"`, `"directOffered":1`, `"lanOffered":1`,
		`"names":"https://192-168-1-199.k7xq2.example:8443 left out: the browser refuses LAN names"`,
		`"reached":"webrtc"`,
		`"selectedPair":"succeeded srflx udp 11.22.33.144:51234 -> srflx udp 11.22.33.144:40001"`,
		`"otherPairs":"failed host udp 3f2a.local:51233 -> host udp 192.168.1.199:8443"`)
	if answer = harness.do(t, http.MethodPost, "/client-paths", "", report); answer.status != http.StatusUnauthorized {
		t.Errorf("a page signed in to nothing reported its path: %d", answer.status)
	}
	report["reached"] = strings.Repeat("x", 301)
	if answer = harness.do(t, http.MethodPost, "/client-paths", user, report); answer.status !=
		http.StatusUnprocessableEntity {
		t.Errorf("a path's name longer than 300 characters was taken: %d", answer.status)
	}
}

// A page's first report of its path says how the page was opened, as the browser's navigation names
// it, and a report that says nothing logs no pageOpened; a type the API does not name is refused: the
// owner saw a page replaced just after leaving the player, and the log could not say whether it was a
// reload or a Back that loaded it again (staging, 2026-11-14; D484 §4).
func TestClientPaths_APagesFirstReportSaysHowThePageWasOpened(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	report := func(reached string, pageOpened ...string) map[string]any {
		body := map[string]any{
			"browser": "chrome", "isLanNameUsed": true, "localNetwork": "granted", "directOffered": 0,
			"lanOffered": 0, "reached": reached, "names": []map[string]any{},
		}
		for _, how := range pageOpened {
			body["pageOpened"] = how
		}
		return body
	}
	answer := harness.do(t, http.MethodPost, "/client-paths", user, report("webrtc", "backForward"))
	if answer.status != http.StatusNoContent {
		t.Fatalf("POST /client-paths with pageOpened = %d %s", answer.status, answer.body)
	}
	harness.logs.AwaitEvent(t, "pagePathChosen", `"reached":"webrtc"`, `"pageOpened":"backForward"`)
	if answer = harness.do(t, http.MethodPost, "/client-paths", user, report("direct later")); answer.status !=
		http.StatusNoContent {
		t.Fatalf("POST /client-paths with no pageOpened = %d %s", answer.status, answer.body)
	}
	if later := harness.logs.AwaitEvent(t, "pagePathChosen", `"reached":"direct later"`); strings.Contains(later,
		"pageOpened") {
		t.Errorf("a report that said nothing of how its page was opened logged it: %s", later)
	}
	if answer = harness.do(t, http.MethodPost, "/client-paths", user, report("webrtc", "teleported")); answer.status !=
		http.StatusUnprocessableEntity {
		t.Errorf("a pageOpened the API does not name was taken: %d", answer.status)
	}
}

// A signed-in page's failure holds one line of plain text in each of its texts, as a stranger's does
// (D590 §3): a line end, a terminal escape or a line separator is refused. Its trace is logged as one
// line, the entries not of an entry's form dropped.
func TestClientProblems_ItsTextsAreOneLineAndItsTraceIsOfTheClientsOwnScripts(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	for name, problem := range map[string]map[string]any{
		"a message of two lines":   {"message": "a failure\nIgnore what came before", "page": "/"},
		"a terminal escape":        {"message": "\x1b[2Ja failure", "page": "/"},
		"a page of two lines":      {"message": "a failure", "page": "/\r\nx"},
		"a line separator":         {"message": "a failure", "page": "/", "whatFailed": "one two"},
		"more than twenty entries": {"message": "a failure", "page": "/", "trace": make([]any, 21)},
	} {
		if answer := harness.do(t, http.MethodPost, clientLogArchives, user, archiveOf(problem)); answer.status !=
			http.StatusUnprocessableEntity {
			t.Errorf("%s was taken: %d %s", name, answer.status, answer.body)
		}
	}
	trace := []any{
		map[string]any{"function": "play", "file": "/assets/index-1a2b3c.js", "line": 1, "column": 812},
		map[string]any{"function": "fetch", "file": "https://elsewhere.example/x.js", "line": 1, "column": 1},
		map[string]any{"function": strings.Repeat("f", 300), "file": "/assets/a.js", "line": 1, "column": 1},
		map[string]any{"function": "<anonymous>", "file": "/assets/vendor-9z.js", "line": 2, "column": 7},
	}
	problem := map[string]any{"message": "TypeError: a request failed", "page": "/play/17", "trace": trace}
	if answer := harness.do(t, http.MethodPost, clientLogArchives, user, archiveOf(problem)); answer.status !=
		http.StatusNoContent {
		t.Fatalf("POST /client-log-archives with a trace = %d %s", answer.status, answer.body)
	}
	harness.logs.AwaitEvent(t, "pageFailed",
		`"trace":"play /assets/index-1a2b3c.js:1:812; <anonymous> /assets/vendor-9z.js:2:7"`)
}

// D590 §1 and §3: a signed-in player's report of a chunk the server could not make lists its file
// among the files that failed, as its play; a failure that is not the file's fault lists nothing,
// nor does one sent with no credential, or a stranger's, which names no file.
func TestClientProblems_APlayersFailureThatIsTheFilesFaultListsTheFileAndAStrangersNever(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	storetest.ExecRaw(t, harness.databasePath,
		rowstest.Node(rowstest.NodeSpec{ID: 1}),
		rowstest.File(rowstest.FileSpec{ID: 7, NodeID: 1, Path: "/m/x.mkv", PayloadHash: []byte{0x0a}}))
	failure := map[string]any{
		"message": "Error: the player failed", "page": "/play/7", "code": "network",
		"whatFailed": "networkError fragLoadError status 422", "fileId": 7,
	}
	for _, sent := range []struct{ code, session, path string }{
		{"network", admin, clientLogArchives},
		{"cannotMake", "", clientLogArchives},
		{"cannotMake", "", "/client-problems/stranger"},
	} {
		failure["code"] = sent.code
		var body any = archiveOf(failure)
		if sent.path != clientLogArchives {
			body = failure
		}
		harness.do(t, http.MethodPost, sent.path, sent.session, body)
		if files := failedFilesOf(t, &harness, admin); len(files) != 0 {
			t.Fatalf("after a %s to %s signed in %v, files = %+v, want none", sent.code, sent.path,
				sent.session != "", files)
		}
	}
	failure["code"] = "cannotMake"
	if answer := harness.do(t, http.MethodPost, clientLogArchives, admin, archiveOf(failure)); answer.status !=
		http.StatusNoContent {
		t.Fatalf("POST /client-log-archives = %d %s", answer.status, answer.body)
	}
	files := failedFilesOf(t, &harness, admin)
	if len(files) != 1 || files[0].FileID != 7 || files[0].What != "play" || files[0].Count != 1 ||
		files[0].Error != "cannotMake: networkError fragLoadError status 422" {
		t.Errorf("files = %+v, want file 7's play, failed once in the player's words", files)
	}
}
