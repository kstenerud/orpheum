// SPDX-License-Identifier: AGPL-3.0-or-later

package release_test

import (
	"errors"
	"fmt"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/discovery/compat"
	"github.com/kstenerud/orpheum/discovery/release"
	"github.com/kstenerud/orpheum/discovery/trust"
	"github.com/kstenerud/orpheum/discovery/trust/trusttest"
)

const (
	digestA = "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
	digestB = "sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
	digestC = "sha256:cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc"
	digestD = "sha256:dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd"
)

// aRecord is a record of four releases: v0.3.0 and v0.3.1 lack a security fix v0.3.2 has, and v0.3.3
// is the latest, a plain one.
func aRecord(id string) release.Record {
	fix := release.Fix{FixedIn: "v0.3.2", Summary: "a sign-in could be guessed"}
	return release.Record{
		ID: id, RootVersion: 1, Sequence: 4, Issued: trusttest.Issued(),
		Expires: trusttest.Issued().Add(720 * time.Hour),
		Latest:  "v0.3.3", Pulls: []string{"registry.example/orpheum"},
		Images:  map[string]string{"v0.3.0": digestC, "v0.3.1": digestD, "v0.3.2": digestB, "v0.3.3": digestA},
		Pending: map[string]release.Fix{"v0.3.0": fix, "v0.3.1": fix},
	}
}

func publisher(t *testing.T) (*trusttest.Chain, trusttest.Key) {
	t.Helper()
	everyday := trusttest.HardwareKey(t, "e1")
	return trusttest.NewChain(t, trust.ChainPublisher, []trusttest.Key{everyday},
		[]trusttest.Key{trusttest.HardwareKey(t, "r1")}), everyday
}

func signed(t *testing.T, record release.Record, key trusttest.Key) trust.Signed {
	t.Helper()
	payload, err := record.Payload()
	if err != nil {
		t.Fatal(err)
	}
	return trusttest.Sign(t, trust.NamespaceRelease, payload, key)
}

// A core is told the latest, its digest and where to pull it only when it is newer than its own
// version, and only its own version's fix, or, older than every release named, the oldest's; a
// development build's version is told nothing.
func TestFor_TellsACoreOfItsOwnVersionAlone(t *testing.T) {
	t.Parallel()
	fix := &release.Fix{FixedIn: "v0.3.2", Summary: "a sign-in could be guessed"}
	latest := release.Told{Latest: "v0.3.3", Digest: digestA, Location: "registry.example/orpheum"}
	for version, want := range map[string]release.Told{
		"v0.3.1": {Latest: latest.Latest, Digest: latest.Digest, Location: latest.Location, Security: fix},
		"v0.3.2": latest,
		"v0.3.3": {},
		"v0.4.0": {},
		"dev":    {},
		"v0.2.9": {Latest: latest.Latest, Digest: latest.Digest, Location: latest.Location, Security: fix},
	} {
		if told := aRecord("op1-x").For(version); !reflect.DeepEqual(told, want) {
			t.Errorf("For(%s) = %+v; want %+v", version, told, want)
		}
	}
}

// A record is taken only signed by a key of the publisher's chain in the release namespace, naming its
// id and a root version it has reached; a discovery's chain never signs one (D393 §2). Its lines read
// back as written, and an image is a release only by the digest the record names.
func TestOpen_ARecordIsTakenOnlySignedByThePublishersKey(t *testing.T) {
	t.Parallel()
	chain, key := publisher(t)
	held := chain.Follower(t)
	made := aRecord(chain.ID())
	opened, err := release.Open(signed(t, made, key), held)
	if err != nil || !reflect.DeepEqual(opened, made) {
		t.Fatalf("the signed record = %+v, %v; want it as written", opened, err)
	}
	if version, isNamed := opened.VersionOf(digestB); !isNamed || version != "v0.3.2" {
		t.Errorf("VersionOf(digestB) = %q, %v; want v0.3.2", version, isNamed)
	}
	discovery, discoveryKey, _ := trusttest.NewDiscovery(t)
	if _, err = release.Open(signed(t, aRecord(discovery.ID()), discoveryKey), discovery.Follower(t)); !errors.Is(
		err, release.ErrNotThePublisher) {
		t.Errorf("a discovery's chain: %v; want ErrNotThePublisher", err)
	}
	stranger := signed(t, made, trusttest.HardwareKey(t, "x"))
	if _, err = release.Open(stranger, held); !errors.Is(err, trust.ErrUntrustedKey) {
		t.Errorf("a stranger's record: %v; want ErrUntrustedKey", err)
	}
	ahead := made
	ahead.RootVersion = 3
	if _, err = release.Open(signed(t, ahead, key), held); !errors.Is(err, release.ErrAheadOfChain) {
		t.Errorf("a root version not reached: %v; want ErrAheadOfChain", err)
	}
	if !ahead.IsNewerThan(made) || made.IsNewerThan(ahead) {
		t.Error("records are ordered by root version, then sequence")
	}
}

