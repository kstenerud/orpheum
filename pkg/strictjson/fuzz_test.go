// SPDX-License-Identifier: AGPL-3.0-or-later

package strictjson_test

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"reflect"
	"strings"
	"testing"
	"unicode/utf8"

	"golang.org/x/text/unicode/norm"

	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// fuzzSeeds are documents of the tests beside this one: some each rule refuses, some it allows.
func fuzzSeeds() []string {
	return []string{
		`{"name":1,"name":2}`, `{"a":[{"x":1,"x":2}]}`, `{"` + cafePrecomposed + `":1,"` + cafeDecomposed + `":2}`,
		"[\"a\xffb\"]", "[\"\xed\xa0\x80\"]", `["` + u("d83d") + `"]`, `["` + u("d83d") + u("de00") + `"]`,
		`{"a":"x` + u("0000") + `"}`, `{} {}`, `{"a":{"x":1},"b":{"x":2}}`, `{"name":1,"NAME":2}`,
		" \t\r\n{} \t\r\n", `{"a":"\"\\\/\b\f\n\r\t"}`, `[0,-0,1.5,-1e10,2E+3,3e-2,1e400]`,
		`{"name":"x","items":[{"id":1}],"inner":{"depth":2},"tags":{"Name":1},"any":{"NAME":[]}}`,
		`{"Name":"x"}`, `{"items":[{"ID":1}]}`, `[[[[[[[[]]]]]]]]`, `true`, `null`, `"text"`,
	}
}

// Whatever a sender writes, Unmarshal refuses it or decodes it, and never panics; what it accepts
// keeps every rule (valid UTF-8, no NUL, no key twice after NFC), decodes as encoding/json decodes
// it, decodes alike from a reader, and decodes again, once encoding/json has written it, to the
// same value. A Foreign, which allows more, takes it too.
func FuzzUnmarshal(f *testing.F) {
	for _, seed := range fuzzSeeds() {
		f.Add([]byte(seed))
	}
	f.Fuzz(func(t *testing.T, document []byte) {
		var strict any
		err := strictjson.Unmarshal(document, &strict)
		var fromReader any
		readErr := strictjson.Decode(bytes.NewReader(document), &fromReader)
		if (err == nil) != (readErr == nil) || !reflect.DeepEqual(strict, fromReader) {
			t.Fatalf("Unmarshal = %v, %v; Decode = %v, %v", strict, err, fromReader, readErr)
		}
		if err != nil {
			return
		}
		if !utf8.Valid(document) || bytes.IndexByte(document, 0) >= 0 {
			t.Fatalf("accepted %q: invalid UTF-8 or a raw NUL", document)
		}
		keysOnceEach(t, document)
		decodesAsEncodingJSON(t, document, strict)
		holdsNoNUL(t, strict)
		written, marshalErr := json.Marshal(strict)
		if marshalErr != nil {
			t.Fatal(marshalErr)
		}
		var again any
		if againErr := strictjson.Unmarshal(written, &again); againErr != nil || !reflect.DeepEqual(strict, again) {
			t.Fatalf("%q decoded as %v; written as %s it decodes as %v, %v", document, strict, written, again, againErr)
		}
		var foreign any
		if foreignErr := strictjson.LastWins.Unmarshal(document, &foreign); foreignErr != nil ||
			!reflect.DeepEqual(strict, foreign) {
			t.Fatalf("accepted %q as %v; a Foreign decodes %v, %v", document, strict, foreign, foreignErr)
		}
	})
}

