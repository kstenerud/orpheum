// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"go/ast"
	"go/parser"
	"go/token"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// TestArch_TheHubsMutexIsLetGoInOnePlace has every method that takes the hub's lock let it go
// through unlockTelling or unlockNothingToTell, never by the mutex's own Unlock: a method choosing
// its unlock by hand could end a cast or a session, or change a person's part, and leave it untold
// until some later call let the lock go telling.
func TestArch_TheHubsMutexIsLetGoInOnePlace(t *testing.T) {
	unlockers := []string{"unlockTelling", "unlockNothingToTell"}
	sources, err := filepath.Glob("*.go")
	if err != nil {
		t.Fatal(err)
	}
	fileSet := token.NewFileSet()
	for _, source := range sources {
		if strings.HasSuffix(source, "_test.go") {
			continue
		}
		parsed, err := parser.ParseFile(fileSet, source, nil, 0)
		if err != nil {
			t.Fatal(err)
		}
		for _, declaration := range parsed.Decls {
			function, isFunction := declaration.(*ast.FuncDecl)
			if !isFunction || function.Body == nil || slices.Contains(unlockers, function.Name.Name) {
				continue
			}
			for _, at := range hubMutexUnlocks(function.Body) {
				t.Errorf("%s: %s lets the hub's mutex go by its Unlock; let it go by %v",
					fileSet.Position(at), function.Name.Name, unlockers)
			}
		}
	}
}

// hubMutexUnlocks are where within node the hub's mutex's Unlock is named: hub.mutex.Unlock,
// stage.hub.mutex.Unlock, called or not.
func hubMutexUnlocks(node ast.Node) []token.Pos {
	var found []token.Pos
	ast.Inspect(node, func(each ast.Node) bool {
		unlock, isSelector := each.(*ast.SelectorExpr)
		if !isSelector || unlock.Sel.Name != "Unlock" {
			return true
		}
		mutex, isSelector := unlock.X.(*ast.SelectorExpr)
		if isSelector && mutex.Sel.Name == "mutex" && namesTheHub(mutex.X) {
			found = append(found, unlock.Pos())
		}
		return true
	})
	return found
}

// namesTheHub is whether expression is hub, or something's hub field.
func namesTheHub(expression ast.Expr) bool {
	switch named := expression.(type) {
	case *ast.Ident:
		return named.Name == "hub"
	case *ast.SelectorExpr:
		return named.Sel.Name == "hub"
	default:
		return false
	}
}

// TestUnlockNothingToTell_LogsWhatItLeftUntold has a method without a ctx to tell by that ends a
// session all the same say so as it lets the lock go, and leave the end to be told by the next call
// that lets it go telling, not lose it.
func TestUnlockNothingToTell_LogsWhatItLeftUntold(t *testing.T) {
	stage := newStage(t)
	var ended []int64
	stage.hub.OnSessionEnded(func(sessionID int64) { ended = append(ended, sessionID) })
	stage.hub.mutex.Lock()
	stage.hub.endSession(stage.hub.sessions[stage.opened.SessionID], "test")
	stage.hub.unlockNothingToTell()
	if !strings.Contains(stage.logs.String(), "togetherUntold") || len(ended) != 0 {
		t.Fatalf("the end was told %v, logged:\n%s", ended, stage.logs.String())
	}
	stage.hub.mutex.Lock()
	stage.hub.unlockTelling(t.Context())
	if !slices.Equal(ended, []int64{stage.opened.SessionID}) {
		t.Fatalf("the sessions told ended are %v, want the one ended", ended)
	}
	stage.logs.Reset() // the line this test made, which newStage's check would take for a fault
}
