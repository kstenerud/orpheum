// SPDX-License-Identifier: AGPL-3.0-or-later

package archtest

import (
	"go/ast"
	"go/parser"
	"go/token"
	"path/filepath"
	"strings"
	"testing"
)

// eventPublishers names, for each topic of internal/core/events, the one package that publishes it
// (D621 §4): a listener reading who tells a topic finds one place.
var eventPublishers = map[string]string{
	"CastEnded":     "internal/core/together",
	"SessionsEnded": "internal/core/auth",
}

// findStrayEventPublishers returns every production file outside a topic's publisher that makes the
// topic's value (events.<Topic>{...}) or publishes to a field or variable of the topic's name
// (<x>.<Topic>.Publish, <x>.<topic>.Publish): the two ways a package can tell a topic. Test files
// are exempt, as a test publishes to check a listener; internal/core/events, which declares the
// topics, is exempt too.
func findStrayEventPublishers(files []sourceFile) []violation {
	var violations []violation
	for _, file := range files {
		if strings.HasSuffix(file.path, "_test.go") ||
			strings.Contains(filepath.ToSlash(file.path), "/internal/core/events/") {
			continue
		}
		fileSet := token.NewFileSet()
		parsed, err := parser.ParseFile(fileSet, file.path, file.contents, parser.SkipObjectResolution)
		if err != nil {
			violations = append(violations, violation{where: file.path, detail: "does not parse: " + err.Error()})
			continue
		}
		directory := filepath.ToSlash(filepath.Dir(file.path))
		ast.Inspect(parsed, func(node ast.Node) bool {
			topic, found := toldTopic(node)
			if !found {
				return true
			}
			publisher, isTopic := eventPublishers[topic]
			if isTopic && !strings.HasSuffix(directory, "/"+publisher) {
				violations = append(violations, violation{
					where:  fileSet.Position(node.Pos()).String(),
					detail: "tells the " + topic + " topic, which " + publisher + " alone publishes (D621 §4)",
				})
			}
			return true
		})
	}
	return violations
}

// toldTopic is the topic node tells, if it is a topic's value made (events.T{...}) or a publish to a
// selector named for a topic (x.T.Publish or x.t.Publish, the field's name in either case).
func toldTopic(node ast.Node) (string, bool) {
	switch typed := node.(type) {
	case *ast.CompositeLit:
		selector, isSelector := typed.Type.(*ast.SelectorExpr)
		if !isSelector {
			return "", false
		}
		owner, isIdent := selector.X.(*ast.Ident)
		if isIdent && owner.Name == "events" {
			return selector.Sel.Name, true
		}
	case *ast.CallExpr:
		publish, isSelector := typed.Fun.(*ast.SelectorExpr)
		if !isSelector || publish.Sel.Name != "Publish" {
			return "", false
		}
		var name string
		switch topic := publish.X.(type) {
		case *ast.SelectorExpr:
			name = topic.Sel.Name
		case *ast.Ident:
			name = topic.Name
		default:
			return "", false
		}
		if name == "" {
			return "", false
		}
		return strings.ToUpper(name[:1]) + name[1:], true
	}
	return "", false
}

// TestArch_EachEventTopicHasOnePublisher checks every production file of the module: a topic of
// internal/core/events is told by the one package eventPublishers names, so its listeners, wired at
// assembly, hear one source (D621 §4).
func TestArch_EachEventTopicHasOnePublisher(t *testing.T) {
	t.Parallel()
	files := readSourceFiles(t, loadModulePackages(t))
	published := 0
	for _, file := range files {
		for topic, publisher := range eventPublishers {
			if strings.HasSuffix(filepath.ToSlash(filepath.Dir(file.path)), "/"+publisher) &&
				strings.Contains(file.contents, "events."+topic+"{") {
				published++
			}
		}
	}
	if published == 0 {
		t.Fatal("found no publisher of any topic; the rule would pass vacuously")
	}
	reportViolations(t, findStrayEventPublishers(files))
}

func TestFindStrayEventPublishers_CatchesAnotherPackagesPublishAndPassesThePublishersOwn(t *testing.T) {
	t.Parallel()
	const stray = `package api

func f(bus *events.Bus) {
	bus.SessionsEnded.Publish(ctx, events.SessionsEnded{UserID: 1})
}
`
	got := findStrayEventPublishers([]sourceFile{{path: "/m/internal/core/api/a.go", contents: stray}})
	if len(got) != 2 {
		t.Errorf("a stray publish gave %d violations; want 2, the value made and the publish: %v", len(got), got)
	}
	const own = `package auth

func (service *Service) f() {
	service.sessionsEnded.Publish(ctx, events.SessionsEnded{UserID: 1})
}
`
	got = findStrayEventPublishers([]sourceFile{{path: "/m/internal/core/auth/a.go", contents: own}})
	if len(got) != 0 {
		t.Errorf("the publisher's own publish gave %v; want none", got)
	}
	got = findStrayEventPublishers([]sourceFile{{path: "/m/internal/core/api/a_test.go", contents: stray}})
	if len(got) != 0 {
		t.Errorf("a test's publish gave %v; want none", got)
	}
	const listener = `package assembly

func f(bus *events.Bus) {
	bus.SessionsEnded.Subscribe(func(ctx context.Context, ended events.SessionsEnded) {})
}
`
	got = findStrayEventPublishers([]sourceFile{{path: "/m/internal/core/assembly/a.go", contents: listener}})
	if len(got) != 0 {
		t.Errorf("a listener gave %v; want none", got)
	}
}
