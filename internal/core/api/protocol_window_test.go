// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"fmt"
	"maps"
	"os"
	"reflect"
	"slices"
	"sort"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/live"
	"github.com/kstenerud/orpheum/internal/core/together"
)

// oldestSurfacePath is the wire of api.OldestProtocolVersion, as facts a client of that version may
// rely on, recorded by make record-protocol while the oldest version is the current one.
const oldestSurfacePath = "testdata/protocol-oldest-surface.json"

// oldestSurface is testdata/protocol-oldest-surface.json.
type oldestSurface struct {
	About   string   `json:"about"`
	Version int      `json:"version"`
	Facts   []string `json:"facts"`
}

// A fact is one line of the wire a client may rely on. Its kind is its first word:
//
//	op        an operation: method and path
//	param     a parameter an operation takes, where and of which type
//	needs     a parameter or a request's property the server requires: a client of the oldest
//	          version does not send one that is new
//	body      the schema an operation's request or answer has, by status
//	field     a schema's property and its type, format or reference
//	value     a value an enum allows
//	closed    an enum in an answer that is not extensible: an old client knows every value it can see
//	message   a socket message's field, its key and kind
const (
	factNeeds  = "needs "
	factValue  = "value "
	factClosed = "closed "
)

// schemaName is the component a "$ref" names.
func schemaName(ref string) string {
	return strings.TrimPrefix(ref, "#/components/schemas/")
}

// openAPISchema is the part of an OpenAPI schema a client relies on.
type openAPISchema struct {
	Type   any    `json:"type"` // a name, or a list of them
	Format string `json:"format"`
	Ref    string `json:"$ref"`
	Enum   []any  `json:"enum"`
	//nolint:tagliatelle // OpenAPI's extension name
	Extensible any                       `json:"x-extensible-enum"`
	Required   []string                  `json:"required"`
	Properties map[string]*openAPISchema `json:"properties"`
	Items      *openAPISchema            `json:"items"`
	OneOf      []*openAPISchema          `json:"oneOf"`
	// Additional is a schema, or true or false, which say nothing of a value's shape.
	Additional json.RawMessage `json:"additionalProperties"`
}

// additional is the schema the values of a map have, nil where none is given.
func (schema *openAPISchema) additional() *openAPISchema {
	if len(schema.Additional) == 0 || schema.Additional[0] != '{' {
		return nil
	}
	var values openAPISchema
	if json.Unmarshal(schema.Additional, &values) != nil {
		return nil
	}
	return &values
}

// inside are the schemas written inside schema.
func (schema *openAPISchema) inside() []*openAPISchema {
	inner := slices.Collect(maps.Values(schema.Properties))
	inner = append(inner, schema.OneOf...)
	return append(inner, schema.Items, schema.additional())
}

// openAPIContent is a request's or an answer's content, by its kind.
type openAPIContent struct {
	Content map[string]struct {
		Schema *openAPISchema `json:"schema"`
	} `json:"content"`
}

// openAPIOperation is an operation: its parameters, its request and its answers by status.
type openAPIOperation struct {
	Parameters []struct {
		In       string         `json:"in"`
		Name     string         `json:"name"`
		Required bool           `json:"required"`
		Schema   *openAPISchema `json:"schema"`
	} `json:"parameters"`
	RequestBody *openAPIContent           `json:"requestBody"`
	Responses   map[string]openAPIContent `json:"responses"`
}

// surfaceWalker gathers a document's facts, and which schemas a request or an answer reaches.
type surfaceWalker struct {
	facts    map[string]bool
	schemas  map[string]*openAPISchema
	requests map[string]bool
	answers  map[string]bool
}

// reach marks the components schema reaches, by reference, in into.
func (walker *surfaceWalker) reach(schema *openAPISchema, into map[string]bool) {
	if schema == nil {
		return
	}
	if name := schemaName(schema.Ref); schema.Ref != "" && !into[name] {
		into[name] = true
		walker.reach(walker.schemas[name], into)
	}
	for _, each := range schema.inside() {
		walker.reach(each, into)
	}
}

