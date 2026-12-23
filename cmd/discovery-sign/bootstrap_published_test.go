// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/discovery/trust"
	"github.com/kstenerud/orpheum/discovery/trust/trusttest"
)

// publishedBootstrap is where the committed install script is, from this package's directory.
const publishedBootstrap = "../../" + publishedBootstrapPath

// filledFromTemplate says why script is not bootstrap.sh with its signers and locations filled in,
// or nil when it is: a committed script made before the template last changed is stale, and a
// release would hand households the old one.
func filledFromTemplate(script string) error {
	before, rest, _ := strings.Cut(bootstrapScript, "{{SIGNERS}}")
	between, after, _ := strings.Cut(rest, "{{LOCATIONS}}")
	if !strings.HasPrefix(script, before) || !strings.HasSuffix(script, after) {
		return errors.New("its start or end is not bootstrap.sh's: render it again with `discovery-sign bootstrap`")
	}
	middle := strings.TrimSuffix(strings.TrimPrefix(script, before), after)
	signers, locations, found := strings.Cut(middle, between)
	if !found || signers == "" || locations == "" || strings.Contains(locations, "'") {
		return errors.New("its signers or locations are not where bootstrap.sh puts them: render it again")
	}
	return nil
}

// The committed install script, once the owner has committed one, is the current template filled
// in, so no release attaches a script older than the code that renders it.
func TestPublishedBootstrap_IsTheTemplateFilledIn(t *testing.T) {
	t.Parallel()
	contents, err := os.ReadFile(filepath.FromSlash(publishedBootstrap))
	if errors.Is(err, os.ErrNotExist) {
		return // none committed yet: the release workflow warns that its release has none (D811)
	}
	if err != nil {
		t.Fatal(err)
	}
	if err = filledFromTemplate(string(contents)); err != nil {
		t.Errorf("%s: %v", publishedBootstrap, err)
	}
}

// The check's own: a rendered script passes; one whose template has since changed, and one with
// its signers left out, are refused.
func TestFilledFromTemplate_RefusesAStaleScript(t *testing.T) {
	t.Parallel()
	publisher := trusttest.NewChain(t, trust.ChainPublisher, []trusttest.Key{trusttest.HardwareKey(t, "p1")},
		[]trusttest.Key{trusttest.HardwareKey(t, "pr1")})
	script, err := renderBootstrap(publisher.Last, []string{"https://site.example"})
	if err != nil {
		t.Fatal(err)
	}
	if err = filledFromTemplate(script); err != nil {
		t.Errorf("a rendered script: %v", err)
	}
	stale := strings.Replace(script, "nothing was installed", "nothing was put in place", 1)
	if filledFromTemplate(stale) == nil {
		t.Error("a script from an older template passed")
	}
	unsigned := strings.Replace(strings.Replace(bootstrapScript, "{{SIGNERS}}", "", 1),
		"{{LOCATIONS}}", "https://site.example", 1)
	if filledFromTemplate(unsigned) == nil {
		t.Error("a script with no signers passed")
	}
}