// A released version's digest never changes: the record refuses another for it, and a core that has
// seen one names the version another record changes (the audit's F11).
func TestReleased_AVersionsDigestNeverChanges(t *testing.T) {
	t.Parallel()
	if _, err := aRecord("op1-x").Released("v0.3.3", digestB, "", nil, trusttest.Issued()); !errors.Is(
		err, release.ErrDigestChanged) {
		t.Errorf("the latest with another digest: %v; want ErrDigestChanged", err)
	}
	changed := aRecord("op1-x")
	changed.Images["v0.3.2"] = digestC
	if tag, isChanged := changed.ChangedDigest(aRecord("op1-x").Images); !isChanged || tag != "v0.3.2" {
		t.Errorf("ChangedDigest = %q, %v; want v0.3.2", tag, isChanged)
	}
}

// A security release marks every older release that lacks a fix as fixed in it; one already pending
// keeps its first fix; a plain release marks none. Each release dates the record anew, a month current,
// its sequence one more.
func TestReleased_ASecurityFixMarksEveryOlderReleaseThatLacksOne(t *testing.T) {
	t.Parallel()
	later := trusttest.Issued().Add(time.Hour)
	plain, err := aRecord("op1-x").Released("v0.3.4", digestB, "", nil, later)
	if err != nil {
		t.Fatal(err)
	}
	if plain.Latest != "v0.3.4" || plain.Images["v0.3.4"] != digestB || len(plain.Pending) != 2 ||
		plain.Sequence != 5 || !plain.Issued.Equal(later) || !plain.Expires.Equal(later.Add(720*time.Hour)) {
		t.Errorf("plain release = %+v", plain)
	}
	mirror := []string{"mirror.example/orpheum"}
	secure, err := plain.Released("v0.3.5", digestA, "a link could be reused", mirror, later)
	if err != nil {
		t.Fatal(err)
	}
	newFix := release.Fix{FixedIn: "v0.3.5", Summary: "a link could be reused"}
	oldFix := release.Fix{FixedIn: "v0.3.2", Summary: "a sign-in could be guessed"}
	want := map[string]release.Fix{
		"v0.3.0": oldFix, "v0.3.1": oldFix, "v0.3.2": newFix, "v0.3.3": newFix, "v0.3.4": newFix,
	}
	if !reflect.DeepEqual(secure.Pending, want) || !reflect.DeepEqual(secure.Pulls, mirror) {
		t.Errorf("security release = %+v; want %+v from the new place", secure, want)
	}
	if _, err = aRecord("op1-x").Released("v0.3.2", digestB, "", nil, later); !errors.Is(err, release.ErrOlder) {
		t.Errorf("an older release: %v; want ErrOlder", err)
	}
	if _, err = aRecord("op1-x").Released("latest", digestB, "", nil, later); !errors.Is(err, release.ErrNotARelease) {
		t.Errorf("no tag: %v; want ErrNotARelease", err)
	}
	if _, err = aRecord("op1-x").Released("v0.4.0", "sha256:abc", "", nil, later); !errors.Is(
		err, release.ErrNotADigest) {
		t.Errorf("no digest: %v; want ErrNotADigest", err)
	}
}

func TestWrite_ReadsBackWhatItWrote(t *testing.T) {
	t.Parallel()
	path := filepath.Join(t.TempDir(), "release")
	if err := release.Write(path, aRecord("op1-x")); err != nil {
		t.Fatal(err)
	}
	read, err := release.Read(path)
	if err != nil || !reflect.DeepEqual(read, aRecord("op1-x")) {
		t.Errorf("read back %+v, %v", read, err)
	}
	payload, err := aRecord("op1-x").Payload()
	if err != nil || !strings.HasPrefix(string(payload), "orpheum-signed release 1\nid op1-x\n") ||
		!strings.Contains(string(payload), "image v0.3.3 "+digestA+"\nimage v0.3.2") {
		t.Errorf("the payload %q, %v; want the format's lines, newest first", payload, err)
	}
}

