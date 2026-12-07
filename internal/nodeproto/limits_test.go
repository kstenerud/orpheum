// SPDX-License-Identifier: AGPL-3.0-or-later

package nodeproto

import (
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// A device the core named a limit for has it; one it named none for has the table's one, and every
// slot but the encodes and remuxes the capacity says runs one at a time.
func TestLimits_ANamedDeviceHasItsLimitAndAnUnnamedOneTheTables(t *testing.T) {
	t.Parallel()
	limits := Limits{
		Capacity: Capacity{EncodeSlotCount: 3, RemuxSlotCount: 2}, DeviceReaders: map[string]int{"zfs:tank": 4},
	}
	if got := limits.ReaderCount("zfs:tank"); got != 4 {
		t.Errorf("the named device's readers = %d, want 4", got)
	}
	if got := limits.ReaderCount("disk:sdb"); got != 1 {
		t.Errorf("an unnamed device's readers = %d, want the table's one", got)
	}
	want := map[Slot]int{
		SlotEncode: 3, SlotRemux: 2, SlotExtract: 1, SlotReadThrough: 1, SlotArtwork: 1, SlotTrickplay: 1,
	}
	for _, slot := range limits.Capacity.Slots() {
		if got := limits.SlotCount(slot); got != want[slot] {
			t.Errorf("slot %s runs %d at once, want %d", slot, got, want[slot])
		}
	}
}

// The core's exchanges and the node's work list read the one table of limits, so a default changed
// in it changes on both sides at once, never on one (node-work-design-2026-12-07 D10): each package
// reads nodeproto.Limits, and neither reads a slot's count from the capacity itself.
func TestLimits_TheCoreAndTheAgentReadTheOneTable(t *testing.T) {
	t.Parallel()
	for _, dir := range []string{"../core/nodes", "../node/agent"} {
		readsTable := false
		for _, file := range parsedSources(t, dir) {
			ast.Inspect(file, func(node ast.Node) bool {
				selector, isSelector := node.(*ast.SelectorExpr)
				if !isSelector {
					return true
				}
				if pkg, isIdent := selector.X.(*ast.Ident); isIdent && pkg.Name == "nodeproto" &&
					selector.Sel.Name == "Limits" {
					readsTable = true
				}
				return true
			})
		}
		if !readsTable {
			t.Errorf("%s does not read nodeproto.Limits: its slots and readers would be a copy of the table", dir)
		}
	}
}

// parsedSources are the Go files of dir, its tests left out.
func parsedSources(t *testing.T, dir string) []*ast.File {
	t.Helper()
	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	var files []*ast.File
	fileSet := token.NewFileSet()
	for _, entry := range entries {
		name := entry.Name()
		if !strings.HasSuffix(name, ".go") || strings.HasSuffix(name, "_test.go") {
			continue
		}
		file, err := parser.ParseFile(fileSet, filepath.Join(dir, name), nil, 0)
		if err != nil {
			t.Fatal(err)
		}
		files = append(files, file)
	}
	if len(files) == 0 {
		t.Fatalf("found no Go files in %s; the test would pass vacuously", dir)
	}
	return files
}
