// SPDX-License-Identifier: AGPL-3.0-or-later

package archtest

import (
	"go/ast"
	"go/parser"
	"go/token"
	"reflect"
	"regexp"
	"strconv"
	"strings"
	"testing"
)

// wireNameReason is the comment that lets a field's JSON name differ from its Go name: another
// program's format, or a field kept for an old reader, said beside it (naming.md §1).
const wireNameReason = "Wire name:"

// olderNameReason is the comment that lets a field keep a name the standard replaced: a reader
// taking an older file's key once, removed after one release (D783 §7).
const olderNameReason = "Older name:"

// wireNamesLeftOut are the module's trees the naming gates leave out, each with why: a tree whose
// JSON is another program's format keeps that program's names (naming.md §1).
var wireNamesLeftOut = map[string]string{
	publicPath: "the discovery's protocol, which the separately deployed Connect service shares; " +
		"its names move with Connect's (D783 §4)",
	modulePath + "/internal/core/providers": "the catalogues' and services' own formats " +
		"(TMDB, Trakt, OpenSubtitles, …)",
	modulePath + "/internal/node/probe": "ffprobe's output",
}

// wireField is one struct field with a JSON name, as the naming gates read it.
type wireField struct {
	where    string
	goName   string
	jsonName string
	doc      string
	typ      ast.Expr
	comments string
}

// wireFieldsOf returns every named struct field in a file that has a JSON name.
func wireFieldsOf(fileSet *token.FileSet, parsed *ast.File) []wireField {
	var fields []wireField
	ast.Inspect(parsed, func(node ast.Node) bool {
		structType, isStruct := node.(*ast.StructType)
		if !isStruct {
			return true
		}
		for _, field := range structType.Fields.List {
			if field.Tag == nil || len(field.Names) == 0 {
				continue
			}
			tagText, err := strconv.Unquote(field.Tag.Value)
			if err != nil {
				continue
			}
			tag := reflect.StructTag(tagText)
			jsonName, _, _ := strings.Cut(tag.Get("json"), ",")
			if jsonName == "" || jsonName == "-" {
				continue
			}
			fields = append(fields, wireField{
				where:    fileSet.Position(field.Pos()).String(),
				goName:   field.Names[0].Name,
				jsonName: jsonName,
				doc:      tag.Get("doc"),
				typ:      field.Type,
				comments: field.Doc.Text() + field.Comment.Text(),
			})
		}
		return true
	})
	return fields
}

// wireFieldsIn returns the fields with a JSON name in files, and a violation for a file that does
// not parse.
func wireFieldsIn(files []sourceFile) ([]wireField, []violation) {
	var fields []wireField
	var violations []violation
	for _, file := range files {
		fileSet := token.NewFileSet()
		mode := parser.ParseComments | parser.SkipObjectResolution
		parsed, err := parser.ParseFile(fileSet, file.path, file.contents, mode)
		if err != nil {
			violations = append(violations, violation{where: file.path, detail: "does not parse: " + err.Error()})
			continue
		}
		fields = append(fields, wireFieldsOf(fileSet, parsed)...)
	}
	return fields, violations
}

// typeName spells a field's type as its source does, `*int64` or `time.Time`.
func typeName(expression ast.Expr) string {
	switch typed := expression.(type) {
	case *ast.Ident:
		return typed.Name
	case *ast.StarExpr:
		return "*" + typeName(typed.X)
	case *ast.ArrayType:
		return "[]" + typeName(typed.Elt)
	case *ast.SelectorExpr:
		return typeName(typed.X) + "." + typed.Sel.Name
	}
	return ""
}

// numberTypes are the Go types a quantity on the wire is held in.
var numberTypes = regexp.MustCompile(`^\*?(u?int(8|16|32|64)?|float(32|64))$`)

// findMisnamedWireFields returns each field whose JSON name is not its Go name in another case,
// unless a comment beside it gives the reason (naming.md §1, D783 §6).
func findMisnamedWireFields(fields []wireField) []violation {
	var violations []violation
	for _, field := range fields {
		if !strings.EqualFold(field.goName, field.jsonName) && !strings.Contains(field.comments, wireNameReason) {
			violations = append(violations, violation{where: field.where, detail: "Go field " + field.goName +
				" is " + strconv.Quote(field.jsonName) + " in JSON; one stem on both sides, or a comment `" +
				wireNameReason + " <why>` (naming.md §1)"})
		}
	}
	return violations
}

