// SPDX-License-Identifier: AGPL-3.0-or-later

package archtest

import (
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// secretsPath is the package that keeps secret.key and seals values under it.
const secretsPath = corePath + "/secrets"

// boundSealers are the methods that seal a value for its own row under secret.key (secrets'
// SealBound and the providers' SealBoundValue), which a rotation of the key must re-seal.
var boundSealers = map[string]bool{"SealBound": true, "SealBoundValue": true}

// findUnrotatedSealers returns every package among files that seals a value for its row under
// secret.key with no table of its own (a type with a BoundValues method) among rotated, the tables
// cmd/orpheum's sealedKeyFile names: a rotation would leave that package's values under the old key,
// which no longer opens them once it is replaced.
func findUnrotatedSealers(files []sourceFile, rotated map[string]bool) []violation {
	sealing, tables := map[string]string{}, map[string][]string{}
	for _, file := range files {
		parsed, err := parser.ParseFile(token.NewFileSet(), file.path, file.contents, parser.SkipObjectResolution)
		if err != nil {
			return []violation{{where: file.path, detail: "does not parse: " + err.Error()}}
		}
		name := parsed.Name.Name
		ast.Inspect(parsed, func(node ast.Node) bool {
			if call, isCall := node.(*ast.CallExpr); isCall && boundSealers[calledName(call)] {
				sealing[name] = file.path
			}
			return true
		})
		for _, declaration := range parsed.Decls {
			if method, isMethod := declaration.(*ast.FuncDecl); isMethod && method.Recv != nil &&
				method.Name.Name == "BoundValues" {
				tables[name] = append(tables[name], name+"."+receiverTypeName(method))
			}
		}
	}
	var violations []violation
	for name, where := range sealing {
		if !containsAny(rotated, tables[name]) {
			violations = append(violations, violation{
				where: where,
				detail: "package " + name + " seals values under secret.key, and no table of its in " +
					"cmd/orpheum's sealedKeyFile re-seals them: give it a secrets.BoundTable and name it there",
			})
		}
	}
	return violations
}

// receiverTypeName is the name of a method's receiver's type, a pointer's or a value's.
func receiverTypeName(method *ast.FuncDecl) string {
	receiver := method.Recv.List[0].Type
	if star, isStar := receiver.(*ast.StarExpr); isStar {
		receiver = star.X
	}
	if ident, isIdent := receiver.(*ast.Ident); isIdent {
		return ident.Name
	}
	return ""
}

func containsAny(set map[string]bool, names []string) bool {
	for _, name := range names {
		if set[name] {
			return true
		}
	}
	return false
}

// rotatedTables are the tables sealedKeyFile names, each "<package>.<type>" as its composite
// literal writes it; secrets' own KeyFile is none.
func rotatedTables(source string) (map[string]bool, error) {
	parsed, err := parser.ParseFile(token.NewFileSet(), "serve.go", source, parser.SkipObjectResolution)
	if err != nil {
		return nil, err
	}
	tables := map[string]bool{}
	for _, declaration := range parsed.Decls {
		function, isFunction := declaration.(*ast.FuncDecl)
		if !isFunction || function.Name.Name != "sealedKeyFile" || function.Body == nil {
			continue
		}
		ast.Inspect(function.Body, func(node ast.Node) bool {
			literal, isLiteral := node.(*ast.CompositeLit)
			if !isLiteral {
				return true
			}
			if selector, isSelector := literal.Type.(*ast.SelectorExpr); isSelector {
				if pkg, isIdent := selector.X.(*ast.Ident); isIdent && pkg.Name != "secrets" {
					tables[pkg.Name+"."+selector.Sel.Name] = true
				}
			}
			return true
		})
	}
	return tables, nil
}

// Every package that seals a value for its row under secret.key has its table in sealedKeyFile, so
// `orpheum secrets rotate` re-seals every value, and none is left under a key that is then replaced.
func TestArch_EveryValueSealedUnderTheKeyIsRotated(t *testing.T) {
	t.Parallel()
	var sources []listedPackage
	var serve string
	for _, listed := range loadModulePackages(t) {
		if listed.ImportPath == secretsPath {
			continue
		}
		sources = append(sources, listedPackage{Dir: listed.Dir, GoFiles: listed.GoFiles})
		if listed.ImportPath == cmdPath {
			contents, err := os.ReadFile(filepath.Join(listed.Dir, "serve.go"))
			if err != nil {
				t.Fatal(err)
			}
			serve = string(contents)
		}
	}
	rotated, err := rotatedTables(serve)
	if err != nil {
		t.Fatal(err)
	}
	if len(rotated) == 0 {
		t.Fatalf("sealedKeyFile names the tables %v; the rule would pass vacuously", rotated)
	}
	files := readSourceFiles(t, sources)
	sealers := 0
	for _, file := range files {
		sealers += strings.Count(file.contents, ".SealBound(") + strings.Count(file.contents, ".SealBoundValue(")
	}
	if sealers < 2 {
		t.Fatalf("%d calls seal a value for its row; the rule would pass vacuously", sealers)
	}
	reportViolations(t, findUnrotatedSealers(files, rotated))
}

// The rule's own check: a package that seals with its table named passes; one whose table is not
// named, and one with no table, are found.
func TestEveryValueSealedUnderTheKeyIsRotated_FindsATableLeftOut(t *testing.T) {
	t.Parallel()
	named := sourceFile{path: "auth.go", contents: `package auth

type SealedLinks struct{}

func (SealedLinks) BoundValues() {}

func keep(sealer Sealer) { sealer.SealBound("grant:1", "link") }
`}
	unnamed := sourceFile{path: "plex.go", contents: `package plex

type SealedTokens struct{}

func (*SealedTokens) BoundValues() {}

func keep(sealer Sealer) { sealer.SealBoundValue("user:1", token) }
`}
	tableless := sourceFile{path: "jellyfin.go", contents: `package jellyfin

func keep(sealer Sealer) { sealer.SealBound("user:1", token) }
`}
	rotated, err := rotatedTables(`package main

func sealedKeyFile() secrets.KeyFile {
	return secrets.KeyFile{Tables: []secrets.BoundTable{auth.SealedLinks{}}}
}
`)
	if err != nil {
		t.Fatal(err)
	}
	found := findUnrotatedSealers([]sourceFile{named, unnamed, tableless}, rotated)
	details := ""
	for _, each := range found {
		details += each.detail + "\n"
	}
	if len(found) != 2 || !strings.Contains(details, "package plex") || !strings.Contains(details, "package jellyfin") {
		t.Errorf("found %v; want plex and jellyfin alone", found)
	}
}
