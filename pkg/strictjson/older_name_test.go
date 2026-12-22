// SPDX-License-Identifier: AGPL-3.0-or-later

package strictjson_test

import (
	"slices"
	"testing"

	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// renamed holds a key under its new name and, as a reader of a renamed key does, its older one.
type renamed struct {
	DoneAtMs int64    `json:"doneAtMs"`
	Names    []string `json:"names"`
	// Older name: the fixture's older key.
	DoneAt *int64 `json:"doneAt"`
	// Older name: the fixture's older key.
	Labels *[]string `json:"labels"`
}

// A renamed key is read under its new name first, under its older one where the new is absent, and
// as nothing where both are, whatever its type (D783 §7, D786 §6).
func TestWrittenOrOlder_IsTheNewNameElseTheOlderElseNothing(t *testing.T) {
	t.Parallel()
	for _, each := range []struct {
		document  string
		wantMs    int64
		wantNames []string
	}{
		{`{"doneAtMs":2,"doneAt":1,"names":["new"],"labels":["older"]}`, 2, []string{"new"}},
		{`{"doneAtMs":2,"names":["new"]}`, 2, []string{"new"}},
		{`{"doneAt":1,"labels":["older"]}`, 1, []string{"older"}},
		{`{}`, 0, nil},
	} {
		var read renamed
		if err := strictjson.Unmarshal([]byte(each.document), &read); err != nil {
			t.Fatalf("%s: %v", each.document, err)
		}
		if got := strictjson.WrittenOrOlder(read.DoneAtMs, read.DoneAt); got != each.wantMs {
			t.Errorf("%s: the instant read is %d; want %d", each.document, got, each.wantMs)
		}
		if got := strictjson.WrittenOrOlder(read.Names, read.Labels); !slices.Equal(got, each.wantNames) {
			t.Errorf("%s: the names read are %q; want %q", each.document, got, each.wantNames)
		}
	}
}
