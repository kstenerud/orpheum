// SPDX-License-Identifier: AGPL-3.0-or-later

package archtest

import (
	"go/ast"
	"go/parser"
	"go/token"
	"testing"
)

// authWriters are the functions of internal/core/auth that may call the database's Write: the
// service's write, which reads what is held again once its transaction ends (D891 §2), and
// EndSignInsAfterRestore, which runs on a restored database before any service holds it.
var authWriters = map[string]bool{"write": true, "EndSignInsAfterRestore": true}

// findAuthWritesAround returns every call of a Write on something named database made outside
// authWriters: a write there would change who is asking without memory reading it again.
func findAuthWritesAround(files []sourceFile) []violation {
	var violations []violation
	for _, file := range files {
		fileSet := token.NewFileSet()
		parsed, err := parser.ParseFile(fileSet, file.path, file.contents, parser.SkipObjectResolution)
		if err != nil {
			violations = append(violations, violation{where: file.path, detail: "does not parse: " + err.Error()})
			continue
		}
		for _, declaration := range parsed.Decls {
			function, isFunction := declaration.(*ast.FuncDecl)
			if !isFunction || function.Body == nil || authWriters[function.Name.Name] {
				continue
			}
			ast.Inspect(function.Body, func(node ast.Node) bool {
				call, isCall := node.(*ast.CallExpr)
				if !isCall {
					return true
				}
				method, isMethod := call.Fun.(*ast.SelectorExpr)
				if isMethod && method.Sel.Name == "Write" && namesDatabase(method.X) {
					violations = append(violations, violation{
						where:  fileSet.Position(call.Pos()).String(),
						detail: "writes the database outside service.write; memory would not read the change (D891 §2)",
					})
				}
				return true
			})
		}
	}
	return violations
}

// namesDatabase is whether expression is database or something's database field.
func namesDatabase(expression ast.Expr) bool {
	switch named := expression.(type) {
	case *ast.Ident:
		return named.Name == "database"
	case *ast.SelectorExpr:
		return named.Sel.Name == "database"
	}
	return false
}

// TestArch_AuthWritesOnlyThroughWrite checks that every write the auth service makes goes through
// service.write, so what is held in memory reads each change at once (D891 §2).
func TestArch_AuthWritesOnlyThroughWrite(t *testing.T) {
	t.Parallel()
	var files []sourceFile
	for _, listed := range loadModulePackages(t) {
		if listed.ImportPath == modulePath+"/internal/core/auth" {
			files = readSourceFiles(t, []listedPackage{{Dir: listed.Dir, GoFiles: listed.GoFiles}})
		}
	}
	if len(files) == 0 {
		t.Fatal("go list found no source files of internal/core/auth; the rule would pass vacuously")
	}
	reportViolations(t, findAuthWritesAround(files))
}

// The rule sees a write made around service.write and passes the two allowed.
func TestFindAuthWritesAround_FlagsAWriteOutsideTheAllowedFunctions(t *testing.T) {
	t.Parallel()
	violations := findAuthWritesAround([]sourceFile{{path: "auth.go", contents: `package auth
func (service *Service) write() { service.database.Write(nil, nil) }
func EndSignInsAfterRestore(database any) { database.Write(nil, nil) }
func (service *Service) promote() { service.database.Write(nil, nil) }
`}})
	if len(violations) != 1 {
		t.Fatalf("violations = %v; want promote's write alone", violations)
	}
}
