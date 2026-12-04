// SPDX-License-Identifier: AGPL-3.0-or-later

package proof_test

import (
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// keyReaders are the packages that may read a core's key as Ed25519 bytes: proof, which parses every
// key and holds the one check, and identity, which makes the core's own (D617 §3).
var keyReaders = []string{"discovery/proof", "internal/core/identity"}

// No package but proof and identity calls ed25519.Verify, names Ed25519's key size or compares a
// key's length to 32, so a core's key is parsed and checked in one place, and admitting an algorithm
// is a change to proof alone (D617 §3). The scan is of the module's Go, its tests aside.
func TestArch_OnlyProofReadsACoresKey(t *testing.T) {
	t.Parallel()
	if _, err := os.Stat(filepath.Join(moduleRoot, "go.mod")); err != nil {
		t.Fatalf("the module's root is not %s: %v", moduleRoot, err)
	}
	files := token.NewFileSet()
	for _, top := range []string{"cmd", "internal", "discovery", "pkg"} {
		scan := func(path string, entry fs.DirEntry, err error) error {
			if err != nil {
				return err
			}
			return scanForKeyReads(t, files, path, entry)
		}
		if err := filepath.WalkDir(filepath.Join(moduleRoot, top), scan); err != nil {
			t.Fatal(err)
		}
	}
}

// moduleRoot is the module's root, from this package's directory, where its tests run.
const moduleRoot = "../.."

// scanForKeyReads fails t for each key read in the file at path, and skips a key reader's directory.
func scanForKeyReads(t *testing.T, files *token.FileSet, path string, entry fs.DirEntry) error {
	t.Helper()
	relative, err := filepath.Rel(moduleRoot, path)
	if err != nil {
		return err
	}
	if entry.IsDir() {
		if slices.Contains(keyReaders, filepath.ToSlash(relative)) || entry.Name() == "testdata" {
			return filepath.SkipDir
		}
		return nil
	}
	if !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
		return nil
	}
	parsed, err := parser.ParseFile(files, path, nil, 0)
	if err != nil {
		return err
	}
	for _, found := range keyReadsIn(parsed) {
		t.Errorf("%s:%d reads a core's key as Ed25519 (%s); parse it with proof.ParseKey and check "+
			"with proof's verifiers", relative, files.Position(found.Pos()).Line, found.what)
	}
	return nil
}

// keyRead is one place a file reads a key as Ed25519, and what it does.
type keyRead struct {
	ast.Node
	what string
}

// keyReadsIn is every call of ed25519.Verify, use of ed25519.PublicKeySize, and comparison of a
// key's length to 32 in file.
func keyReadsIn(file *ast.File) []keyRead {
	var found []keyRead
	ast.Inspect(file, func(node ast.Node) bool {
		switch node := node.(type) {
		case *ast.SelectorExpr:
			if name, isName := node.X.(*ast.Ident); isName && name.Name == "ed25519" &&
				(node.Sel.Name == "Verify" || node.Sel.Name == "PublicKeySize") {
				found = append(found, keyRead{node, "ed25519." + node.Sel.Name})
			}
		case *ast.BinaryExpr:
			if isKeyLength(node.X) && isThirtyTwo(node.Y) || isKeyLength(node.Y) && isThirtyTwo(node.X) {
				found = append(found, keyRead{node, "a key's length against 32"})
			}
		}
		return true
	})
	return found
}

// isKeyLength is whether expression is len(x), x's name or field naming a key.
func isKeyLength(expression ast.Expr) bool {
	call, isCall := expression.(*ast.CallExpr)
	if !isCall || len(call.Args) != 1 {
		return false
	}
	if function, isName := call.Fun.(*ast.Ident); !isName || function.Name != "len" {
		return false
	}
	var name string
	switch argument := call.Args[0].(type) {
	case *ast.Ident:
		name = argument.Name
	case *ast.SelectorExpr:
		name = argument.Sel.Name
	default:
		return false
	}
	return strings.Contains(strings.ToLower(name), "key")
}

func isThirtyTwo(expression ast.Expr) bool {
	literal, isLiteral := expression.(*ast.BasicLit)
	return isLiteral && literal.Kind == token.INT && literal.Value == "32"
}
