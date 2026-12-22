// SPDX-License-Identifier: AGPL-3.0-or-later

package compat_test

import (
	"bytes"
	"encoding/json"
	"maps"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/discovery/compat"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// statement is an answerer a test asks: a core speaking version 1 of the API and 3 to 4 of Watch
// Together.
var statement = compat.Statement{
	Role: compat.RoleCore, Release: "v1.2.3",
	Speaks: compat.Speaks{"api": compat.RangeOf(1, 1), "together": compat.RangeOf(3, 4)},
}

// words says the verdict and the asker's role, so a test sees which it was given.
func words(verdict compat.Verdict, asker compat.Role) (said, recovery string) {
	return string(verdict) + " to " + string(asker), "https://example.org/" + string(verdict)
}

// served is what the handler answers to a request of method for target.
func served(t *testing.T, method, target string) *httptest.ResponseRecorder {
	t.Helper()
	recorder := httptest.NewRecorder()
	request := httptest.NewRequestWithContext(t.Context(), method, target, http.NoBody)
	compat.Handler(statement, words).ServeHTTP(recorder, request)
	return recorder
}

// asked is what the handler answers to a GET of query, the answer it reads as, and the version the
// answer names.
func asked(t *testing.T, query string) (*httptest.ResponseRecorder, compat.Answer, int) {
	t.Helper()
	recorder := served(t, http.MethodGet, compat.Path+"?"+query)
	answer, version, err := compat.ReadAnswer(recorder.Body.Bytes())
	if err != nil {
		t.Fatalf("GET ?%s answered %q, not an answer: %v", query, recorder.Body.String(), err)
	}
	return recorder, answer, version
}

func TestCompat_GoldenIsTheFrozenShape(t *testing.T) {
	t.Parallel()
	golden, err := os.ReadFile("testdata/golden/compat-v1.json")
	if err != nil {
		t.Fatal(err)
	}
	var answer compat.AnswerV1
	if err = strictjson.Unmarshal(golden, &answer); err != nil {
		t.Fatalf("the golden does not decode strictly into version 1's answer: %v", err)
	}
	encoded, err := json.Marshal(answer)
	if err != nil {
		t.Fatal(err)
	}
	var compacted bytes.Buffer
	if err := json.Compact(&compacted, golden); err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(encoded, compacted.Bytes()) {
		t.Errorf("version 1's answer encodes as\n%s\nnot the golden's\n%s", encoded, compacted.Bytes())
	}
	if answer.Compat != 1 || answer.Verdict != compat.VerdictAskerTooOld ||
		answer.Speaks["together"] != compat.RangeOf(3, 3) {
		t.Errorf("the golden decodes as %+v", answer)
	}
}

func TestVerdict_NamesTheSideTooOld(t *testing.T) {
	t.Parallel()
	answerer := compat.Speaks{"api": compat.RangeOf(2, 3), "together": compat.RangeOf(3, 3)}
	for _, test := range []struct {
		name  string
		asker compat.Speaks
		want  compat.Verdict
	}{
		{"within the answerer's range", compat.Speaks{"api": compat.RangeOf(1, 2)}, compat.VerdictOK},
		{"overlapping at the top", compat.Speaks{"api": compat.RangeOf(3, 5)}, compat.VerdictOK},
		{
			"the asker's newest below the answerer's oldest",
			compat.Speaks{"api": compat.RangeOf(1, 1)},
			compat.VerdictAskerTooOld,
		},
		{
			"the asker's oldest above the answerer's newest",
			compat.Speaks{"api": compat.RangeOf(4, 4)},
			compat.VerdictAnswererTooOld,
		},
		{
			"one boundary too old for each",
			compat.Speaks{"api": compat.RangeOf(1, 1), "together": compat.RangeOf(4, 4)},
			compat.VerdictAskerTooOld,
		},
		{"one boundary fine and one the answerer too old", compat.Speaks{
			"api": compat.RangeOf(2, 2), "together": compat.RangeOf(4, 5),
		}, compat.VerdictAnswererTooOld},
		{"a boundary the answerer does not name counts for nothing", compat.Speaks{
			"api": compat.RangeOf(2, 2), "loader": compat.RangeOf(9, 9),
		}, compat.VerdictOK},
		{"a grease boundary counts for nothing", compat.Speaks{
			"api": compat.RangeOf(2, 2), compat.GreasePrefix + "7": compat.RangeOf(0, 0),
		}, compat.VerdictOK},
		{"no boundary in common", compat.Speaks{"loader": compat.RangeOf(1, 1)}, compat.VerdictUnknown},
		{"nothing said", nil, compat.VerdictUnknown},
	} {
		if got := compat.VerdictOf(test.asker, answerer); got != test.want {
			t.Errorf("%s: %v answered by %v is %q, want %q", test.name, test.asker, answerer, got, test.want)
		}
	}
}

func TestQuestionOf_ReadsTheAskersName(t *testing.T) {
	t.Parallel()
	if question := compat.QuestionOf(url.Values{"name": {"orpheum-web"}}); question.Name != "orpheum-web" {
		t.Errorf("the asker's name was read %q, want orpheum-web (D675 §6)", question.Name)
	}
}

func TestQuestionOf_ReadsWhatTheAskerSaysAndNothingMalformed(t *testing.T) {
	t.Parallel()
	recorder, answer, _ := asked(t, "answerVersion=2&role=web-client&release=v0.9.0&speaks=api:1-1,together:2-3")
	if answer.Verdict != compat.VerdictOK || answer.VerdictMessage != "ok to web-client" ||
		answer.RecoveryURL != "https://example.org/ok" || answer.Release != "v1.2.3" ||
		answer.Role != compat.RoleCore || answer.Speaks["together"] != compat.RangeOf(3, 4) {
		t.Errorf("a well-formed question was answered %s", recorder.Body.String())
	}
	for _, speaks := range []string{
		"api:1-1,api:1-1", "api:2-1", "api:01-1", "api:+1-1", "API:1-1", "api:1", "api", "api:1-1,", "-api:1-1",
	} {
		if _, answer, _ := asked(t, "speaks="+speaks); answer.Verdict != compat.VerdictUnknown {
			t.Errorf("speaks=%s was judged %q, want unknown", speaks, answer.Verdict)
		}
	}
	if _, answer, _ := asked(t, "role=a-teapot&speaks=api:1-1"); answer.VerdictMessage != "ok to " {
		t.Errorf("an unknown role was given to the words as %q", answer.VerdictMessage)
	}
}

// The meaning of this test turned with version 2 (D785 §1, amending D586 §7): a question naming no
// version was answered in version 1, the only one there was, and is now answered in the newest, as a
// question naming one this package does not write always was.
func TestHandler_AQuestionNamingNoVersionOrAnUnknownOneIsAnsweredInTheNewest(t *testing.T) {
	t.Parallel()
	for _, query := range []string{
		"", "compat=999", "compat=0", "compat=-1", "compat=one", "answerVersion=999", "answerVersion=0",
		"answerVersion=", "answerVersion=one&compat=1",
	} {
		if _, answer, version := asked(t, query+"&speaks=api:1-1"); version != compat.Version ||
			answer.Verdict != compat.VerdictOK {
			t.Errorf("?%s was answered in version %d, %q; want version %d, ok", query, version, answer.Verdict,
				compat.Version)
		}
	}
}

func TestHandler_AnswersEachVersionAskedByEitherKey(t *testing.T) {
	t.Parallel()
	for query, want := range map[string]int{
		"compat=1": 1, "answerVersion=1": 1, "compat=2": 2, "answerVersion=2": 2, "answerVersion=2&compat=1": 2,
		"answerVersion=1&compat=2": 1,
	} {
		if _, _, version := asked(t, query+"&speaks=api:1-1"); version != want {
			t.Errorf("?%s was answered in version %d, want %d", query, version, want)
		}
	}
}

func TestHandler_AGarbledQuestionIsStillAnsweredUnknown(t *testing.T) {
	t.Parallel()
	for _, query := range []string{
		"", "speaks=%zz", "speaks=;;;&role=&release=%00", "compat=1&compat=2&speaks=api:1-1:2",
	} {
		recorder, answer, _ := asked(t, query)
		if recorder.Code != http.StatusOK || answer.Verdict != compat.VerdictUnknown ||
			answer.VerdictMessage != "unknown to " {
			t.Errorf("?%q was answered %d %s; want 200 and unknown", query, recorder.Code, recorder.Body.String())
		}
		for header, want := range map[string]string{
			"Content-Type": "application/json", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*",
		} {
			if got := recorder.Header().Get(header); got != want {
				t.Errorf("?%q was answered with %s %q, want %q", query, header, got, want)
			}
		}
	}
}

func TestHandler_AnswersAGETAlone(t *testing.T) {
	t.Parallel()
	for _, method := range []string{http.MethodHead, http.MethodPost, http.MethodPut, http.MethodDelete} {
		if recorder := served(t, method, compat.Path); recorder.Code != http.StatusNotFound {
			t.Errorf("a %s was answered %d, want 404 as every well-known file answers one", method, recorder.Code)
		}
	}
}

func TestAnswerOf_AnAnswererSpeakingNothingSaysAnEmptyMap(t *testing.T) {
	t.Parallel()
	answer := compat.AnswerOf(compat.Question{}, compat.Statement{Role: compat.RoleDiscovery}, words)
	for version := 1; version <= compat.Version; version++ {
		encoded, err := json.Marshal(compat.Written(answer, version))
		if err != nil {
			t.Fatal(err)
		}
		if !bytes.Contains(encoded, []byte(`"speaks":{}`)) {
			t.Errorf("an answerer speaking nothing answered %s in version %d, want speaks {}", encoded, version)
		}
	}
}

func TestHandler_GreasesEveryAnswerFromVersion2AndNoKeyOfAnyVersionIsTheGreaseKey(t *testing.T) {
	t.Parallel()
	for version := 1; version <= compat.Version; version++ {
		recorder := served(t, http.MethodGet, compat.Path+"?answerVersion="+strconv.Itoa(version)+"&speaks=api:1-1")
		var keys map[string]any
		if err := json.Unmarshal(recorder.Body.Bytes(), &keys); err != nil {
			t.Fatal(err)
		}
		if _, isGreased := keys[compat.GreaseKey]; isGreased != (version >= 2) {
			t.Errorf("version %d's answer %s carries the grease key: %v, want %v", version,
				recorder.Body.String(), isGreased, version >= 2)
		}
		named, err := json.Marshal(compat.Written(compat.Answer{Name: "orpheum-core"}, version))
		if err != nil {
			t.Fatal(err)
		}
		var fields map[string]any
		if err := json.Unmarshal(named, &fields); err != nil {
			t.Fatal(err)
		}
		for _, key := range slices.Sorted(maps.Keys(fields)) {
			if key != compat.GreaseKey && strings.EqualFold(key, compat.GreaseKey) {
				t.Errorf("version %d has the key %q, the grease key in another case", version, key)
			}
		}
	}
}

func TestQueryOf_AsksForTheNewestWithAGreaseBoundaryAnAnswererPassesOver(t *testing.T) {
	t.Parallel()
	query := compat.QueryOf(compat.Question{
		Role: compat.RoleCore, Name: "orpheum-core", Release: "v0.9.0",
		Speaks: compat.Speaks{"discovery-core": compat.RangeOf(1, 1)},
	}, 41)
	if got := query.Get("speaks"); got != "discovery-core:1-1,grease-41:0-0" {
		t.Errorf("the question speaks %q", got)
	}
	question := compat.QuestionOf(query)
	if question.AnswerVersion != compat.Version || question.Role != compat.RoleCore ||
		question.Name != "orpheum-core" || question.Release != "v0.9.0" ||
		question.Speaks["grease-41"] != compat.RangeOf(0, 0) || query.Has("compat") {
		t.Errorf("the question %v reads as %+v", query, question)
	}
	answer := compat.AnswerOf(question, compat.Statement{
		Role: compat.RoleDiscovery, Speaks: compat.Speaks{"discovery-core": compat.RangeOf(1, 2)},
	}, words)
	if answer.Verdict != compat.VerdictOK {
		t.Errorf("a question with its grease boundary was judged %q, want ok", answer.Verdict)
	}
}

func TestReadAnswer_RefusesWhatNamesNoVersionItReads(t *testing.T) {
	t.Parallel()
	for _, body := range []string{
		`{}`, `{"compat":0}`, `{"answerVersion":999}`, `{"answerVersion":"2"}`, `[1]`, `<!doctype html>`,
	} {
		if _, _, err := compat.ReadAnswer([]byte(body)); err == nil {
			t.Errorf("%s was read as an answer", body)
		}
	}
}

func TestBoundaries_AreTheTwinFixturesNames(t *testing.T) {
	t.Parallel()
	text, err := os.ReadFile("testdata/boundaries.json")
	if err != nil {
		t.Fatal(err)
	}
	var fixture struct {
		Boundaries   []string `json:"boundaries"`
		GreasePrefix string   `json:"greasePrefix"`
	}
	if err := strictjson.Unmarshal(text, &fixture); err != nil {
		t.Fatal(err)
	}
	names := []string{
		compat.BoundaryAPI, compat.BoundaryDiscoveryCore, compat.BoundaryLoader, compat.BoundaryProtocol,
		compat.BoundaryTogether,
	}
	if !slices.Equal(names, fixture.Boundaries) || fixture.GreasePrefix != compat.GreasePrefix {
		t.Errorf("the boundaries are %v and %q, the twin fixture's %v and %q", names, compat.GreasePrefix,
			fixture.Boundaries, fixture.GreasePrefix)
	}
}