func TestCompare_OrdersAsSemanticVersions(t *testing.T) {
	t.Parallel()
	ordered := []string{
		"v0.9.9", "v1.0.0-alpha", "v1.0.0-alpha.1", "v1.0.0-alpha.beta", "v1.0.0-beta", "v1.0.0-beta.2",
		"v1.0.0-beta.11", "v1.0.0-rc.1", "v1.0.0", "v1.0.1", "v1.2.0", "v1.10.0", "v2.0.0",
	}
	for index := range len(ordered) - 1 {
		older, newer := ordered[index], ordered[index+1]
		if order, isRelease := release.Compare(older, newer); !isRelease || order >= 0 {
			t.Errorf("Compare(%s, %s) = %d, %v; want older", older, newer, order, isRelease)
		}
		if order, _ := release.Compare(newer, older); order <= 0 {
			t.Errorf("Compare(%s, %s) = %d; want newer", newer, older, order)
		}
	}
	if order, isRelease := release.Compare("v1.0.0+build.5", "v1.0.0"); !isRelease || order != 0 {
		t.Errorf("build metadata counted: %d, %v", order, isRelease)
	}
	for _, none := range []string{"dev", "1.0.0", "v1.0", "v1.0.0-", "v01.0.0", ""} {
		if _, isRelease := release.Compare(none, "v1.0.0"); isRelease {
			t.Errorf("Compare(%q) took it for a release", none)
		}
	}
}

// What a release needs of the discovery is a plain needs line per release that needs anything, newest
// first, read back as written; the format stays 1, and a core that predates the line, reading the
// format's schema without it, skips it and reads the rest as before (D586 §4).
func TestNeeds_AreWrittenAsAPlainLineThatAnOlderCoreSkips(t *testing.T) {
	t.Parallel()
	record, err := aRecord("op1-x").Needing("v0.3.3", release.Needs{"discovery-core": "2", "loader": "1"}, false, "")
	if err != nil {
		t.Fatal(err)
	}
	if record, err = record.Needing("v0.3.2", release.Needs{"discovery-core": "1"}, false, ""); err != nil {
		t.Fatal(err)
	}
	payload, err := record.Payload()
	if err != nil {
		t.Fatal(err)
	}
	lines := "\nneeds v0.3.3 discovery-core=2 loader=1\nneeds v0.3.2 discovery-core=1\npull "
	if !strings.HasPrefix(string(payload), "orpheum-signed release 1\n") || !strings.Contains(string(payload), lines) {
		t.Errorf("the payload %q; want format 1, a needs line per release that needs anything, newest first", payload)
	}
	read, err := release.Parse(payload)
	if err != nil || !reflect.DeepEqual(read, record) {
		t.Errorf("read back %+v, %v; want %+v", read, err, record)
	}
	if told := read.For("v0.3.1"); !reflect.DeepEqual(told.Needs, release.Needs{"discovery-core": "2", "loader": "1"}) {
		t.Errorf("For(v0.3.1).Needs = %v; want the latest's", told.Needs)
	}
	readsAsAnOlderCore(t, payload, "v0.3.3")
	for _, line := range []string{"needs v0.3.3", "needs latest discovery-core=2"} {
		malformed := strings.Replace(string(payload), "needs v0.3.3 discovery-core=2 loader=1", line, 1)
		if _, parseErr := release.Parse([]byte(malformed)); !errors.Is(parseErr, release.ErrNotARecord) {
			t.Errorf("%q: %v; want ErrNotARecord", line, parseErr)
		}
	}
}