// bareInstant is a JSON name for an instant that says neither what happened then nor its unit:
// `at`, `since`, `offlineSince`.
var bareInstant = regexp.MustCompile(`^(at|atMs|since|sinceMs|when)$|Since(Ms)?$`)

// findMisnamedWireInstants returns each integer whose JSON name ends `At`, which an instant's
// `…AtMs` replaces, each one named only `at` or `…since` (bareInstant), and each `time.Time` with
// a JSON name, an instant as a string;
// a field marked olderNameReason, read once, passes (naming.md §3, D783 §2, §7).
func findMisnamedWireInstants(fields []wireField) []violation {
	var violations []violation
	for _, field := range fields {
		spelled := typeName(field.typ)
		switch {
		case strings.Contains(field.comments, olderNameReason):
		case spelled == "time.Time" || spelled == "*time.Time":
			violations = append(violations, violation{where: field.where, detail: strconv.Quote(field.jsonName) +
				" is a time.Time in JSON, an instant as a string; " +
				"an instant on the wire is an integer …AtMs (naming.md §3)"})
		case numberTypes.MatchString(spelled) && strings.HasSuffix(field.jsonName, "At"):
			violations = append(violations, violation{where: field.where, detail: strconv.Quote(field.jsonName) +
				" is an instant without its unit; it is " + strconv.Quote(field.jsonName+"Ms") +
				" (naming.md §3, D783 §2)"})
		case numberTypes.MatchString(spelled) && bareInstant.MatchString(field.jsonName):
			violations = append(violations, violation{where: field.where, detail: strconv.Quote(field.jsonName) +
				" is an instant that says neither what happened then nor its unit; it is <what happened>AtMs " +
				"(naming.md §0, §3)"})
		}
	}
	return violations
}

// unitRule is a unit a field's `doc:` tag can name, and the name a field holding it must carry.
type unitRule struct {
	said   *regexp.Regexp
	named  *regexp.Regexp
	suffix string
}

// unitRules are naming.md §3's units as a doc tag says them, and the names that carry each; a
// value takes the unit it is realistically worked in (D784), so each is allowed.
var unitRules = []unitRule{
	{regexp.MustCompile(`(?i)\bmilliseconds?\b|\bms\b`), regexp.MustCompile(`Ms([A-Z]|$)`), "Ms"},
	{regexp.MustCompile(`(?i)(^|[^i])\bseconds?\b`), regexp.MustCompile(`(Seconds|Ms)([A-Z]|$)`), "Seconds"},
	{
		regexp.MustCompile(`(?i)\bkbps\b|\bkilobits?\b|\bbits per second\b|\bbit/s\b`),
		regexp.MustCompile(`(Kbps|BitsPerSecond)([A-Z]|$)`), "Kbps",
	},
	{
		regexp.MustCompile(`(?i)\bmbps\b|\bmegabits?\b|\bmbit/s\b`),
		regexp.MustCompile(`Mbps([A-Z]|$)`), "Mbps",
	},
	{regexp.MustCompile(`(?i)\bbytes\b`), regexp.MustCompile(`Bytes([A-Z]|$)`), "Bytes"},
	{regexp.MustCompile(`\bGiB\b|(?i)\bgibibytes?\b`), regexp.MustCompile(`Gib([A-Z]|$)`), "Gib"},
	{regexp.MustCompile(`(?i)\bpercent\b`), regexp.MustCompile(`Percent([A-Z]|$)`), "Percent"},
}

// findUnitsOnlyInDoc returns each number whose `doc:` tag names a unit its JSON name does not carry
// (naming.md §3, D783 §6).
func findUnitsOnlyInDoc(fields []wireField) []violation {
	var violations []violation
	for _, field := range fields {
		if !numberTypes.MatchString(typeName(field.typ)) {
			continue
		}
		for _, rule := range unitRules {
			if rule.said.MatchString(field.doc) && !rule.named.MatchString(field.jsonName) {
				violations = append(violations, violation{where: field.where, detail: strconv.Quote(field.jsonName) +
					"'s doc names its unit and its name does not; it ends " + rule.suffix + " (naming.md §3)"})
				break
			}
		}
	}
	return violations
}

