// SPDX-License-Identifier: AGPL-3.0-or-later

package archtest

import (
	"go/ast"
	"go/parser"
	"go/printer"
	"go/token"
	"strings"
	"testing"
)

// logMethods are a logger's methods that write a line, each also in its Context form.
var logMethods = map[string]bool{
	"Debug": true, "Info": true, "Warn": true, "Error": true, "Log": true, "LogAttrs": true,
}

// findUnnamedLogLines returns every logger call in shipped code whose line carries no logEvent: a
// line is found by its event, not by its words, in a problem report and across releases (D524;
// standards: go.md §10). A logger is known by its name: the last part of what the method is called
// on says "log" (logger, parts.Logger, admin.log(), slog). The event is the pair after the key
// slogx.EventKey, a package's own eventKey constant or the literal "logEvent", given flat, inside a
// call or a list (slog.String, append, []any{…}), or through a variable the file assigned one to.
func findUnnamedLogLines(files []sourceFile) (violations []violation, seen int) {
	for _, file := range files {
		if strings.HasSuffix(file.path, "_test.go") || isTestSupport(file.path) {
			continue
		}
		fileSet := token.NewFileSet()
		parsed, err := parser.ParseFile(fileSet, file.path, file.contents, parser.SkipObjectResolution)
		if err != nil {
			violations = append(violations, violation{where: file.path, detail: "does not parse: " + err.Error()})
			continue
		}
		unnamed, calls := unnamedLogLinesOf(fileSet, parsed)
		violations, seen = append(violations, unnamed...), seen+calls
	}
	return violations, seen
}

// unnamedLogLinesOf is one parsed file's logger calls that give no event, and how many it has.
func unnamedLogLinesOf(fileSet *token.FileSet, parsed *ast.File) (violations []violation, seen int) {
	carriers := map[string]bool{}
	ast.Inspect(parsed, func(node ast.Node) bool {
		if assign, isAssign := node.(*ast.AssignStmt); isAssign && holdsEvent(assign.Rhs, carriers) {
			for _, name := range assign.Lhs {
				carriers[sourceOf(name)] = true
			}
		}
		return true
	})
	ast.Inspect(parsed, func(node ast.Node) bool {
		call, isCall := node.(*ast.CallExpr)
		if !isCall {
			return true
		}
		method, isSelector := call.Fun.(*ast.SelectorExpr)
		if !isSelector || !logMethods[strings.TrimSuffix(method.Sel.Name, "Context")] || !saysLog(method.X) {
			return true
		}
		seen++
		if !holdsEvent(call.Args, carriers) {
			violations = append(violations, violation{
				where:  fileSet.Position(call.Pos()).String(),
				detail: "logs a line with no event; give it slogx.EventKey and a name of its own",
			})
		}
		return true
	})
	return violations, seen
}

// isTestSupport is whether a file is a test's helper, which ships in no binary: a package named
// for tests (testutil, clocktest, rtcapitest) or testdata.
func isTestSupport(path string) bool {
	for part := range strings.SplitSeq(path, "/") {
		isTestPackage := strings.HasSuffix(part, "test") && !strings.HasSuffix(part, ".go")
		if part == "testdata" || part == "testutil" || isTestPackage {
			return true
		}
	}
	return false
}

// saysLog is whether the last part of what a method is called on names a logger.
func saysLog(receiver ast.Expr) bool {
	text := sourceOf(receiver)
	if cut := strings.LastIndex(text, "."); cut >= 0 {
		text = text[cut+1:]
	}
	return strings.Contains(strings.ToLower(text), "log")
}

// holdsEvent is whether a list of expressions gives the event's key with a value after it, at any
// depth, or names a variable that carries one.
func holdsEvent(list []ast.Expr, carriers map[string]bool) bool {
	for index, each := range list {
		switch each := each.(type) {
		case *ast.CallExpr:
			if holdsEvent(each.Args, carriers) {
				return true
			}
		case *ast.CompositeLit:
			if holdsEvent(each.Elts, carriers) {
				return true
			}
		case *ast.Ident:
			if carriers[each.Name] {
				return true
			}
		}
		if text := sourceOf(each); index+1 < len(list) &&
			(text == "slogx.EventKey" || text == "eventKey" || text == `"logEvent"`) {
			return true
		}
	}
	return false
}

// sourceOf is an expression as its source says it.
func sourceOf(expression ast.Expr) string {
	var text strings.Builder
	if err := printer.Fprint(&text, token.NewFileSet(), expression); err != nil {
		return ""
	}
	return text.String()
}

// TestArch_EveryLogLineNamesItsEvent holds standards go.md §10's first rule: every line the server
// logs carries a logEvent, so a report's reader and a later release find it by a name that outlives
// its wording.
func TestArch_EveryLogLineNamesItsEvent(t *testing.T) {
	t.Parallel()
	violations, seen := findUnnamedLogLines(readSourceFiles(t, loadModulePackages(t)))
	if seen < 400 {
		t.Fatalf("found %d logger calls, far fewer than the code has; the rule no longer sees them", seen)
	}
	reportViolations(t, violations)
}

func TestFindUnnamedLogLines_CatchesALineWithNoEventAndPassesEachWayOfGivingOne(t *testing.T) {
	t.Parallel()
	named := `package a
func a() {
	logger.InfoContext(ctx, "x", slogx.EventKey, "xHappened", "id", 1)
	service.parts.Logger.Warn("x", eventKey, "xFailed")
	admin.log().ErrorContext(ctx, "x", append([]any{slogx.EventKey, "xBroke"}, more...)...)
	logger.LogAttrs(ctx, level, "x", slog.String("logEvent", "xLogged"))
	attributes := []any{slogx.EventKey, "xKept", "id", 1}
	logger.DebugContext(ctx, "x", attributes...)
	http.Error(writer, "x", 500)
	t.Error("x")
}`
	if got, seen := findUnnamedLogLines([]sourceFile{{path: "a/a.go", contents: named}}); len(got) != 0 || seen != 5 {
		t.Errorf("named lines: got %v of %d seen, want none of 5", got, seen)
	}
	for _, body := range []string{
		`logger.InfoContext(ctx, "x", "id", 1)`,
		`server.logger.Warn("x")`,
		`logger.DebugContext(ctx, "x", attributes...)`,
		`logger.Log(ctx, slog.LevelError, "x", "event", "xHappened")`,
		`logger.InfoContext(ctx, "x", "id", slogx.EventKey)`,
	} {
		contents := "package a\nfunc a() { " + body + " }"
		if got, _ := findUnnamedLogLines([]sourceFile{{path: "a/a.go", contents: contents}}); len(got) != 1 {
			t.Errorf("%s: got %v, want one violation", body, got)
		}
	}
	unnamed := "package a\nfunc a() { logger.Info(\"x\") }"
	for _, path := range []string{"a/a_test.go", "internal/testutil/a.go", "internal/core/rtcapi/rtcapitest/a.go"} {
		if got, _ := findUnnamedLogLines([]sourceFile{{path: path, contents: unnamed}}); len(got) != 0 {
			t.Errorf("%s: got %v, want none; the rule is the shipped code's", path, got)
		}
	}
}