// A need a core cannot read, a boundary spelt as a later release may spell one, named twice or with
// no major, is a need no discovery meets: the release is held back, and the record still holds, so
// the rest of it, a security fix above all, is read (D785 §4). The writer still refuses one.
func TestParse_ANeedTheCoreCannotReadIsNotMetAndTheRecordStillHolds(t *testing.T) {
	t.Parallel()
	record, err := aRecord("op1-x").Needing("v0.3.3", release.Needs{"discovery-core": "2"}, false, "")
	if err != nil {
		t.Fatal(err)
	}
	payload, err := record.Payload()
	if err != nil {
		t.Fatal(err)
	}
	speaks := compat.Speaks{"discovery-core": compat.RangeOf(1, 9), "discovery": compat.RangeOf(1, 9)}
	for _, line := range []string{
		"needs v0.3.3 discovery-core", "needs v0.3.3 discovery-core=2 discovery-core=3",
		"needs v0.3.3 Discovery=2", "needs v0.3.3 discovery-core=", "needs v0.3.3 discoveryCore=2",
	} {
		unread := strings.Replace(string(payload), "needs v0.3.3 discovery-core=2", line, 1)
		read, parseErr := release.Parse([]byte(unread))
		if parseErr != nil || read.Latest != "v0.3.3" || len(read.Pending) != len(record.Pending) {
			t.Errorf("%q: read as %+v, %v; want the record", line, read, parseErr)
			continue
		}
		if read.For("v0.3.1").Needs.MetBy(speaks) {
			t.Errorf("%q: read as needs %v, met by %v; want never met", line, read.Needs, speaks)
		}
		if _, writeErr := release.ParseNeeds(strings.Fields(line)[2:]); !errors.Is(writeErr, release.ErrNotANeed) {
			t.Errorf("%q: the writer takes it (%v); want ErrNotANeed", line, writeErr)
		}
	}
}

// A need the core cannot read is written again as it was read, so a record read and written again
// (cmd/release-record's next release) keeps the needs line its publisher wrote, not one with an "="
// added at each writing.
func TestPayload_WritesANeedTheCoreCannotReadAsItWasRead(t *testing.T) {
	t.Parallel()
	record, err := aRecord("op1-x").Needing("v0.3.3", release.Needs{"discovery-core": "2"}, false, "")
	if err != nil {
		t.Fatal(err)
	}
	payload, err := record.Payload()
	if err != nil {
		t.Fatal(err)
	}
	for _, line := range []string{
		"needs v0.3.3 discovery-core", "needs v0.3.3 discovery-core=2 discovery-core=3",
		"needs v0.3.3 discovery-core=", "needs v0.3.3 discovery=2 discovery>=2",
	} {
		unread := strings.Replace(string(payload), "needs v0.3.3 discovery-core=2", line, 1)
		read, parseErr := release.Parse([]byte(unread))
		if parseErr != nil {
			t.Fatalf("%q: %v", line, parseErr)
		}
		written, writeErr := read.Payload()
		if writeErr != nil || string(written) != unread {
			t.Errorf("%q: written again as %q, %v; want it as it was read", line, written, writeErr)
		}
	}
	// A boundary named again with no major after it was named with one keeps both, in the order the
	// line is written in, not the second's text, the first's name, in place of the first.
	unread := strings.Replace(string(payload), "needs v0.3.3 discovery-core=2",
		"needs v0.3.3 discovery-core=2 discovery-core", 1)
	read, err := release.Parse([]byte(unread))
	if err != nil {
		t.Fatal(err)
	}
	written, err := read.Payload()
	if err != nil || !strings.Contains(string(written), "\nneeds v0.3.3 discovery-core discovery-core=2\n") {
		t.Errorf("a boundary named again: written again as %q, %v; want both pairs", written, err)
	}
}

// readsAsAnOlderCore checks that the schema of format 1 as a core before D586 read it takes payload,
// reading every line it knows and skipping the needs and the provenance (D810 §2).
func readsAsAnOlderCore(t *testing.T, payload []byte, latest string) {
	t.Helper()
	older := trust.Schema{Type: "release", Format: 1, Fields: []trust.Field{
		{Name: "id", IsRequired: true},
		{Name: "root-version", IsRequired: true},
		{Name: "sequence", IsRequired: true},
		{Name: "issued", IsRequired: true},
		{Name: "expires", IsRequired: true},
		{Name: "latest", IsRequired: true},
		{Name: "image", IsRepeated: true, IsRequired: true},
		{Name: "pending", IsRepeated: true},
		{Name: "pull", IsRepeated: true},
		{Name: "location", IsRepeated: true},
	}}
	lines, err := older.Parse(payload)
	if err != nil || lines.One("latest") != latest || len(lines["image"]) != 4 || len(lines["pending"]) != 2 ||
		len(lines["pull"]) != 1 || lines["needs"] != nil || lines["commit"] != nil || lines["build"] != nil ||
		lines["sbom"] != nil {
		t.Errorf("an older core read %v, %v; want every line it knows, no needs and no provenance", lines, err)
	}
}

