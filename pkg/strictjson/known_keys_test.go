// SPDX-License-Identifier: AGPL-3.0-or-later

package strictjson_test

import (
	"errors"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/pkg/strictjson"
)

type knownInner struct {
	Rate float64 `json:"rate"`
}

type knownOuter struct {
	Name   string            `json:"name"`
	Inner  *knownInner       `json:"inner"`
	List   []knownInner      `json:"list"`
	Map    map[string]string `json:"map"`
	Hidden int               `json:"-"`
}

// UnmarshalKnownKeys refuses a key naming no field, at any depth, saying which key and where, and
// decodes nothing of the document (D670).
func TestUnmarshalKnownKeys_RefusesAKeyNamingNoFieldAtAnyDepth(t *testing.T) {
	t.Parallel()
	for _, each := range []struct{ document, key, path string }{
		{`{"name":"a","addedLater":1}`, "addedLater", `$."addedLater"`},
		{`{"inner":{"rate":1,"rat":2}}`, "rat", `$."inner"."rat"`},
		{`{"list":[{"rate":1},{"speed":2}]}`, "speed", `$."list"[1]."speed"`},
		{`{"Hidden":3}`, "Hidden", `$."Hidden"`},
		{`{"` + strings.Repeat("k", 100) + `":1}`, strings.Repeat("k", strictjson.MaxUnknownKeyBytes), ""},
	} {
		var into knownOuter
		err := strictjson.UnmarshalKnownKeys([]byte(each.document), &into)
		var unknown *strictjson.UnknownKeyError
		if !errors.As(err, &unknown) || !errors.Is(err, strictjson.ErrRefused) {
			t.Errorf("%s: got %v; want an UnknownKeyError wrapping ErrRefused", each.document, err)
			continue
		}
		if unknown.Key != each.key || each.path != "" && unknown.Path != each.path {
			t.Errorf("%s: refused the key %q at %s; want %q at %s", each.document, unknown.Key, unknown.Path,
				each.key, each.path)
		}
		if into.Name != "" || into.Inner != nil || into.List != nil {
			t.Errorf("%s: decoded %+v; want nothing decoded", each.document, into)
		}
	}
}

// UnmarshalKnownKeys decodes a document of known keys as Unmarshal does, a map's keys free-form,
// and keeps every other rule.
func TestUnmarshalKnownKeys_DecodesKnownKeysAndKeepsTheOtherRules(t *testing.T) {
	t.Parallel()
	var into knownOuter
	err := strictjson.UnmarshalKnownKeys([]byte(`{"name":"a","inner":{"rate":1.5},"map":{"anyKey":"x"}}`), &into)
	if err != nil || into.Name != "a" || into.Inner == nil || into.Inner.Rate != 1.5 || into.Map["anyKey"] != "x" {
		t.Errorf("got %+v, %v; want every known key decoded and the map's key taken", into, err)
	}
	var unknown *strictjson.UnknownKeyError
	for _, document := range []string{`{"name":"a","name":"b"}`, `{"Name":"a"}`} {
		err := strictjson.UnmarshalKnownKeys([]byte(document), &into)
		if !errors.Is(err, strictjson.ErrRefused) || errors.As(err, &unknown) {
			t.Errorf("%s: got %v; want refused by its own rule, not as an unknown key", document, err)
		}
	}
	var free map[string]any
	if err := strictjson.UnmarshalKnownKeys([]byte(`{"anything":1}`), &free); err != nil {
		t.Errorf("a free-form target refused a key: %v", err)
	}
}