// schemaFacts gathers the facts of the schema at place: its type, format and reference, the
// properties it requires and its enum's values, and those of the schemas inside it.
func (walker *surfaceWalker) schemaFacts(place string, schema *openAPISchema) {
	if schema == nil {
		return
	}
	for key, value := range map[string]any{"type": schema.Type, "format": schema.Format, "$ref": schema.Ref} {
		if value != nil && value != "" {
			walker.facts[fmt.Sprintf("field %s %s=%v", place, key, value)] = true
		}
	}
	for _, value := range schema.Enum {
		walker.facts[fmt.Sprintf("%s%s=%v", factValue, place, value)] = true
	}
	if len(schema.Enum) > 0 && schema.Extensible == nil {
		walker.facts[factClosed+place] = true
	}
	for _, name := range schema.Required {
		walker.facts[factNeeds+place+"."+name] = true
	}
	for name, property := range schema.Properties {
		walker.schemaFacts(place+"."+name, property)
	}
	walker.schemaFacts(place+"[]", schema.Items)
	walker.schemaFacts(place+"{}", schema.additional())
	for i, each := range schema.OneOf {
		walker.schemaFacts(fmt.Sprintf("%s|%d", place, i), each)
	}
}

// contentFacts gathers the schemas content names, one fact for each kind of content, and marks
// what they reach in into.
func (walker *surfaceWalker) contentFacts(where string, content *openAPIContent, into map[string]bool) {
	for kind, each := range content.Content {
		walker.reach(each.Schema, into)
		ref := ""
		if each.Schema != nil {
			ref = schemaName(each.Schema.Ref)
		}
		walker.facts[fmt.Sprintf("body %s %s:%s", where, kind, ref)] = true
	}
}

// operationFacts gathers an operation's facts: itself, its parameters, its request and its answers.
func (walker *surfaceWalker) operationFacts(method, path string, operation *openAPIOperation) {
	where := strings.ToUpper(method) + " " + path
	walker.facts["op "+where] = true
	for _, parameter := range operation.Parameters {
		place := fmt.Sprintf("%s %s:%s", where, parameter.In, parameter.Name)
		var kind any
		if parameter.Schema != nil {
			kind = parameter.Schema.Type
		}
		walker.facts[fmt.Sprintf("param %s type=%v", place, kind)] = true
		if parameter.Required {
			walker.facts[factNeeds+place] = true
		}
		walker.reach(parameter.Schema, walker.requests)
	}
	if operation.RequestBody != nil {
		walker.contentFacts(where+" request", operation.RequestBody, walker.requests)
	}
	for status, response := range operation.Responses {
		walker.contentFacts(where+" "+status, &response, walker.answers)
	}
}

// messageFacts gathers a socket message's fields, its structs' in turn.
func messageFacts(facts map[string]bool, place string, kind reflect.Type, seen map[reflect.Type]bool) {
	for kind.Kind() == reflect.Pointer || kind.Kind() == reflect.Slice || kind.Kind() == reflect.Map {
		place += "/" + kind.Kind().String()
		kind = kind.Elem()
	}
	if kind.Kind() != reflect.Struct || seen[kind] {
		facts[fmt.Sprintf("message %s %s", place, kind)] = true
		return
	}
	seen[kind] = true
	for field := range kind.Fields() {
		tag := field.Tag.Get("json")
		if tag == "-" || !field.IsExported() {
			continue
		}
		messageFacts(facts, place+"."+strings.Split(tag, ",")[0], field.Type, seen)
	}
}