// A discovery meets a release's needs when it names each boundary needed and speaks the major needed
// there; a boundary it does not name, a major outside its range or a value that is no major is not met.
func TestNeeds_AreMetByADiscoverySpeakingEachMajorNeeded(t *testing.T) {
	t.Parallel()
	speaks := compat.Speaks{"discovery-core": compat.RangeOf(1, 2)}
	for _, each := range []struct {
		needs  release.Needs
		isMet  bool
		saying string
	}{
		{nil, true, "nothing needed"},
		{release.Needs{"discovery-core": "1"}, true, "its oldest"},
		{release.Needs{"discovery-core": "2"}, true, "its newest"},
		{release.Needs{"discovery-core": "3"}, false, "a newer major"},
		{release.Needs{"discovery-core": "0"}, false, "an older major"},
		{release.Needs{"discovery-core": "2.1"}, false, "no major"},
		{release.Needs{"discovery-core": "2", "loader": "1"}, false, "a boundary it does not name"},
	} {
		if isMet := each.needs.MetBy(speaks); isMet != each.isMet {
			t.Errorf("%s: MetBy = %v; want %v", each.saying, isMet, each.isMet)
		}
	}
}

// A security release that needs more of the discovery than the release before it is refused, so a fix
// is never held back from a core whose discovery served the release it fixes (D586 §8); one needing
// the same, or less, is written.
func TestNeeding_ASecurityReleaseNeverNeedsMoreThanTheReleaseBeforeIt(t *testing.T) {
	t.Parallel()
	record, err := aRecord("op1-x").Needing("v0.3.2", release.Needs{"discovery-core": "1"}, false, "")
	if err != nil {
		t.Fatal(err)
	}
	for _, refused := range []release.Needs{{"discovery-core": "2"}, {"discovery-core": "1", "loader": "1"}} {
		if _, err = record.Needing("v0.3.3", refused, true, "v0.3.2"); !errors.Is(err, release.ErrSecurityRaisesNeeds) {
			t.Errorf("a security release needing %v after discovery-core=1: %v; want ErrSecurityRaisesNeeds",
				refused, err)
		}
	}
	for _, written := range []release.Needs{nil, {"discovery-core": "1"}} {
		if _, err = record.Needing("v0.3.3", written, true, "v0.3.2"); err != nil {
			t.Errorf("a security release needing %v after discovery-core=1: %v; want it written", written, err)
		}
	}
	if _, err = record.Needing("v0.3.3", release.Needs{"discovery-core": "2"}, false, "v0.3.2"); err != nil {
		t.Errorf("a plain release raising what it needs: %v; want it written", err)
	}
	if _, err = record.Needing("v0.9.9", release.Needs{"discovery-core": "2"}, false, "v0.3.3"); err == nil {
		t.Error("a release the record names no image of: written; want it refused")
	}
}

// A release's provenance (D810 §2, D811) is a plain commit, build, sbom and install line per release
// that names each,
// newest first, read back as written; the format stays 1, and a core that predates the lines skips
// them and reads the rest as before.
func TestProvenance_IsWrittenAsPlainLinesThatAnOlderCoreSkips(t *testing.T) {
	t.Parallel()
	commit := strings.Repeat("1", 40)
	built := release.Provenance{Commit: commit, Build: "https://ci.example/runs/7", SBOM: digestB, Install: digestC}
	record, err := aRecord("op1-x").Built("v0.3.3", built)
	if err != nil {
		t.Fatal(err)
	}
	if record, err = record.Built("v0.3.2", release.Provenance{Commit: strings.Repeat("2", 40)}); err != nil {
		t.Fatal(err)
	}
	payload, err := record.Payload()
	if err != nil {
		t.Fatal(err)
	}
	lines := "\ncommit v0.3.3 " + commit + "\ncommit v0.3.2 " + strings.Repeat("2", 40) +
		"\nbuild v0.3.3 https://ci.example/runs/7\nsbom v0.3.3 " + digestB + "\ninstall v0.3.3 " + digestC + "\npull "
	if !strings.HasPrefix(string(payload), "orpheum-signed release 1\n") || !strings.Contains(string(payload), lines) {
		t.Errorf("the payload %q; want format 1, the provenance lines newest first", payload)
	}
	read, err := release.Parse(payload)
	if err != nil || !reflect.DeepEqual(read, record) || read.Provenance["v0.3.3"] != built {
		t.Errorf("read back %+v, %v; want %+v", read, err, record)
	}
	readsAsAnOlderCore(t, payload, "v0.3.3")
}

