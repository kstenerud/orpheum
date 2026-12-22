// SPDX-License-Identifier: AGPL-3.0-or-later

package compat_test

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"github.com/kstenerud/orpheum/discovery/compat"
)

// releasedAnswer is what a released build answered: its bytes as that tag's code wrote them, to the
// question its own askers sent. The folder testdata/releases/<tag>/ holds them, made by running the tag's
// own handlers (`git show <tag>:…`), never by hand.
type releasedAnswer struct {
	file  string
	query string
}

// releasedAnswers are v0.8.44's (D785 §5): its core's answer to its own web client, and its
// self-hosted discovery's to its own core, each asked in version 1, the only one it knew.
var releasedAnswers = []releasedAnswer{
	{"releases/v0.8.44/core-answer.json", "compat=1&role=web-client&release=v0.8.44&speaks=api:1-1,protocol:8-8"},
	{
		"releases/v0.8.44/discovery-answer.json",
		"compat=1&role=core&name=orpheum-core&release=v0.8.44" +
			"&speaks=api:1-1,discovery-core:1-1,loader:1-1,protocol:8-8,together:8-8",
	},
}

// TestReleases_AReleasedAnswerIsReadAndItsQuestionIsAnsweredInItsBytes: what v0.8.44 answered,
// this build reads, and this build, stating what v0.8.44 stated, answers v0.8.44's question in
// exactly v0.8.44's bytes, so an asker of that release reads this build's answer as it read its own
// (D785 §1, §5).
func TestReleases_AReleasedAnswerIsReadAndItsQuestionIsAnsweredInItsBytes(t *testing.T) {
	t.Parallel()
	for _, released := range releasedAnswers {
		t.Run(released.file, func(t *testing.T) {
			t.Parallel()
			body, err := os.ReadFile(filepath.Join("testdata", released.file))
			if err != nil {
				t.Fatal(err)
			}
			answer, version, err := compat.ReadAnswer(body)
			if err != nil || version != 1 {
				t.Fatalf("ReadAnswer: version %d, %v; want version 1 read", version, err)
			}
			if answer.Verdict != compat.VerdictOK || answer.VerdictMessage == "" || len(answer.Speaks) == 0 {
				t.Fatalf("read %+v; want the verdict, the words and the speaks it holds", answer)
			}
			stated := compat.Statement{
				Role: answer.Role, Name: answer.Name, Release: answer.Release, Speaks: answer.Speaks,
			}
			said := func(compat.Verdict, compat.Role) (string, string) {
				return answer.VerdictMessage, answer.RecoveryURL
			}
			recorder := httptest.NewRecorder()
			asked := httptest.NewRequestWithContext(t.Context(), http.MethodGet,
				compat.Path+"?"+released.query, http.NoBody)
			compat.Handler(stated, said).ServeHTTP(recorder, asked)
			if got := recorder.Body.Bytes(); !bytes.Equal(got, body) {
				t.Fatalf("answered\n%s\nwant v0.8.44's bytes\n%s", got, body)
			}
		})
	}
}
