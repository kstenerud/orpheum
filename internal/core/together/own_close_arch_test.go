// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"go/ast"
	"go/parser"
	"go/token"
	"testing"
)

// TestArch_ClosingAnOwnSessionNeverEndsIt has nothing in own_close.go call endSession: End on a
// device's own session opened to others closes it to them (D841 §1), its host's devices and their
// casts playing on in it, where an end would let them all go.
func TestArch_ClosingAnOwnSessionNeverEndsIt(t *testing.T) {
	fileSet := token.NewFileSet()
	parsed, err := parser.ParseFile(fileSet, "own_close.go", nil, 0)
	if err != nil {
		t.Fatal(err)
	}
	ast.Inspect(parsed, func(node ast.Node) bool {
		if called, isCall := node.(*ast.CallExpr); isCall {
			if named, isSelector := called.Fun.(*ast.SelectorExpr); isSelector && named.Sel.Name == "endSession" {
				t.Errorf("%s: own_close.go calls endSession; closing an own session never ends it",
					fileSet.Position(called.Pos()))
			}
		}
		return true
	})
}