// A provenance line a core cannot read costs it nothing more than the line (D810 §3): a value not
// well formed is kept as written, so the record reads and writes back as its publisher signed it,
// and a line naming no release, with no value, or naming a release again is dropped; the rest of the
// record, and the releases it names, read as before.
func TestProvenance_ALineNotReadIsKeptOrDroppedNeverRefused(t *testing.T) {
	t.Parallel()
	commit := strings.Repeat("1", 40)
	built := release.Provenance{Commit: commit, Build: "https://ci.example/runs/7", SBOM: digestB, Install: digestC}
	record, err := aRecord("op1-x").Built("v0.3.3", built)
	if err != nil {
		t.Fatal(err)
	}
	if record, err = record.Built("v0.3.2", release.Provenance{Commit: strings.Repeat("2", 40)}); err != nil {
		t.Fatal(err)
	}
	payload, err := record.Payload()
	if err != nil {
		t.Fatal(err)
	}
	wellFormed := map[string]string{
		"commit": "commit v0.3.3 " + commit, "build": "build v0.3.3 https://ci.example/runs/7",
		"sbom": "sbom v0.3.3 " + digestB,
	}
	for _, each := range []struct{ line, want string }{
		{"commit v0.3.3", ""},
		{"commit latest " + commit, ""},
		{"commit v0.3.2 " + commit, ""},
		{"commit v0.3.3 " + strings.Repeat("1", 64), strings.Repeat("1", 64)},
		{"commit v0.3.3 " + strings.Repeat("A", 40), strings.Repeat("A", 40)},
		{"build v0.3.3 http://ci.example/runs/7", "http://ci.example/runs/7"},
		{"build v0.3.3 https://ci.example/a b", "https://ci.example/a b"},
		{"sbom v0.3.3 sha256:abc", "sha256:abc"},
		{"sbom v0.3.3 " + digestB + " x", digestB + " x"},
	} {
		key, _, _ := strings.Cut(each.line, " ")
		read, parseErr := release.Parse([]byte(strings.Replace(string(payload), wellFormed[key], each.line, 1)))
		if parseErr != nil {
			t.Errorf("%q refused the record: %v", each.line, parseErr)
			continue
		}
		part := map[string]func(release.Provenance) string{
			"commit": func(p release.Provenance) string { return p.Commit },
			"build":  func(p release.Provenance) string { return p.Build },
			"sbom":   func(p release.Provenance) string { return p.SBOM },
		}[key]
		if got := part(read.Provenance["v0.3.3"]); got != each.want {
			t.Errorf("%q: v0.3.3's %s read as %q; want %q", each.line, key, got, each.want)
		}
		if read.Latest != "v0.3.3" || len(read.Images) != len(record.Images) {
			t.Errorf("%q: the rest of the record read as %+v", each.line, read)
		}
		if written, writeErr := read.Payload(); each.want != "" && (writeErr != nil ||
			!strings.Contains(string(written), "\n"+each.line+"\n")) {
			t.Errorf("%q: written again as %q, %v; want the line as it was signed", each.line, written, writeErr)
		}
	}
}

// A release given its provenance keeps what it held of any part not given; a part not well formed,
// and a release the record names no image of, are refused.
func TestBuilt_KeepsWhatIsNotGivenAndRefusesWhatIsNotWellFormed(t *testing.T) {
	t.Parallel()
	commit := strings.Repeat("a", 40)
	record, err := aRecord("op1-x").Built("v0.3.3", release.Provenance{Commit: commit})
	if err != nil {
		t.Fatal(err)
	}
	if record, err = record.Built("v0.3.3", release.Provenance{SBOM: digestC}); err != nil {
		t.Fatal(err)
	}
	if want := (release.Provenance{Commit: commit, SBOM: digestC}); record.Provenance["v0.3.3"] != want {
		t.Errorf("the provenance is %+v; want %+v", record.Provenance["v0.3.3"], want)
	}
	for _, refused := range []release.Provenance{
		{Commit: "abc"},
		{Build: "ftp://ci.example/1"},
		{Build: "https://user@ci.example/1"},
		{SBOM: "sha256:x"},
		{Install: "sha256:x"},
	} {
		if _, err = record.Built("v0.3.3", refused); !errors.Is(err, release.ErrNotProvenance) {
			t.Errorf("%+v: %v; want ErrNotProvenance", refused, err)
		}
	}
	if _, err = record.Built("v0.9.9", release.Provenance{Commit: commit}); !errors.Is(err, release.ErrNotARelease) {
		t.Errorf("a release the record names no image of: %v; want ErrNotARelease", err)
	}
}

