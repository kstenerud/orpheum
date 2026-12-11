// SPDX-License-Identifier: AGPL-3.0-or-later

package compat_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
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

// asked is what the handler answers to a GET of query, and the answer it reads as.
func asked(t *testing.T, query string) (*httptest.ResponseRecorder, compat.AnswerV1) {
	t.Helper()
	recorder := served(t, http.MethodGet, compat.Path+"?"+query)
	var answer compat.AnswerV1
	if err := strictjson.Unmarshal(recorder.Body.Bytes(), &answer); err != nil {
		t.Fatalf("GET ?%s answered %q, not an answer: %v", query, recorder.Body.String(), err)
	}
	return recorder, answer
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
	if answer.Compat != compat.Version || answer.Verdict != compat.VerdictAskerTooOld ||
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
	recorder, answer := asked(t, "compat=1&role=web-client&release=v0.9.0&speaks=api:1-1,together:2-3")
	if answer.Verdict != compat.VerdictOK || answer.Words != "ok to web-client" ||
		answer.Recover != "https://example.org/ok" || answer.Release != "v1.2.3" || answer.Role != compat.RoleCore ||
		answer.Speaks["together"] != compat.RangeOf(3, 4) {
		t.Errorf("a well-formed question was answered %s", recorder.Body.String())
	}
	for _, speaks := range []string{
		"api:1-1,api:1-1", "api:2-1", "api:01-1", "api:+1-1", "API:1-1", "api:1", "api", "api:1-1,", "-api:1-1",
	} {
		if _, answer := asked(t, "speaks="+speaks); answer.Verdict != compat.VerdictUnknown {
			t.Errorf("speaks=%s was judged %q, want unknown", speaks, answer.Verdict)
		}
	}
	if _, answer := asked(t, "role=a-teapot&speaks=api:1-1"); answer.Words != "ok to " {
		t.Errorf("an unknown role was given to the words as %q", answer.Words)
	}
}

func TestHandler_AQuestionNamingNoVersionOrAnUnknownOneIsAnsweredInVersion1(t *testing.T) {
	t.Parallel()
	for _, query := range []string{"", "compat=1", "compat=2", "compat=999", "compat=0", "compat=-1", "compat=one"} {
		if _, answer := asked(t, query+"&speaks=api:1-1"); answer.Compat != 1 || answer.Verdict != compat.VerdictOK {
			t.Errorf("?%s was answered in version %d, %q; want version 1, ok", query, answer.Compat, answer.Verdict)
		}
	}
}

func TestHandler_AGarbledQuestionIsStillAnsweredUnknown(t *testing.T) {
	t.Parallel()
	for _, query := range []string{
		"", "speaks=%zz", "speaks=;;;&role=&release=%00", "compat=1&compat=2&speaks=api:1-1:2",
	} {
		recorder, answer := asked(t, query)
		if recorder.Code != http.StatusOK || answer.Verdict != compat.VerdictUnknown || answer.Words != "unknown to " {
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
	encoded, err := json.Marshal(answer)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Contains(encoded, []byte(`"speaks":{}`)) {
		t.Errorf("an answerer speaking nothing answered %s, want speaks {}", encoded)
	}
}