// surfaceOf is the wire as facts, from the API's document and the sockets' messages; and which
// schemas a request reaches and which an answer does.
func surfaceOf(t *testing.T) (facts []string, requests, answers map[string]bool) {
	t.Helper()
	text, err := os.ReadFile("../../../api/openapi.json")
	if err != nil {
		t.Fatal(err)
	}
	var document struct {
		Paths      map[string]map[string]*openAPIOperation `json:"paths"`
		Components struct {
			Schemas map[string]*openAPISchema `json:"schemas"`
		} `json:"components"`
	}
	if err = json.Unmarshal(text, &document); err != nil {
		t.Fatal(err)
	}
	walker := &surfaceWalker{
		facts: map[string]bool{}, schemas: document.Components.Schemas,
		requests: map[string]bool{}, answers: map[string]bool{},
	}
	for path, operations := range document.Paths {
		for method, operation := range operations {
			walker.operationFacts(method, path, operation)
		}
	}
	for name, schema := range document.Components.Schemas {
		walker.schemaFacts(name, schema)
	}
	for _, message := range []any{together.Inbound{}, together.Outbound{}, live.Inbound{}, live.Outbound{}} {
		kind := reflect.TypeOf(message)
		messageFacts(walker.facts, kind.String(), kind, map[reflect.Type]bool{})
	}
	for fact := range walker.facts {
		facts = append(facts, fact)
	}
	sort.Strings(facts)
	return facts, walker.requests, walker.answers
}

// schemaOf is the component a schema fact's place starts with: "ItemsOutputBody" of
// "ItemsOutputBody.items[].id".
func schemaOf(place string) string {
	return strings.FieldsFunc(place, func(r rune) bool { return r == '.' || r == '[' || r == '{' })[0]
}

// breaks are what the wire now takes from a client of the oldest version: a fact it relied on that is
// gone; a parameter or a request property the server now requires that the client does not send,
// where the operation or the schema was there before; and a value an answer's closed enum now
// allows that the client has never seen.
func breaks(oldest, now []string, requests, answers map[string]bool) []string {
	had := set(oldest)
	has := set(now)
	var found []string
	for _, fact := range oldest {
		if !has[fact] && !strings.HasPrefix(fact, factNeeds) {
			found = append(found, "gone: "+fact)
		}
	}
	for _, fact := range now {
		if had[fact] {
			continue
		}
		if why := breakOfNew(fact, oldest, had, requests, answers); why != "" {
			found = append(found, why+fact)
		}
	}
	return found
}

// set is the facts, to look up.
func set(facts []string) map[string]bool {
	in := make(map[string]bool, len(facts))
	for _, fact := range facts {
		in[fact] = true
	}
	return in
}

// breakOfNew says how a fact the oldest version did not have takes something from its client, or
// "" when it takes nothing.
func breakOfNew(fact string, oldest []string, had, requests, answers map[string]bool) string {
	if place, isValue := strings.CutPrefix(fact, factValue); isValue {
		place = place[:strings.LastIndex(place, "=")]
		if answers[schemaOf(place)] && had[factClosed+place] {
			return "a value an old client has never seen: "
		}
		return ""
	}
	place, isNeeds := strings.CutPrefix(fact, factNeeds)
	if !isNeeds {
		return ""
	}
	if words := strings.Fields(place); len(words) > 1 && strings.HasPrefix(words[1], "/") {
		// A parameter: "needs GET /items query:page".
		if had["op "+words[0]+" "+words[1]] {
			return "now required: "
		}
		return ""
	}
	if requests[schemaOf(place)] && existed(oldest, place[:strings.LastIndex(place, ".")]) {
		return "now required of a request: "
	}
	return ""
}

// existed says whether the oldest version knew the schema place, or anything inside it.
func existed(oldest []string, place string) bool {
	return slices.ContainsFunc(oldest, func(fact string) bool {
		rest, isField := strings.CutPrefix(fact, "field "+place)
		return isField && rest != "" && strings.ContainsRune(" .[{", rune(rest[0]))
	})
}