// keysOnceEach fails t when an object of document, which encoding/json must read, says a key twice
// once keys are NFC-normalised.
func keysOnceEach(t *testing.T, document []byte) {
	t.Helper()
	type object struct {
		keys      map[string]bool
		isKeyNext bool
	}
	decoder := json.NewDecoder(bytes.NewReader(document))
	var open []*object // an array is a nil
	valueEnded := func() {
		if len(open) > 0 && open[len(open)-1] != nil {
			open[len(open)-1].isKeyNext = true
		}
	}
	for {
		token, err := decoder.Token()
		if errors.Is(err, io.EOF) {
			return
		}
		if err != nil {
			t.Fatalf("accepted %q, which encoding/json cannot read: %v", document, err)
		}
		switch token {
		case json.Delim('{'):
			open = append(open, &object{keys: map[string]bool{}, isKeyNext: true})
			continue
		case json.Delim('['):
			open = append(open, nil)
			continue
		case json.Delim('}'), json.Delim(']'):
			open = open[:len(open)-1]
			valueEnded()
			continue
		}
		if top := len(open) - 1; top >= 0 && open[top] != nil && open[top].isKeyNext {
			written, isKey := token.(string)
			if !isKey {
				t.Fatalf("accepted %q, whose object has %v for a key", document, token)
			}
			key := norm.NFC.String(written)
			if open[top].keys[key] {
				t.Fatalf("accepted %q, which says the key %q twice", document, key)
			}
			open[top].keys[key], open[top].isKeyNext = true, false
			continue
		}
		valueEnded()
	}
}

// holdsNoNUL fails t when a string of value, a key or a value, holds a NUL.
func holdsNoNUL(t *testing.T, value any) {
	t.Helper()
	switch value := value.(type) {
	case string:
		if strings.ContainsRune(value, 0) {
			t.Fatalf("decoded a NUL in %q", value)
		}
	case []any:
		for _, element := range value {
			holdsNoNUL(t, element)
		}
	case map[string]any:
		for key, element := range value {
			holdsNoNUL(t, key)
			holdsNoNUL(t, element)
		}
	}
}

// fuzzTarget is a struct with a field of each kind the key rules follow into.
type fuzzTarget struct {
	Name  string         `json:"name"`
	Items []fuzzItem     `json:"items"`
	Inner *fuzzInner     `json:"inner"`
	Tags  map[string]int `json:"tags"`
	Any   any            `json:"any"`
}

type fuzzItem struct {
	ID int `json:"id"`
}

type fuzzInner struct {
	Depth int `json:"depth"`
}

// Into a struct, what Unmarshal accepts names no field in another case and decodes as encoding/json
// decodes it; what UnmarshalKnownKeys accepts, Unmarshal accepts as the same value.
func FuzzUnmarshal_IntoAStruct(f *testing.F) {
	for _, seed := range fuzzSeeds() {
		f.Add([]byte(seed))
	}
	f.Fuzz(func(t *testing.T, document []byte) {
		var strict fuzzTarget
		err := strictjson.Unmarshal(document, &strict)
		var known fuzzTarget
		if knownErr := strictjson.UnmarshalKnownKeys(document, &known); knownErr == nil &&
			(err != nil || !reflect.DeepEqual(strict, known)) {
			t.Fatalf("UnmarshalKnownKeys accepted %q as %+v; Unmarshal = %+v, %v", document, known, strict, err)
		}
		if err != nil {
			return
		}
		decodesAsEncodingJSON(t, document, strict)
		namesNoFieldInAnotherCase(t, document)
	})
}

// namesNoFieldInAnotherCase fails t when a key of document's top-level object names a field of
// fuzzTarget in another case.
func namesNoFieldInAnotherCase(t *testing.T, document []byte) {
	t.Helper()
	var top map[string]json.RawMessage
	if json.Unmarshal(document, &top) != nil {
		return
	}
	for key := range top {
		for _, field := range []string{"name", "items", "inner", "tags", "any"} {
			if key != field && strings.EqualFold(key, field) {
				t.Fatalf("accepted %q, whose key %q names the field %q in another case", document, key, field)
			}
		}
	}
}

// decodesAsEncodingJSON fails t when encoding/json does not decode document as strict, what
// strictjson decoded it as.
func decodesAsEncodingJSON[T any](t *testing.T, document []byte, strict T) {
	t.Helper()
	var standard T
	if err := json.Unmarshal(document, &standard); err != nil || !reflect.DeepEqual(strict, standard) {
		t.Fatalf("accepted %q as %+v; encoding/json decodes %+v, %v", document, strict, standard, err)
	}
}