// A released version's commit, once named, is refused another; the same commit again is no change,
// and its build's URL may be replaced, as a retried run's (D813).
func TestBuilt_ARecordedCommitNeverChangesButTheBuildMay(t *testing.T) {
	t.Parallel()
	commit := strings.Repeat("a", 40)
	record, err := aRecord("op1-x").Built("v0.3.3",
		release.Provenance{Commit: commit, Build: "https://ci.example/run/1"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = record.Built("v0.3.3", release.Provenance{Commit: strings.Repeat("b", 40)}); !errors.Is(err,
		release.ErrCommitChanged) {
		t.Errorf("another commit for a release named: %v; want ErrCommitChanged", err)
	}
	retried := release.Provenance{Commit: commit, Build: "https://ci.example/run/2"}
	if record, err = record.Built("v0.3.3", retried); err != nil {
		t.Fatalf("the same commit, built again: %v", err)
	}
	if record.Provenance["v0.3.3"] != retried {
		t.Errorf("the provenance is %+v; want %+v", record.Provenance["v0.3.3"], retried)
	}
}

// The record names its newest releases alone, so it stays under the signed format's cap however many
// releases come: each a security release with the longest summary, needs and provenance, the record
// is under half the cap, and an older release's lines are gone. A version dropped is still told the
// fix it lacks; a summary too long to bound the record is refused.
func TestReleased_TheRecordNamesItsNewestReleasesAloneAndStaysUnderTheCap(t *testing.T) {
	t.Parallel()
	summary := strings.Repeat("s", 280)
	record := longestReleases(t, aRecord("op1-x"), summary, 3*release.KeptReleases)
	payload, err := record.Payload()
	if err != nil {
		t.Fatal(err)
	}
	if len(payload) > trust.MaxPayloadBytes/2 {
		t.Errorf("the record is %d bytes; want at most half the cap, %d", len(payload), trust.MaxPayloadBytes/2)
	}
	if len(record.Images) != release.KeptReleases || record.Images["v0.3.3"] != "" ||
		len(record.Pending) != release.KeptReleases-1 || len(record.Needs) != release.KeptReleases ||
		len(record.Provenance) != release.KeptReleases {
		t.Errorf("the record names %d releases, %d pending, %d needs, %d provenance; want %d",
			len(record.Images), len(record.Pending), len(record.Needs), len(record.Provenance), release.KeptReleases)
	}
	if told := record.For("v0.3.3"); told.Security == nil || told.Latest != record.Latest {
		t.Errorf("a version dropped from the record is told %+v; want the latest and a fix it lacks", told)
	}
	if _, err := record.Released("v9.0.0", digestC, summary+"s", nil, trusttest.Issued()); !errors.Is(
		err, release.ErrSummaryTooLong) {
		t.Errorf("a summary of 281 bytes: %v; want ErrSummaryTooLong", err)
	}
}

// longestReleases is record once count security releases are made, each with summary and the longest
// needs and provenance.
func longestReleases(t *testing.T, record release.Record, summary string, count int) release.Record {
	t.Helper()
	build := "https://ci.example/" + strings.Repeat("b", 256-len("https://ci.example/"))
	needs, err := release.ParseNeeds([]string{"discovery-core=12", "relay=3"})
	if err != nil {
		t.Fatal(err)
	}
	for minor := 10; minor < 10+count; minor++ {
		tag := fmt.Sprintf("v1.%d.0-rc.%d", minor, minor)
		if record, err = record.Released(tag, digestA, summary, nil, trusttest.Issued()); err != nil {
			t.Fatal(err)
		}
		if record, err = record.Needing(tag, needs, false, ""); err != nil {
			t.Fatal(err)
		}
		provenance := release.Provenance{Commit: strings.Repeat("c", 40), Build: build, SBOM: digestB, Install: digestC}
		if record, err = record.Built(tag, provenance); err != nil {
			t.Fatal(err)
		}
	}
	return record
}
