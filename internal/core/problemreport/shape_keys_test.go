// SPDX-License-Identifier: AGPL-3.0-or-later

package problemreport

import (
	"go/ast"
	"go/parser"
	"go/printer"
	"go/token"
	"io/fs"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// moduleRoot is the repository's root, from this package's directory.
const moduleRoot = "../../.."

// moduleImportPrefix is the module's import path with its slash.
const moduleImportPrefix = "github.com/kstenerud/orpheum/"

// reviewedShape is a shape key's logger calls whose value is not a constant, each read and found to
// give a value from a closed set the code chose, and why.
type reviewedShape struct {
	why   string
	sites []string // "<file from the module's root>: <the value's expression>"
}

// reviewedShapeValues are, for each shape key, the logger calls giving it a value that is not a
// constant, reviewed. A call not here fails the test until it is read and added, or its key left off
// shapeKey. The 2026-11-19 survey's keys are listed as that survey found them; the 2026-12-01 ones
// say what closes each set.
var reviewedShapeValues = map[string]reviewedShape{
	slogx.EventKey: {why: "the relay's announcement's state, its constants (2026-11-19 survey)", sites: []string{
		"internal/relay/announce.go: state",
		// A stopped run's place: its two callers each pass a constant (2026-12-01).
		"internal/core/chunks/interest.go: event",
		// A still's outcome, one of three constants its switch sets, said again on the DEBUG line
		// naming the video (2026-12-02).
		"internal/node/agent/agent_artwork.go: event",
		// A refused folder's debug line, said beside its warning under the warning's own event: its
		// three callers each pass a constant (2026-12-07).
		"internal/node/agent/listing.go: event",
	}},
	slogx.RequestIDKey: {why: "a request's random ID (2026-11-19 survey)", sites: []string{
		"internal/platform/slogx/request.go: id",
	}},
	"action": {why: "a together or node event's action (2026-11-19 survey)", sites: []string{
		"internal/core/api/server.go: action",
		// A refused sign-in's action: each handler's own literal, passed to authError (2026-12-30).
		"internal/core/api/callers.go: action",
		"internal/core/nodes/service.go: action",
		// A scrobble's action, one of the three ScrobbleAction constants (2026-12-04).
		"internal/core/providers/trakt/scrobble.go: string(next.action)",
	}},
	"chosenEncoder": {why: "the encoder the node chose from its list (2026-11-19 survey)", sites: []string{
		"cmd/orpheum/node_encoder.go: chosen.Encoder",
		"cmd/orpheum/node_refused.go: choice.Chosen.Encoder",
		"cmd/orpheum/node_encoder.go: encoderChoice.Chosen.Encoder",
	}},
	"commandType": {why: "a node command's type (2026-11-19 survey)", sites: []string{
		"internal/node/agent/agent.go: command.Type",
	}},
	"jobKind": {why: "a job's kind (2026-11-19 survey)", sites: []string{
		"internal/core/nodes/assign.go: row.JobKind",
		"internal/core/nodes/assign.go: attempt.Kind",
		"internal/node/agent/answer.go: jobKind",
		"internal/node/agent/subtitle.go: job.jobKind",
	}},
	"kind": {why: "a job's, a note's, a choice's or a failure's kind; a player's event's is the API's enum " +
		"and a together note's is logged only when known (2026-11-19 survey)", sites: []string{
		"cmd/orpheum/metadata.go: string(running.Kind)",
		"internal/core/api/report.go: event.Kind",
		"internal/core/jobs/unknown.go: job.Kind",
		// How a started Trakt link ended: expired or failed, the two poll sets (2026-12-05).
		"internal/core/providers/trakt/links.go: ended.Kind",
		"internal/core/together/picture.go: string(choice.Kind)",
		"internal/core/together/playback.go: string(choice.Kind)",
		"internal/core/together/player_log.go: string(note.Kind)",
		"internal/core/unexpected/recorder.go: failure.Kind",
		"internal/core/unexpected/recorder.go: kind",
		"internal/platform/jobqueue/runner.go: job.Kind",
		"internal/platform/jobqueue/runner.go: runner.kind",
	}},
	"mechanism": {why: "how the node is confined (2026-11-19 survey)", sites: []string{
		"cmd/orpheum/node.go: state.Mechanism",
	}},
	"method": {why: "an HTTP or a port mapping's method (2026-11-19 survey)", sites: []string{
		"cmd/orpheum/socketkey.go: request.Method",
		"internal/core/api/errors.go: ctx.Method()",
		"internal/core/api/slow_requests.go: request.Method",
		"internal/core/portmap/portmap.go: each.Method",
	}},
	"outcome": {why: "an answer's, a match's, a rematch's or a playback's outcome (2026-11-19 survey)", sites: []string{
		"internal/core/api/chunks.go: outcome",
		"internal/core/identify/match.go: string(outcome)",
		"internal/core/identify/rescan.go: string(result.outcome)",
		"internal/core/playback/ended.go: playback.outcome",
		// A refused session's or sign-in's outcome: the outcome constants beside it (2026-12-01).
		"internal/core/api/callers.go: outcome",
		// A realm sign-in's outcome: the realmOutcome constants beside it (2026-12-01).
		"internal/core/discovery/realm.go: outcome",
		// A relayed voice call's outcome, "connected" or "failed": isKnownRelayed refuses a note
		// with any other before it is logged (D727 §5, 2026-12-15).
		"internal/core/together/voice_relayed.go: account.Outcome",
		// A scan's end: the outcome constants of complete.go (proposals-2026-12-02 E5).
		"internal/core/library/scans_records.go: ended.Outcome",
		// A restore's order carried to its end at the start: OutcomeRestored or OutcomeNotRestored,
		// which backup.end alone writes into the order (2026-12-30).
		"cmd/orpheum/main.go: restored.Outcome",
	}},
	"libraryIds": {why: "a scan's libraries, ids the code joins with commas (proposals-2026-12-02 E5)", sites: []string{
		"internal/core/library/scans_records.go: libraryIDsAttribute(taken.LibraryIDs)",
		"internal/core/library/scans_records.go: libraryIDsAttribute(ended.LibraryIDs)",
	}},
	"state": {why: "a listing's, a group's, a run's or a progress' state (2026-11-19 survey)", sites: []string{
		"internal/core/library/libraryfolders.go: listing.State",
		"internal/core/together/group.go: string(current.group.state)",
		"internal/node/agent/chunks.go: report.State",
		"internal/node/agent/progress.go: progress.State",
		"internal/node/byteserver/folders.go: answer.State",
	}},
	"code": {why: "an API error's Code, only ever its constants; a page's failure's code, which the API " +
		"refuses unless one word of at most 40 letters, digits and underscores (ClientLogEntryBody)", sites: []string{
		"internal/core/api/errors.go: failure.ErrorBody.Error.Code",
		"internal/core/api/client_problems.go: body.Code",
	}},
	"operation": {why: "the huma operation's ID, a literal in each registration", sites: []string{
		"internal/core/api/errors.go: operationID",
	}},
	"delivery": {why: "decide's Delivery, set only from its constants", sites: []string{
		"internal/core/api/playback.go: string(started.Decision.Delivery)",
	}},
	"profile": {why: "decide's Profile, set only from its constants", sites: []string{
		"internal/core/api/playback.go: string(started.Decision.Profile)",
	}},
	"notDirectReasons": {why: "decide's Reasons, appended only from its constants", sites: []string{
		"internal/core/api/playback.go: reasons",
	}},
	"networkKind": {why: "the API's enum: wifi, mobile, unknown", sites: []string{
		"internal/core/api/playback.go: input.Body.NetworkKind",
	}},
	"mediaSessionAction": {why: "the API's enum: play, pause", sites: []string{
		"internal/core/api/report_context.go: held.MediaSessionAction",
	}},
	"skippedBy": {why: "the API's enum: hole, nudge", sites: []string{
		"internal/core/api/report_context.go: held.SkippedBy",
	}},
	"soughtBy": {why: "the API's pattern: letters, a dash, lower-case letters, at most 40", sites: []string{
		"internal/core/api/report_context.go: held.SoughtBy",
	}},
	"aimedBy": {why: "a note is logged only when known, its AimedBy one of isCatchUpAimedBy's", sites: []string{
		"internal/core/together/player_log.go: note.AimedBy",
	}},
	"fromWhy": {why: "a note is logged only when known, its FromWhy one of isKnownSoundMoved's", sites: []string{
		`internal/core/together/player_log.go: cmp.Or(note.FromWhy, "none")`,
	}},
	"mediaSourceState": {why: "a note is logged only when known, its state one of isKnownDiagnosis'", sites: []string{
		"internal/core/together/player_log.go: note.MediaSourceState",
	}},
	"castState": {why: "logged only when CastState.isKnown", sites: []string{
		"internal/core/together/standing.go: string(state)",
	}},
}

// sourcePackage is one directory's shipped Go files, parsed, and the string constants it declares
// (a constant that is not a string literal maps to "").
type sourcePackage struct {
	name      string
	constants map[string]string
	files     []*ast.File
}

// shapeSite is a value given to a shape key in a logger call.
type shapeSite struct {
	key, file, value string
	line             int
	isConstant       bool
}

// isTestSupport is whether a directory holds code only tests run: its log lines are no report's.
func isTestSupport(directory string) bool {
	base := filepath.Base(directory)
	return base == "testdata" || base == "testutil" || base == "archtest" || strings.HasSuffix(base, "test")
}

// parseShippedPackages parses every shipped Go file under internal/, cmd/ and pkg/, by its
// directory from the module's root.
func parseShippedPackages(t *testing.T, fileSet *token.FileSet) map[string]*sourcePackage {
	t.Helper()
	packages := map[string]*sourcePackage{}
	for _, top := range []string{"internal", "cmd", "pkg"} {
		err := filepath.WalkDir(filepath.Join(moduleRoot, top), func(path string, entry fs.DirEntry, err error) error {
			switch {
			case err != nil:
				return err
			case entry.IsDir() && isTestSupport(path):
				return filepath.SkipDir
			case entry.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go"):
				return nil
			}
			return addShippedFile(packages, fileSet, path)
		})
		if err != nil {
			t.Fatalf("parse %s: %v", top, err)
		}
	}
	return packages
}

// addShippedFile parses the file at path into its directory's package in packages.
func addShippedFile(packages map[string]*sourcePackage, fileSet *token.FileSet, path string) error {
	parsed, err := parser.ParseFile(fileSet, path, nil, parser.SkipObjectResolution)
	if err != nil {
		return err
	}
	directory, err := filepath.Rel(moduleRoot, filepath.Dir(path))
	if err != nil {
		return err
	}
	found := packages[directory]
	if found == nil {
		found = &sourcePackage{name: parsed.Name.Name, constants: map[string]string{}}
		packages[directory] = found
	}
	found.files = append(found.files, parsed)
	for _, declaration := range parsed.Decls {
		if general, isGeneral := declaration.(*ast.GenDecl); isGeneral && general.Tok == token.CONST {
			addStringConstants(found.constants, general)
		}
	}
	return nil
}

// addStringConstants adds a const declaration's constants to constants, each a string literal's
// value or "".
func addStringConstants(constants map[string]string, declaration *ast.GenDecl) {
	for _, spec := range declaration.Specs {
		values, isValues := spec.(*ast.ValueSpec)
		if !isValues {
			continue
		}
		for index, name := range values.Names {
			constants[name.Name] = ""
			if index < len(values.Values) {
				constants[name.Name] = stringLiteral(values.Values[index])
			}
		}
	}
}

// stringLiteral is the value of a string literal, or "" for any other expression.
func stringLiteral(expression ast.Expr) string {
	literal, isLiteral := expression.(*ast.BasicLit)
	if !isLiteral || literal.Kind != token.STRING {
		return ""
	}
	value, err := strconv.Unquote(literal.Value)
	if err != nil {
		return ""
	}
	return value
}

// shapeSites finds every value given to a shape key: in any argument list or composite literal, an
// expression after a constant string that is a shape key, as slog.String(key, value) and
// logger.Info(message, key, value) both give it.
func shapeSites(t *testing.T) []shapeSite {
	t.Helper()
	fileSet := token.NewFileSet()
	packages := parseShippedPackages(t, fileSet)
	var sites []shapeSite
	for _, found := range packages {
		for _, file := range found.files {
			constantOf := constantResolver(packages, found, file)
			ast.Inspect(file, func(node ast.Node) bool {
				switch each := node.(type) {
				case *ast.CallExpr:
					sites = append(sites, listShapeSites(t, fileSet, constantOf, each.Args)...)
				case *ast.CompositeLit:
					sites = append(sites, listShapeSites(t, fileSet, constantOf, each.Elts)...)
				}
				return true
			})
		}
	}
	return sites
}

// listShapeSites is the values in an argument list or composite literal's elements that follow a
// constant shape key.
func listShapeSites(
	t *testing.T, fileSet *token.FileSet, constantOf func(ast.Expr) (string, bool), list []ast.Expr,
) []shapeSite {
	t.Helper()
	var sites []shapeSite
	for index := 0; index+1 < len(list); index++ {
		key, isConstant := constantOf(list[index])
		if !isConstant || !shapeKey(key) {
			continue
		}
		var value strings.Builder
		if err := printer.Fprint(&value, fileSet, list[index+1]); err != nil {
			t.Fatal(err)
		}
		position := fileSet.Position(list[index].Pos())
		where, err := filepath.Rel(moduleRoot, position.Filename)
		if err != nil {
			t.Fatal(err)
		}
		_, isConstantValue := constantOf(list[index+1])
		sites = append(sites, shapeSite{
			key: key, file: filepath.ToSlash(where), line: position.Line,
			value: value.String(), isConstant: isConstantValue,
		})
	}
	return sites
}

// constantResolver says whether an expression in file is a constant string, and which: a literal, a
// constant of its package or of a module package it imports, or string() of one.
func constantResolver(
	packages map[string]*sourcePackage, own *sourcePackage, file *ast.File,
) func(ast.Expr) (string, bool) {
	imported := map[string]*sourcePackage{}
	for _, each := range file.Imports {
		path := stringLiteral(each.Path)
		target := packages[strings.TrimPrefix(path, moduleImportPrefix)]
		if !strings.HasPrefix(path, moduleImportPrefix) || target == nil {
			continue
		}
		name := target.name
		if each.Name != nil {
			name = each.Name.Name
		}
		imported[name] = target
	}
	var constantOf func(ast.Expr) (string, bool)
	constantOf = func(expression ast.Expr) (string, bool) {
		switch each := expression.(type) {
		case *ast.BasicLit:
			if each.Kind == token.STRING {
				value, err := strconv.Unquote(each.Value)
				return value, err == nil
			}
		case *ast.Ident:
			value, isConstant := own.constants[each.Name]
			return value, isConstant
		case *ast.SelectorExpr:
			if from, isIdent := each.X.(*ast.Ident); isIdent && imported[from.Name] != nil {
				value, isConstant := imported[from.Name].constants[each.Sel.Name]
				return value, isConstant
			}
		case *ast.CallExpr:
			if function, isIdent := each.Fun.(*ast.Ident); isIdent && function.Name == "string" && len(each.Args) == 1 {
				return constantOf(each.Args[0])
			}
		}
		return "", false
	}
	return constantOf
}

// TestShapeKeys_EveryLoggerCallGivesThemAValueTheCodeChose holds shapeKey's promise: a shape key's
// value, kept as logged in the shareable report, is a constant, or a value a reviewed logger call
// gives from a closed set (reviewedShapeValues). A new call giving one a variable fails until it is
// read; a reviewed call no longer found fails too, so the list says only what is.
func TestShapeKeys_EveryLoggerCallGivesThemAValueTheCodeChose(t *testing.T) {
	t.Parallel()
	sites := shapeSites(t)
	if len(sites) < 100 {
		t.Fatalf("found %d logger calls with a shape key; the scan has stopped seeing them", len(sites))
	}
	seen := map[string]bool{}
	for _, site := range sites {
		if site.isConstant {
			continue
		}
		reviewed := site.file + ": " + site.value
		seen[site.key+"\x00"+reviewed] = true
		if !slices.Contains(reviewedShapeValues[site.key].sites, reviewed) {
			t.Errorf("%s:%d gives the shape key %q the value %s, which no one has read: if it comes "+
				"only from a closed set the code chose, add %q to reviewedShapeValues with why; else "+
				"log it under another key", site.file, site.line, site.key, site.value, reviewed)
		}
	}
	for key, reviewed := range reviewedShapeValues {
		if !shapeKey(key) {
			t.Errorf("reviewedShapeValues lists %q, which is no shape key", key)
		}
		for _, each := range reviewed.sites {
			if !seen[key+"\x00"+each] {
				t.Errorf("reviewedShapeValues lists %q under %q, which no logger call gives it now", each, key)
			}
		}
	}
}
