// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/home"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
)

// The addresses of the stage: one at home (192.168.1.0/24) and one away.
const (
	scanFromHome = "192.168.1.30:40000"
	scanFromAway = "203.0.113.9:40000"
)

// toldScans are the paths each request for scans the server took named, and how many of them a
// library folder holds: all of them, unless isUnheld.
type toldScans struct {
	mutex    sync.Mutex
	asked    [][]string
	isUnheld bool
}

func (told *toldScans) TakePaths(_ context.Context, paths []string) (int, error) {
	told.mutex.Lock()
	defer told.mutex.Unlock()
	told.asked = append(told.asked, paths)
	if told.isUnheld {
		return 0, nil
	}
	return len(paths), nil
}

// scanStage is a server taking requests for scans from the house's network, on a fake clock.
func scanStage(t *testing.T) (*Server, *toldScans, *clocktest.Fake) {
	t.Helper()
	server := NewServer(slog.New(slog.DiscardHandler))
	server.SetHome(home.Listed(netip.MustParsePrefix("192.168.1.0/24")))
	now := clocktest.NewFake(time.Date(2026, time.December, 5, 12, 0, 0, 0, time.UTC))
	told := &toldScans{}
	server.dependencies.Store(&Dependencies{Clock: now, PathScans: told, ScanCalls: auth.NewCallLimiter(now)})
	return server, told, now
}

// askScans sends body to path from remote, with the headers given, and is the answer.
func askScans(t *testing.T, server *Server, path, remote, body string, headers map[string]string,
) *httptest.ResponseRecorder {
	t.Helper()
	request := httptest.NewRequestWithContext(t.Context(), http.MethodPost, Prefix+path, strings.NewReader(body))
	request.RemoteAddr = remote
	request.Header.Set("Content-Type", "application/json")
	for name, value := range headers {
		if value == "" {
			request.Header.Del(name)
		} else {
			request.Header.Set(name, value)
		}
	}
	recorder := httptest.NewRecorder()
	server.Handler().ServeHTTP(recorder, request)
	return recorder
}

const scanPlainBody = `{"paths":["/media/a"]}`

// A request for scans is answered from home alone; from away, or carrying an Origin header as a
// browser's does, it is answered as a route that does not exist, and scans nothing (D619 §2, §3).
func TestScanPaths_AnsweredFromHomeAloneAndNeverToABrowser(t *testing.T) {
	t.Parallel()
	server, told, _ := scanStage(t)
	unknown := askScans(t, server, "/no-such-route", scanFromAway, scanPlainBody, nil)
	if unknown.Code != http.StatusNotFound {
		t.Fatalf("an unknown route answered %d; want 404", unknown.Code)
	}
	for name, each := range map[string]struct {
		remote  string
		headers map[string]string
	}{
		"from away":                {scanFromAway, nil},
		"with an Origin from home": {scanFromHome, map[string]string{"Origin": "http://192.168.1.40"}},
		"with a null Origin":       {scanFromHome, map[string]string{"Origin": "null"}},
	} {
		answer := askScans(t, server, scanPathsPath, each.remote, scanPlainBody, each.headers)
		if answer.Code != unknown.Code || answer.Body.String() != unknown.Body.String() ||
			answer.Header().Get("Content-Type") != unknown.Header().Get("Content-Type") {
			t.Errorf("a request %s answered %d %q; want an unknown route's %d %q", name, answer.Code,
				answer.Body.String(), unknown.Code, unknown.Body.String())
		}
	}
	if len(told.asked) != 0 {
		t.Errorf("the refused requests scanned %v; want nothing", told.asked)
	}
	answer := askScans(t, server, scanPathsPath, scanFromHome, scanPlainBody, nil)
	if answer.Code != http.StatusAccepted {
		t.Errorf("a request from home answered %d %s; want 202", answer.Code, answer.Body.String())
	}
	if !slices.EqualFunc(told.asked, [][]string{{"/media/a"}}, slices.Equal) {
		t.Errorf("the request from home scanned %v; want /media/a", told.asked)
	}
}