// A client of api.OldestProtocolVersion keeps working (D891 §4): nothing it relies on is taken from
// the wire until the oldest version is raised past it. The wire of the oldest version is recorded as
// facts while it is the current one (make record-protocol); additions are free, and a removal, a
// newly required input or a new value of a closed enum in an answer fails here. In the beta the
// oldest version follows the current one, so a break is stated by raising the version (D675 §2); the
// window opens when the oldest is pinned for the first client the server does not serve itself.
func TestProtocol_AClientOfTheOldestVersionLosesNothingItReliesOn(t *testing.T) {
	t.Parallel()
	now, requests, answers := surfaceOf(t)
	if *recordProtocol {
		if api.OldestProtocolVersion != api.ProtocolVersion {
			return // the oldest version's record is kept: it is not the wire as it is
		}
		recorded := oldestSurface{
			About: "The wire of api.OldestProtocolVersion, as facts a client of it relies on " +
				"(TestProtocol_AClientOfTheOldestVersionLosesNothingItReliesOn, D891 §4). " +
				"Written by make record-protocol.",
			Version: api.OldestProtocolVersion, Facts: now,
		}
		written, err := json.MarshalIndent(recorded, "", "  ")
		if err != nil {
			t.Fatal(err)
		}
		if err = os.WriteFile(oldestSurfacePath, append(written, '\n'), 0o600); err != nil {
			t.Fatal(err)
		}
		return
	}
	text, err := os.ReadFile(oldestSurfacePath)
	if err != nil {
		t.Fatal(err)
	}
	var recorded oldestSurface
	if err = json.Unmarshal(text, &recorded); err != nil {
		t.Fatal(err)
	}
	if recorded.Version != api.OldestProtocolVersion {
		t.Fatalf("the oldest version's wire is recorded at %d and the core's oldest is %d: record it with make "+
			"record-protocol while the oldest is the current version", recorded.Version, api.OldestProtocolVersion)
	}
	for _, each := range breaks(recorded.Facts, now, requests, answers) {
		t.Errorf("a client of version %d breaks (D891 §4), %s: raise api.OldestProtocolVersion to state it",
			recorded.Version, each)
	}
}

// The window's judge takes what a client of the oldest version relies on, and only that: a removal,
// a newly required input of something it already calls, and a value it has never seen in a closed
// enum of an answer break it; an addition, an optional input, a required property of a new schema
// and a new value of an extensible enum do not.
func TestProtocol_TheWindowsJudgeTellsABreakFromAnAddition(t *testing.T) {
	t.Parallel()
	requests := map[string]bool{"PlayIn": true}
	answers := map[string]bool{"ItemOut": true, "KindOut": true}
	oldest := []string{
		"op GET /items",
		"field ItemOut.title type=string",
		"field PlayIn.itemId type=integer",
		"needs PlayIn.itemId",
		"value ItemOut.kind=film",
		"closed ItemOut.kind",
		"value KindOut.state=open",
	}
	with := func(more ...string) []string { return append(slices.Clone(oldest), more...) }
	without := func(at int) []string { return slices.Delete(slices.Clone(oldest), at, at+1) }
	cases := map[string]struct {
		now    []string
		breaks bool
	}{
		"an addition":                         {with("op GET /people", "field ItemOut.year type=integer"), false},
		"an optional input":                   {with("field PlayIn.from type=integer"), false},
		"a new schema's required property":    {with("field NewIn.a type=string", "needs NewIn.a"), false},
		"a new value of an extensible enum":   {with("value KindOut.state=shut"), false},
		"a removed operation":                 {oldest[1:], true},
		"a removed field":                     {without(1), true},
		"a field's type changed":              {append(without(1), "field ItemOut.title type=integer"), true},
		"a newly required request property":   {with("field PlayIn.from type=integer", "needs PlayIn.from"), true},
		"a newly required parameter":          {with("needs GET /items query:page"), true},
		"a new value of a closed answer enum": {with("value ItemOut.kind=series"), true},
	}
	for name, each := range cases {
		found := breaks(oldest, each.now, requests, answers)
		if (len(found) > 0) != each.breaks {
			t.Errorf("%s: found %v, want a break %v", name, found, each.breaks)
		}
	}
}
