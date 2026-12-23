// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/discovery/addressdoc"
	"github.com/kstenerud/orpheum/discovery/trust"
	"github.com/kstenerud/orpheum/discovery/trust/trusttest"
	"github.com/kstenerud/orpheum/internal/core/discovery"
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

// publishedRoots is where the publisher chain's statements after its genesis are committed beside the
// install script, from this package's directory: <version> and <version>.sig, as every place serves
// them under /.well-known/orpheum/publisher-root/.
const publishedRoots = "../../deploy/bootstrap/publisher-root/"

// The committed install script trusts the publisher chain every binary trusts, at its committed
// version: its signers are those renderBootstrap writes for the chain followed from the genesis
// compiled into the binary through each statement committed after it, and its places include the
// binary's own. A script naming another key, or the owner's after a key change with its statement not
// committed, fails, so a release never hands households a script that trusts a key cores do not.
func TestPublishedBootstrap_TrustsThePublisherChainTheBinaryTrusts(t *testing.T) {
	t.Parallel()
	contents, err := os.ReadFile(filepath.FromSlash(publishedBootstrap))
	if errors.Is(err, os.ErrNotExist) {
		return // none committed yet: TestPublishedBootstrap_IsTheTemplateFilledIn says the same
	}
	if err != nil {
		t.Fatal(err)
	}
	chain := committedPublisherChain(t)
	locations := scriptLocations(string(contents))
	for _, place := range discovery.Publisher().Locations {
		if origin, originErr := addressdoc.Issuer(place); originErr != nil || !slices.Contains(locations, origin) {
			t.Errorf("%s: its places %v leave out the binary's %s (%v)",
				publishedBootstrap, locations, place, originErr)
		}
	}
	want, err := renderBootstrap(chain.Current(), locations)
	if err != nil {
		t.Fatal(err)
	}
	if string(contents) != want {
		t.Errorf("%s: its signers are not the publisher chain's at version %d: render it again with "+
			"`discovery-sign bootstrap`, and commit each statement after the genesis under %s",
			publishedBootstrap, chain.Version(), publishedRoots)
	}
}

// committedPublisherChain is the publisher chain from the binary's genesis through each statement
// committed under publishedRoots, versions 2 on, in order.
func committedPublisherChain(t *testing.T) trust.Chain {
	t.Helper()
	chain, err := trust.Genesis(trust.ChainPublisher, discovery.Publisher().Genesis)
	if err != nil {
		t.Fatal(err)
	}
	for version := int64(2); ; version++ {
		path := filepath.FromSlash(publishedRoots + strconv.FormatInt(version, 10))
		payload, readErr := os.ReadFile(path)
		if errors.Is(readErr, os.ErrNotExist) {
			return chain
		}
		signature, sigErr := os.ReadFile(path + ".sig")
		if err = errors.Join(readErr, sigErr); err != nil {
			t.Fatal(err)
		}
		if chain, err = chain.Accept(trust.Signed{Payload: string(payload), Signature: string(signature)}); err != nil {
			t.Fatalf("%s: %v", path, err)
		}
	}
}

// scriptLocations are the places a rendered install script fetches the release record from.
func scriptLocations(script string) []string {
	_, rest, _ := strings.Cut(script, "\nlocations='")
	quoted, _, _ := strings.Cut(rest, "'")
	return strings.Fields(quoted)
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
