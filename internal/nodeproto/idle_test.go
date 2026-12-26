// SPDX-License-Identifier: AGPL-3.0-or-later

package nodeproto

import (
	"go/ast"
	"io/fs"
	"path/filepath"
	"strings"
	"testing"
)

// The one list of idle work is a trickplay run, a look at a picture's pixels and a probe read again
// (D868 §3); a play's sample of
// its fields at one place and every other kind of work are not on it (D721, D739, D741 §1).
func TestRunsIdle_IsATrickplayRunAndALookAtThePixels(t *testing.T) {
	t.Parallel()
	for _, each := range []struct {
		what string
		work Work
		want bool
	}{
		{"a trickplay run", Work{Type: CommandMakeTrickplay, MakeTrickplay: &MakeTrickplay{}}, true},
		{
			"a look at the pixels",
			Work{Type: CommandSampleFields, SampleFields: &SampleFields{LooksAtPixels: true}},
			true,
		},
		{"a probe read again", Work{Type: CommandReadProbe, ReadProbe: &ReadProbe{}}, true},
		{"a play's sample of its fields", Work{Type: CommandSampleFields, SampleFields: &SampleFields{}}, false},
		{"a read-through", Work{Type: CommandReadThrough, ReadThrough: &ReadThrough{}}, false},
		{"a run of chunks", Work{Type: CommandMakeChunks, MakeChunks: &MakeChunks{}}, false},
		{"a listing", Work{Type: CommandList, List: &List{}}, false},
	} {
		if got := each.work.RunsIdle(); got != each.want {
			t.Errorf("%s runs idle = %t, want %t", each.what, got, each.want)
		}
	}
}

// The core's tiers, the node's work list and the makers that start the idle runs read the one list of
// idle work, so a maker moved out of the idle class leaves it on both sides at once, never on one
// (AGENTS.md rule 11): each package calls RunsIdle, and no package of the core or the node declares a
// list of its own, a name with RunsIdle in it.
func TestRunsIdle_TheCoreTheWorkListAndTheMakersReadTheOneList(t *testing.T) {
	t.Parallel()
	for _, dir := range []string{"../core/nodes", "../node/agent", "../node/trickplay", "../node/probe"} {
		readsList := false
		for _, file := range parsedSources(t, dir) {
			ast.Inspect(file, func(node ast.Node) bool {
				call, isCall := node.(*ast.CallExpr)
				if !isCall {
					return true
				}
				if selector, isSelector := call.Fun.(*ast.SelectorExpr); isSelector && selector.Sel.Name == "RunsIdle" {
					readsList = true
				}
				return true
			})
		}
		if !readsList {
			t.Errorf("%s does not call RunsIdle: which work is idle would be a copy of the list", dir)
		}
	}
	for _, root := range []string{"../core", "../node"} {
		for _, name := range idleListsDeclaredUnder(t, root) {
			t.Errorf("%s declares %s: a list of idle work beside nodeproto's RunsIdle", root, name)
		}
	}
}

// idleListsDeclaredUnder are the names with RunsIdle in them that the Go files under root declare,
// their tests left out.
func idleListsDeclaredUnder(t *testing.T, root string) []string {
	t.Helper()
	var names []string
	err := filepath.WalkDir(root, func(path string, entry fs.DirEntry, err error) error {
		if err != nil || !entry.IsDir() || !hasGoSources(t, path) {
			return err
		}
		for _, file := range parsedSources(t, path) {
			ast.Inspect(file, func(node ast.Node) bool {
				for _, name := range declaredNames(node) {
					if strings.Contains(strings.ToLower(name.Name), "runsidle") {
						names = append(names, path+": "+name.Name)
					}
				}
				return true
			})
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return names
}

// declaredNames are the names a node declares: a constant's or a variable's, a function's or a
// method's, or a field's.
func declaredNames(node ast.Node) []*ast.Ident {
	switch declared := node.(type) {
	case *ast.ValueSpec:
		return declared.Names
	case *ast.FuncDecl:
		return []*ast.Ident{declared.Name}
	case *ast.Field:
		return declared.Names
	}
	return nil
}

// hasGoSources is whether dir holds a Go file that is not a test.
func hasGoSources(t *testing.T, dir string) bool {
	t.Helper()
	matches, err := filepath.Glob(filepath.Join(dir, "*.go"))
	if err != nil {
		t.Fatal(err)
	}
	for _, match := range matches {
		if !strings.HasSuffix(match, "_test.go") {
			return true
		}
	}
	return false
}
