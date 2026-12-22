// SPDX-License-Identifier: AGPL-3.0-or-later

package compat

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"net/http"
	"net/http/httptest"
	"os"
	"reflect"
	"slices"
	"strconv"
	"testing"
)

// goldenAnswer is the answer every version's golden writes: a core of v0.8.19 telling an asker too
// old to reload.
var goldenAnswer = Answer{
	Role: RoleCore, Release: "v0.8.19",
	Speaks: Speaks{
		"api": RangeOf(1, 1), "discovery-core": RangeOf(1, 1), "loader": RangeOf(1, 1), "together": RangeOf(3, 3),
	},
	Verdict:        VerdictAskerTooOld,
	VerdictMessage: "This page is older than this server can work with. Reload it to get the server's own.",
	RecoveryURL:    "https://example.org/",
}

// goldenPath is where version's golden is.
func goldenPath(version int) string {
	return fmt.Sprintf("testdata/golden/compat-v%d.json", version)
}

// A raise of Version is forced through every step (D785 §1): the versions written and read are 1 to
// Version and no other, each has its writer and its reader, each has its golden, GET Path answers a
// question in it with the golden's bytes, ReadAnswer reads the golden back into the answer, and no
// golden is there for a version not yet written.
func TestVersions_EachVersionIsWrittenReadAndPinnedByItsGolden(t *testing.T) {
	t.Parallel()
	want := make([]int, 0, Version)
	for version := 1; version <= Version; version++ {
		want = append(want, version)
	}
	if got := slices.Sorted(maps.Keys(versions())); !slices.Equal(got, want) {
		t.Fatalf("the versions written and read are %v, want %v: a version is never dropped (D785 §3)", got, want)
	}
	statement := Statement{Role: goldenAnswer.Role, Release: goldenAnswer.Release, Speaks: goldenAnswer.Speaks}
	said := func(Verdict, Role) (string, string) { return goldenAnswer.VerdictMessage, goldenAnswer.RecoveryURL }
	for _, version := range want {
		if versions()[version].write == nil || versions()[version].read == nil {
			t.Errorf("version %d has no writer or no reader", version)
			continue
		}
		golden, err := os.ReadFile(goldenPath(version))
		if err != nil {
			t.Errorf("version %d has no golden: %v", version, err)
			continue
		}
		var compacted bytes.Buffer
		if err = json.Compact(&compacted, golden); err != nil {
			t.Fatal(err)
		}
		recorder := httptest.NewRecorder()
		request := httptest.NewRequestWithContext(t.Context(), http.MethodGet,
			Path+"?answerVersion="+strconv.Itoa(version)+"&speaks=api:0-0", http.NoBody)
		Handler(statement, said).ServeHTTP(recorder, request)
		if got := bytes.TrimSpace(recorder.Body.Bytes()); !bytes.Equal(got, compacted.Bytes()) {
			t.Errorf("a question in version %d is answered\n%s\nnot its golden's\n%s", version, got, compacted.Bytes())
		}
		answer, read, err := ReadAnswer(golden)
		if err != nil || read != version || !reflect.DeepEqual(answer, goldenAnswer) {
			t.Errorf("version %d's golden reads as version %d, %+v, %v; want %+v", version, read, answer, err,
				goldenAnswer)
		}
	}
	if _, err := os.Stat(goldenPath(Version + 1)); !errors.Is(err, fs.ErrNotExist) {
		t.Errorf("%s is there with Version %d: raise Version with its shape, writer and reader", goldenPath(Version+1),
			Version)
	}
}