// A request for scans must say its body is JSON, and name at most 100 paths of at most 4096 bytes
// each; any other is refused as invalid and scans nothing (D619 §4).
func TestScanPaths_RefusesABodyNotJSONOrNamingTooMuch(t *testing.T) {
	t.Parallel()
	server, told, _ := scanStage(t)
	many := `{"paths":["/a` + strings.Repeat(`","/a`, scanPathsMost) + `"]}`
	for i := range scanPathsMost + 1 {
		many = strings.Replace(many, `"/a"`, `"/b`+strings.Repeat("x", i)+`"`, 1)
	}
	for name, each := range map[string]struct{ body, contentType string }{
		"of no type":          {scanPlainBody, ""},
		"of a form":           {scanPlainBody, "application/x-www-form-urlencoded"},
		"of plain text":       {scanPlainBody, "text/plain"},
		"not JSON":            {`paths=/media/a`, "application/json"},
		"of 101 paths":        {many, "application/json"},
		"of a path too long":  {`{"paths":["/` + strings.Repeat("a", scanPathBytesMost) + `"]}`, "application/json"},
		"of paths not a list": {`{"paths":"/media/a"}`, "application/json"},
	} {
		answer := askScans(t, server, scanPathsPath, scanFromHome, each.body, map[string]string{
			"Content-Type": each.contentType,
		})
		if answer.Code != http.StatusBadRequest {
			t.Errorf("a body %s answered %d; want 400", name, answer.Code)
		}
	}
	if len(told.asked) != 0 {
		t.Errorf("the refused bodies scanned %v; want nothing", told.asked)
	}
	answer := askScans(t, server, scanPathsPath, scanFromHome, scanPlainBody, map[string]string{
		"Content-Type": "application/json; charset=utf-8",
	})
	if answer.Code != http.StatusAccepted {
		t.Errorf("JSON with its charset answered %d; want 202", answer.Code)
	}
}

// A request for scans names its paths, or is a Sonarr or Radarr webhook's event as they send it,
// read leniently (their Notifications/Webhook/Webhook*.cs): an import's files and those it replaced,
// a renamed series' or film's folder, a deleted file, and the folder holding a deleted series or film.
// An event changing no file, such as their Test, scans nothing and is answered as the rest (D619 §4).
func TestScanPaths_TakesThePathsOfAPlainBodyAndOfSonarrsAndRadarrsEvents(t *testing.T) {
	t.Parallel()
	for name, each := range map[string]struct {
		body string
		want []string
	}{
		"plain, each once": {
			`{"paths":["/media/a","/media/b","/media/a",""]}`, []string{"/media/a", "/media/b"},
		},
		"plain, the last of a key twice": {`{"paths":["/media/a"],"paths":["/media/b"]}`, []string{"/media/b"}},
		"Sonarr's import": {
			`{"eventType":"Download","instanceName":"Sonarr","series":{"id":1,"path":"/media/shows/a"},` +
				`"episodes":[{"id":2}],"episodeFile":{"id":3,"relativePath":"b.mkv","path":"/media/shows/a/b.mkv"},` +
				`"isUpgrade":true,"deletedFiles":[{"path":"/media/shows/a/c.avi"}]}`,
			[]string{"/media/shows/a/b.mkv", "/media/shows/a/c.avi"},
		},
		"Sonarr's import of a season": {
			`{"eventType":"Download","series":{"path":"/media/shows/a"},"episodeFiles":[` +
				`{"path":"/media/shows/a/b.mkv"},{"path":"/media/shows/a/c.mkv"}]}`,
			[]string{"/media/shows/a/b.mkv", "/media/shows/a/c.mkv"},
		},
		"Radarr's import": {
			`{"eventType":"Download","movie":{"id":1,"folderPath":"/media/films/a"},` +
				`"movieFile":{"path":"/media/films/a/a.mkv"},"isUpgrade":false}`,
			[]string{"/media/films/a/a.mkv"},
		},
		"Sonarr's rename": {
			`{"eventType":"Rename","series":{"path":"/media/shows/a"},"renamedEpisodeFiles":[]}`,
			[]string{"/media/shows/a"},
		},
		"Radarr's rename": {
			`{"eventType":"Rename","movie":{"folderPath":"/media/films/a"}}`, []string{"/media/films/a"},
		},
		"Sonarr's file deleted": {
			`{"eventType":"EpisodeFileDelete","episodeFile":{"path":"/media/shows/a/b.mkv"},"deleteReason":"manual"}`,
			[]string{"/media/shows/a/b.mkv"},
		},
		"Radarr's file deleted": {
			`{"eventType":"MovieFileDelete","movieFile":{"path":"/media/films/a/a.mkv"}}`,
			[]string{"/media/films/a/a.mkv"},
		},
		"Sonarr's series deleted": {
			`{"eventType":"SeriesDelete","series":{"path":"/media/shows/a/"},"deletedFiles":true}`,
			[]string{"/media/shows"},
		},
		"Radarr's film deleted": {
			`{"eventType":"MovieDelete","movie":{"folderPath":"/media/films/a"},"deletedFiles":true}`,
			[]string{"/media/films"},
		},
		"a test":                        {`{"eventType":"Test","series":{"path":"/media/shows/a"}}`, nil},
		"a grab":                        {`{"eventType":"Grab","movie":{"folderPath":"/media/films/a"}}`, nil},
		"a deleted folder not absolute": {`{"eventType":"MovieDelete","movie":{"folderPath":"a"}}`, nil},
	} {
		server, told, _ := scanStage(t)
		answer := askScans(t, server, scanPathsPath, scanFromHome, each.body, nil)
		if answer.Code != http.StatusAccepted || len(told.asked) != 1 || !slices.Equal(told.asked[0], each.want) {
			t.Errorf("%s answered %d and scanned %q; want 202 and %q", name, answer.Code, told.asked, each.want)
		}
	}
}