// loadWireFields reads every field with a JSON name in the module's non-test Go, less
// wireNamesLeftOut's trees.
func loadWireFields(t *testing.T) []wireField {
	t.Helper()
	var covered []listedPackage
	for _, listed := range loadModulePackages(t) {
		isLeftOut := false
		for root := range wireNamesLeftOut {
			isLeftOut = isLeftOut || isUnder(listed.ImportPath, root)
		}
		if !isLeftOut {
			covered = append(covered, listedPackage{Dir: listed.Dir, GoFiles: listed.GoFiles})
		}
	}
	fields, violations := wireFieldsIn(readSourceFiles(t, covered))
	reportViolations(t, violations)
	if len(fields) == 0 {
		t.Fatal("found no field with a JSON name; the rule would pass by checking nothing")
	}
	return fields
}

// TestArch_WireFieldsKeepTheirGoName checks that a field's JSON name is its Go name in another
// case, or carries the reason it is not (naming.md §1, D783 §6).
func TestArch_WireFieldsKeepTheirGoName(t *testing.T) {
	t.Parallel()
	reportViolations(t, findMisnamedWireFields(loadWireFields(t)))
}

// TestArch_WireInstantsAreAtMs checks that an instant in JSON is an integer named `…AtMs`, never
// `…At` and never a time.Time's string (naming.md §3, D783 §2, §6).
func TestArch_WireInstantsAreAtMs(t *testing.T) {
	t.Parallel()
	reportViolations(t, findMisnamedWireInstants(loadWireFields(t)))
}

// TestArch_WireUnitsAreInTheirNames checks that a number whose doc names its unit carries the unit
// in its JSON name (naming.md §3, D783 §6).
func TestArch_WireUnitsAreInTheirNames(t *testing.T) {
	t.Parallel()
	reportViolations(t, findUnitsOnlyInDoc(loadWireFields(t)))
}

// The naming gates' checkers, seen to fail on input that breaks them (D190 §3).
func TestWireNameCheckers_FindEachBrokenField(t *testing.T) {
	t.Parallel()
	source := sourceFile{path: "a.go", contents: "package a\n\nimport \"time\"\n\ntype A struct {\n" +
		"\tLibraryID int64 `json:\"libraryId\"`\n" +
		"\tSizeBytes int64 `json:\"size\"`\n" +
		"\t// Wire name: ffprobe's key.\n\tBitRate int64 `json:\"bit_rate\"`\n" +
		"\tCreatedAt int64 `json:\"createdAt\" doc:\"Unix milliseconds\"`\n" +
		"\tCreatedAtMs int64 `json:\"createdAtMs\" doc:\"Unix milliseconds\"`\n" +
		"\tExpiresAt time.Time `json:\"expiresAt\"`\n" +
		"\tStartAt int64 `json:\"startAt\" doc:\"the rate it starts at, in kbps\"`\n" +
		"\tWaitSeconds int `json:\"waitSeconds\" doc:\"how many seconds\"`\n" +
		"\tName string `json:\"name\" doc:\"the bytes a person typed\"`\n" +
		"\tAt int64 `json:\"at\"`\n" +
		"\tOfflineSince int64 `json:\"offlineSince\"`\n" +
		"\t// Older name: read once.\n\tPairedAt int64 `json:\"pairedAt\"`\n" +
		"\tSkipped int `json:\"-\"`\n}\n"}
	fields, problems := wireFieldsIn([]sourceFile{source})
	if len(problems) != 0 || len(fields) != 12 {
		t.Fatalf("read %d fields and %v from a file of twelve with a JSON name", len(fields), problems)
	}
	if got := findMisnamedWireFields(fields); len(got) != 1 {
		t.Errorf("found %d misnamed fields where one (size) is, want 1: %v", len(got), got)
	}
	if got := findMisnamedWireInstants(fields); len(got) != 5 {
		t.Errorf("found %d misnamed instants where five (createdAt, expiresAt, startAt, at, offlineSince) are, "+
			"want 5: %v", len(got), got)
	}
	if got := findUnitsOnlyInDoc(fields); len(got) != 2 {
		t.Errorf("found %d units only in a doc where two (createdAt, startAt) are, want 2: %v", len(got), got)
	}
}
