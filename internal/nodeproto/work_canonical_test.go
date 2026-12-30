// SPDX-License-Identifier: AGPL-3.0-or-later

package nodeproto

import (
	"encoding"
	"encoding/json"
	"reflect"
	"slices"
	"strings"
	"testing"
)

// Work's every field encodes canonically: the core seals the work as encoding/json writes it, and opens
// the seal over the work a node echoes, decoded and written again (Command.WorkSeal), so a field whose
// bytes can differ after a round trip fails every result of its kind as unsealed (the audit of
// 2026-12-30, §3). Refused: maps, floats, json.RawMessage, interfaces, and any type with its own JSON
// or text encoding or decoding, unless listed below as canonical, with why.
func TestWork_EveryFieldEncodesCanonically(t *testing.T) {
	t.Parallel()
	walk := canonicalWalk{
		// A type with its own encoding that round-trips to the same bytes, and why. None today.
		canonicalTypes: map[reflect.Type]string{},
		// A field, by its struct's name and its own, whose type is refused but whose encoding
		// round-trips to the same bytes, and why. Each must still be in Work.
		canonicalFields: map[string]string{
			// Both ends are Go, whose encoding/json writes a float64 in the shortest form that reads
			// back to the same bits (strconv's precision -1); NaN and infinity are not written at all.
			"SoundTrack.CarriedGainDB": "a float64, written in the shortest form that reads back to its bits",
		},
		metFields: map[string]bool{},
		visited:   map[reflect.Type]bool{},
	}
	walk.through("Work", reflect.TypeFor[Work]())
	for _, problem := range walk.problems {
		t.Errorf("%s: its JSON may not round-trip to the same bytes, so the work's seal would not open", problem)
	}
	for name := range walk.canonicalFields {
		if !walk.metFields[name] {
			t.Errorf("%s is listed as canonical but is no field in Work; take its listing out", name)
		}
	}
}

// canonicalWalk walks a type as encoding/json does, and keeps each field whose encoding may not
// round-trip to the same bytes.
type canonicalWalk struct {
	canonicalTypes  map[reflect.Type]string
	canonicalFields map[string]string
	metFields       map[string]bool
	visited         map[reflect.Type]bool
	problems        []string
}

// through walks the type at path, and every type it holds.
func (walk *canonicalWalk) through(path string, typ reflect.Type) {
	if why := nonCanonical(typ, walk.canonicalTypes); why != "" {
		walk.problems = append(walk.problems, path+" ("+typ.String()+"): "+why)
		return
	}
	if _, isListed := walk.canonicalTypes[typ]; isListed || walk.visited[typ] {
		return
	}
	walk.visited[typ] = true
	if typ.Kind() == reflect.Slice && typ.Elem().Kind() == reflect.Uint8 {
		return // []byte is base64, one way
	}
	if typ.Kind() == reflect.Pointer || typ.Kind() == reflect.Slice || typ.Kind() == reflect.Array {
		walk.through(path+"[]", typ.Elem())
		return
	}
	if typ.Kind() != reflect.Struct {
		return
	}
	for field := range typ.Fields() {
		if !field.IsExported() || field.Tag.Get("json") == "-" {
			continue // encoding/json neither writes nor reads it
		}
		if name := typ.Name() + "." + field.Name; walk.canonicalFields[name] != "" {
			walk.metFields[name] = true
			continue
		}
		walk.through(path+"."+field.Name, field.Type)
	}
}

// nonCanonical is why typ's JSON encoding may not round-trip to the same bytes, or "" when it does,
// the types it holds aside.
func nonCanonical(typ reflect.Type, canonical map[reflect.Type]string) string {
	if _, isListed := canonical[typ]; isListed {
		return ""
	}
	if typ == reflect.TypeFor[json.RawMessage]() {
		return "a json.RawMessage is written as it came, spacing and all"
	}
	for _, own := range []reflect.Type{
		reflect.TypeFor[json.Marshaler](), reflect.TypeFor[json.Unmarshaler](),
		reflect.TypeFor[encoding.TextMarshaler](), reflect.TypeFor[encoding.TextUnmarshaler](),
	} {
		if typ.Implements(own) || reflect.PointerTo(typ).Implements(own) {
			return "it has its own encoding (" + own.String() + "); list it as canonical, with why, if it round-trips"
		}
	}
	for _, refused := range []struct {
		kinds []reflect.Kind
		why   string
	}{
		{[]reflect.Kind{reflect.Map}, "a map"},
		{[]reflect.Kind{reflect.Float32, reflect.Float64}, "a float"},
		{[]reflect.Kind{reflect.Interface}, "an interface, whose decoding is not its encoding's type"},
		{[]reflect.Kind{
			reflect.Complex64, reflect.Complex128, reflect.Chan, reflect.Func, reflect.UnsafePointer, reflect.Uintptr,
		}, "a kind encoding/json does not encode"},
	} {
		if slices.Contains(refused.kinds, typ.Kind()) {
			return refused.why
		}
	}
	return ""
}

// The walk of Work refuses what it says it does: a kind it let through would make its pass mean nothing.
func TestNonCanonical_RefusesEncodingsThatMayNotRoundTrip(t *testing.T) {
	t.Parallel()
	listed := reflect.TypeFor[json.Number]()
	canonical := map[reflect.Type]string{listed: "a test's"}
	for _, refused := range []reflect.Type{
		reflect.TypeFor[map[string]int](), reflect.TypeFor[float64](), reflect.TypeFor[json.RawMessage](),
		reflect.TypeFor[any](), reflect.TypeFor[upperText](), reflect.TypeFor[*upperText](),
	} {
		if nonCanonical(refused, canonical) == "" {
			t.Errorf("%s was taken as canonical; want it refused", refused)
		}
	}
	for _, taken := range []reflect.Type{
		reflect.TypeFor[int64](), reflect.TypeFor[string](), reflect.TypeFor[CommandType](), listed,
	} {
		if why := nonCanonical(taken, canonical); why != "" {
			t.Errorf("%s was refused (%s); want it taken", taken, why)
		}
	}
}

// upperText is a string with its own text encoding, as a field's type might have.
type upperText string

func (text upperText) MarshalText() ([]byte, error) {
	return []byte(strings.ToUpper(string(text))), nil
}
