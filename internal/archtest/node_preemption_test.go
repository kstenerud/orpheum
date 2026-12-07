// SPDX-License-Identifier: AGPL-3.0-or-later

package archtest

import (
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"os"
	"path"
	"strings"
	"testing"
)

// cancelsAPersonsJob are the packages of internal/core that may cancel one job by its id: the queue's
// own (jobs) and a person's cancel (api). A cancel for room is the exchanges' (CancelForRoom).
var cancelsAPersonsJob = map[string]bool{"jobs": true, "api": true}

// Node work is preempted for room by the exchanges alone (node-work-design-2026-12-07 §3.4): no package
// of the core but nodes tells a node to hold its work back (nodeproto.CommandHoldBack), has an
// attempt take another's room (TakesRoomOf, D582 §3), or cancels one job by its id, as a run cut for
// room was (Exchanges.CancelForRoom, D250 §6), but the queue itself and a person's cancel.
func TestArch_OnlyNodesPreemptsNodeWork(t *testing.T) {
	t.Parallel()
	core := os.DirFS("../core")
	err := fs.WalkDir(core, ".", func(name string, entry fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if entry.IsDir() {
			if name == "nodes" || entry.Name() == "testdata" {
				return fs.SkipDir
			}
			return nil
		}
		if !strings.HasSuffix(name, ".go") || strings.HasSuffix(name, "_test.go") {
			return nil
		}
		body, err := fs.ReadFile(core, name)
		if err != nil {
			return fmt.Errorf("read %s: %w", name, err)
		}
		for _, found := range preemptionsIn(t, name, body) {
			t.Errorf("internal/core/%s: %s; only internal/core/nodes preempts node work for room", name, found)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}

// preemptionsIn are the preemptions of node work the Go source body, at internal/core/name, makes
// itself.
func preemptionsIn(t *testing.T, name string, body []byte) []string {
	t.Helper()
	files := token.NewFileSet()
	parsed, err := parser.ParseFile(files, name, body, parser.SkipObjectResolution)
	if err != nil {
		t.Fatalf("parse internal/core/%s: %v", name, err)
	}
	topPackage, _, _ := strings.Cut(path.Dir(name), "/")
	var found []string
	ast.Inspect(parsed, func(node ast.Node) bool {
		switch each := node.(type) {
		case *ast.SelectorExpr:
			if each.Sel.Name == "CommandHoldBack" || each.Sel.Name == "TakesRoomOf" {
				found = append(found, fmt.Sprintf("%s names %s", files.Position(each.Pos()), each.Sel.Name))
			}
		case *ast.KeyValueExpr:
			if key, isIdent := each.Key.(*ast.Ident); isIdent && key.Name == "TakesRoomOf" {
				found = append(found, fmt.Sprintf("%s sets TakesRoomOf", files.Position(each.Pos())))
			}
		case *ast.CallExpr:
			called, isSelector := each.Fun.(*ast.SelectorExpr)
			if isSelector && called.Sel.Name == "Cancel" && len(each.Args) == 2 && !cancelsAPersonsJob[topPackage] {
				found = append(found, fmt.Sprintf("%s cancels a job by its id", files.Position(each.Pos())))
			}
		}
		return true
	})
	return found
}
