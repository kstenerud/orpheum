// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"reflect"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/live"
	"github.com/kstenerud/orpheum/internal/core/together"
)

// recordProtocol rewrites testdata/protocol-surface.json from the wire as it is, once
// api.ProtocolVersion has been raised above the version the newest release speaks. A version no
// release carries yet is recorded again as often as its wire changes: no client holds it (the owner,
// 2026-12-12).
var recordProtocol = flag.Bool("record-protocol", false,
	"record the protocol's surface in testdata/protocol-surface.json (make record-protocol)")

// releasedProtocol is the version the newest release's record holds, 0 when it holds none. The
// recording needs it and make record-protocol reads it from the release's tag, because the core's
// tests run no process; the test itself reads the record alone.
var releasedProtocol = flag.Int("released-protocol", -1,
	"the protocol version of the newest release, which a recording must be above")

// protocolSurfacePath is the protocol's wire as last recorded, beside the version it was recorded in.
const protocolSurfacePath = "testdata/protocol-surface.json"

// recordedSurface is testdata/protocol-surface.json.
type recordedSurface struct {
	About   string `json:"about"`
	Version int    `json:"version"`
	Digest  string `json:"digest"`
}

// annotationKeys are the OpenAPI document's words, which change no wire: a change to them alone
// raises no version.
var annotationKeys = map[string]bool{
	"description": true, "summary": true, "title": true, "examples": true, "example": true,
}

// withoutAnnotations is document with its words taken out, every key that names a property kept.
func withoutAnnotations(document any, isProperties bool) any {
	switch value := document.(type) {
	case map[string]any:
		kept := make(map[string]any, len(value))
		for key, each := range value {
			if !isProperties && annotationKeys[key] {
				continue
			}
			kept[key] = withoutAnnotations(each, key == "properties" && !isProperties)
		}
		return kept
	case []any:
		kept := make([]any, len(value))
		for i, each := range value {
			kept[i] = withoutAnnotations(each, false)
		}
		return kept
	default:
		return value
	}
}

// writeShape writes kind's JSON shape to into: each field's key, whether it is left out when empty,
// and its kind, its fields in turn for a struct.
func writeShape(into *strings.Builder, kind reflect.Type, seen map[reflect.Type]bool) {
	for kind.Kind() == reflect.Pointer || kind.Kind() == reflect.Slice || kind.Kind() == reflect.Map {
		fmt.Fprintf(into, "%s:", kind.Kind())
		kind = kind.Elem()
	}
	if kind.Kind() != reflect.Struct || seen[kind] {
		fmt.Fprintf(into, "%s;", kind)
		return
	}
	seen[kind] = true
	fmt.Fprintf(into, "%s{", kind)
	for field := range kind.Fields() {
		tag := field.Tag.Get("json")
		if tag == "-" || !field.IsExported() {
			continue
		}
		fmt.Fprintf(into, "%s=%s ", field.Name, tag)
		writeShape(into, field.Type, seen)
	}
	into.WriteString("}")
}

// protocolDigest is the digest of the protocol's wire: the OpenAPI document without its words, and
// the shapes of the sockets' messages.
func protocolDigest(t *testing.T) string {
	t.Helper()
	text, err := os.ReadFile("../../../api/openapi.json")
	if err != nil {
		t.Fatal(err)
	}
	var document any
	if err = json.Unmarshal(text, &document); err != nil {
		t.Fatal(err)
	}
	canonical, err := json.Marshal(withoutAnnotations(document, false))
	if err != nil {
		t.Fatal(err)
	}
	var shapes strings.Builder
	for _, message := range []any{together.Inbound{}, together.Outbound{}, live.Inbound{}, live.Outbound{}} {
		writeShape(&shapes, reflect.TypeOf(message), map[reflect.Type]bool{})
	}
	sum := sha256.Sum256(append(canonical, shapes.String()...))
	return hex.EncodeToString(sum[:])
}

// The protocol's wire, the API's document and the sockets' messages, changes only with its version
// raised (D675 §2): its digest is recorded beside the version it was recorded in, and a wire that is
// not the one recorded fails until api.ProtocolVersion is raised and the wire recorded again (a
// version no release carries yet is recorded again without a raise), by
//
//	make record-protocol
//
// The digest takes the document's keys and the messages' keys and kinds, not its words; a new value
// of a message's type or of an enum the document names is a wire change too.
func TestProtocol_TheWireChangesOnlyWithTheVersion(t *testing.T) {
	t.Parallel()
	text, err := os.ReadFile(protocolSurfacePath)
	if err != nil {
		t.Fatal(err)
	}
	var recorded recordedSurface
	if err = json.Unmarshal(text, &recorded); err != nil {
		t.Fatal(err)
	}
	digest := protocolDigest(t)
	if *recordProtocol {
		if *releasedProtocol < 0 {
			t.Fatal("the newest release's version is not given: record with make record-protocol")
		}
		if api.ProtocolVersion <= *releasedProtocol {
			t.Fatalf("version %d is in a release already; raise api.ProtocolVersion first", *releasedProtocol)
		}
		recorded.Version, recorded.Digest = api.ProtocolVersion, digest
		written, marshalErr := json.MarshalIndent(recorded, "", "  ")
		if marshalErr != nil {
			t.Fatal(marshalErr)
		}
		if err = os.WriteFile(protocolSurfacePath, append(written, '\n'), 0o600); err != nil {
			t.Fatal(err)
		}
		return
	}
	if recorded.Version != api.ProtocolVersion {
		t.Errorf("the wire is recorded at version %d and the core speaks %d; record it again with make record-protocol",
			recorded.Version, api.ProtocolVersion)
	}
	if recorded.Digest != digest {
		t.Errorf("the protocol's wire changed with its version still %d (D675 §2): raise api.ProtocolVersion, "+
			"unless no release carries it yet, then run make record-protocol", recorded.Version)
	}
}