// One address may ask 60 scans a minute and name 600 paths an hour; past either it is answered 429
// with when to retry, scans nothing, and Needs attention says so for an hour (D619 §5, §6).
func TestScanPaths_RefusesAnAddressPastItsLimitsAndSaysSo(t *testing.T) {
	t.Parallel()
	server, told, now := scanStage(t)
	for range 60 {
		if answer := askScans(t, server, scanPathsPath, scanFromHome, scanPlainBody, nil); answer.Code != 202 {
			t.Fatalf("a request within the limit answered %d", answer.Code)
		}
	}
	now.Advance(20 * time.Second)
	refused := askScans(t, server, scanPathsPath, scanFromHome, scanPlainBody, nil)
	if refused.Code != http.StatusTooManyRequests || refused.Header().Get("Retry-After") != "40" {
		t.Errorf("the 61st request in a minute answered %d, Retry-After %q; want 429, 40", refused.Code,
			refused.Header().Get("Retry-After"))
	}
	if len(told.asked) != 60 {
		t.Errorf("%d requests scanned; want the 60 within the limit", len(told.asked))
	}
	other := askScans(t, server, scanPathsPath, "192.168.1.31:40000", scanPlainBody, nil)
	if other.Code != http.StatusAccepted {
		t.Errorf("another address's request answered %d; want 202, its own limit", other.Code)
	}
	limited := server.scanAsks.attention(now.Now())
	want := AttentionItemBody{
		Kind: attentionScansLimited, IsProblem: true, Name: "192.168.1.30", ProblemBeganAtMs: now.Now().UnixMilli(),
	}
	if !slices.Equal(limited, attentionPage{want}) {
		t.Errorf("Needs attention says %+v; want %+v", limited, want)
	}
	now.Advance(time.Hour)
	if shown := server.scanAsks.attention(now.Now()); len(shown) != 0 {
		t.Errorf("an hour on, Needs attention says %+v; want nothing", shown)
	}
	paths := `{"paths":["/m/` + strings.Repeat(`","/m/`, 99) + `"]}`
	for i := range 100 {
		paths = strings.Replace(paths, `"/m/"`, `"/n/`+strings.Repeat("x", i)+`"`, 1)
	}
	for range 6 {
		if answer := askScans(t, server, scanPathsPath, scanFromHome, paths, nil); answer.Code != 202 {
			t.Fatalf("a request within the hour's paths answered %d", answer.Code)
		}
	}
	now.Advance(10 * time.Minute)
	if answer := askScans(t, server, scanPathsPath, scanFromHome, scanPlainBody, nil); answer.Code != 429 ||
		answer.Header().Get("Retry-After") != "3000" {
		t.Errorf("the 601st path in an hour answered %d, Retry-After %q; want 429, 3000", answer.Code,
			answer.Header().Get("Retry-After"))
	}
}

// An address whose last 3 requests naming paths matched no library folder is in Needs attention,
// though each was answered as one that matched, until one matches; a request naming no path, such
// as a webhook's Test, changes nothing (D619 §6).
func TestScanPaths_SaysWhenAnAddressAsksOnlyForFoldersInNoLibrary(t *testing.T) {
	t.Parallel()
	server, told, now := scanStage(t)
	matched := askScans(t, server, scanPathsPath, "192.168.1.31:40000", scanPlainBody, nil)
	told.isUnheld = true
	for index := range 3 {
		if shown := server.scanAsks.attention(now.Now()); len(shown) != 0 {
			t.Errorf("after %d unmatched requests Needs attention says %+v; want nothing", index, shown)
		}
		answer := askScans(t, server, scanPathsPath, scanFromHome, scanPlainBody, nil)
		if answer.Code != matched.Code || answer.Body.String() != matched.Body.String() {
			t.Errorf("an unmatched request answered %d %q; want a matched one's %d %q", answer.Code,
				answer.Body.String(), matched.Code, matched.Body.String())
		}
		askScans(t, server, scanPathsPath, scanFromHome, `{"eventType":"Test"}`, nil)
	}
	want := attentionPage{
		{Kind: attentionScansUnmatched, IsProblem: true, Name: "192.168.1.30"},
	}
	if shown := server.scanAsks.attention(now.Now()); !slices.Equal(shown, want) {
		t.Errorf("Needs attention says %+v; want %+v", shown, want)
	}
	told.isUnheld = false
	askScans(t, server, scanPathsPath, scanFromHome, scanPlainBody, nil)
	if shown := server.scanAsks.attention(now.Now()); len(shown) != 0 {
		t.Errorf("after a matched request Needs attention says %+v; want nothing", shown)
	}
}
