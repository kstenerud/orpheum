// SPDX-License-Identifier: AGPL-3.0-or-later

package archtest

import (
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"strings"
	"testing"
)

// startUnguarded says what to do about a start TestArch_NoBareGoStatement refuses.
const startUnguarded = "starts work no guard recovers; start it with guard.Go, guard.Loop or a guard.Group, " +
	"and wrap a pion callback in guard.Callback (D678)"

// usesPionSource opens a Go source that imports pion, for the rule's own test.
const usesPionSource = "package p\nimport \"github.com/pion/webrtc/v4\"\n"

// A goroutine starts through pkg/guard alone (D678): no file of the program's holds a go statement
// of its own, so a panic at a goroutine's top is recovered, counted and logged by one piece of
// code, and cannot end the process. The guard's own starts are the one home; a test and a
// package of test support (isTestSupport) start as they like, since
// a panic there should fail the test. The starts a go statement does not show (time.AfterFunc,
// context.AfterFunc, sync.WaitGroup.Go) are forbidigo's, tagged [guard].
func TestArch_NoBareGoStatement(t *testing.T) {
	t.Parallel()
	var violations []violation
	for _, file := range readSourceFiles(t, loadModulePackages(t)) {
		if startsAsItLikes(file.path) {
			continue
		}
		for _, found := range unguardedStartsIn(t, file.path, file.contents) {
			violations = append(violations, violation{where: found, detail: startUnguarded})
		}
	}
	reportViolations(t, violations)
}

// The rule sees a go statement and a pion callback given as a bare function, and passes the
// guarded forms of both: without this, a rule that found nothing would pass for the wrong reason.
func TestArch_NoBareGoStatement_SeesAStartAndPassesAGuardedOne(t *testing.T) {
	t.Parallel()
	bare := usesPionSource + "func f(c conn) {\n\tgo work()\n\tgo func() {}()\n\tc.OnOpen(func() {})\n}\n"
	if found := unguardedStartsIn(t, "p.go", bare); len(found) != 3 {
		t.Errorf("a go statement, a go func and a bare pion callback: found %d (%v), want 3", len(found), found)
	}
	guarded := usesPionSource + "func f(c conn) {\n\tguard.Go(ctx, logger, \"work\", work)\n" +
		"\tc.OnOpen(guard.Callback(ctx, logger, \"open\", func() {}))\n\tc.OnChange(changed)\n}\n"
	if found := unguardedStartsIn(t, "p.go", guarded); len(found) != 0 {
		t.Errorf("guarded starts were refused: %v", found)
	}
	ours := "package p\nfunc f(s service) {\n\ts.OnChange(func() {})\n}\n"
	if found := unguardedStartsIn(t, "p.go", ours); len(found) != 0 {
		t.Errorf("a callback of the program's own, in a file without pion, was refused: %v", found)
	}
	for path, want := range map[string]bool{
		"/m/pkg/guard/start.go": true, "/m/internal/core/api/live_test.go": true,
		"/m/internal/core/nodes/nodestest/resolver.go": true, "/m/internal/testutil/fixturetree.go": true,
		"/m/internal/core/api/live.go": false, "/m/internal/core/guards/guard.go": false,
	} {
		if got := startsAsItLikes(path); got != want {
			t.Errorf("startsAsItLikes(%s) = %v, want %v", path, got, want)
		}
	}
}

// startsAsItLikes reports whether the file at path is the guard's own, a test, or test support.
func startsAsItLikes(path string) bool {
	return strings.HasSuffix(path, "_test.go") || strings.Contains(path, "/pkg/guard/") || isTestSupport(path)
}

// unguardedStartsIn are the places the Go source contents starts work no guard recovers: a go
// statement, and, in a file that imports pion, a callback registered as a bare function
// (On…(func…)), which is how pion is handed the code it runs on goroutines of its own.
func unguardedStartsIn(t *testing.T, path, contents string) []string {
	t.Helper()
	files := token.NewFileSet()
	parsed, err := parser.ParseFile(files, path, contents, parser.SkipObjectResolution)
	if err != nil {
		t.Fatalf("parse %s: %v", path, err)
	}
	usesPion := false
	for _, imported := range parsed.Imports {
		usesPion = usesPion || strings.HasPrefix(imported.Path.Value, `"github.com/pion/`)
	}
	var found []string
	ast.Inspect(parsed, func(node ast.Node) bool {
		switch each := node.(type) {
		case *ast.GoStmt:
			found = append(found, fmt.Sprintf("%s: a go statement", files.Position(each.Pos())))
		case *ast.CallExpr:
			called, isSelector := each.Fun.(*ast.SelectorExpr)
			if !usesPion || !isSelector || !isCallbackName(called.Sel.Name) {
				return true
			}
			for _, argument := range each.Args {
				if _, isBare := argument.(*ast.FuncLit); isBare {
					where := files.Position(each.Pos())
					found = append(found, fmt.Sprintf("%s: %s given a bare function", where, called.Sel.Name))
				}
			}
		}
		return true
	})
	return found
}

// isCallbackName reports whether name reads as a callback's registration: On, then a capital.
func isCallbackName(name string) bool {
	return len(name) > 2 && strings.HasPrefix(name, "On") && name[2] >= 'A' && name[2] <= 'Z'
}
