// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"bytes"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/discovery/release"
)

// Each release is written into the record with its digest and where it may be pulled from, dated and
// its sequence one more, a security release marking the older ones; an older release, and a version
// given another digest than it was signed with, are refused, writing nothing, as is a call without
// what it needs. Each written record says how to sign it (D393 §2).
func TestRun_WritesEachReleaseIntoTheRecordAndRefusesAnOlderOne(t *testing.T) {
	t.Parallel()
	path := filepath.Join(t.TempDir(), "release")
	digest := "sha256:" + strings.Repeat("e", 64)
	later := "sha256:" + strings.Repeat("f", 64)
	now := time.UnixMilli(1_800_000_000_000)
	for _, arguments := range [][]string{
		{
			"--record", path, "--version", "v0.3.1", "--digest", digest, "--id", "op1-publisher", "--root-version", "1",
			"--pull", "registry.example/orpheum",
		},
		{"--record", path, "--version", "v0.3.2", "--digest", later, "--security", "a sign-in could be guessed"},
	} {
		var stdout, stderr bytes.Buffer
		if status := run(arguments, now, &stdout, &stderr); status != exitSuccess {
			t.Fatalf("run(%v) = %d, %s", arguments, status, stderr.String())
		}
		if !strings.Contains(stdout.String(), "ssh-keygen -Y sign -n orpheum-release-v1 -f <the key's stub> "+path) {
			t.Errorf("run said %q; want the command that signs the record", stdout.String())
		}
	}
	record, err := release.Read(path)
	if err != nil {
		t.Fatal(err)
	}
	if record.Latest != "v0.3.2" || record.Images["v0.3.2"] != later || record.Pending["v0.3.1"].FixedIn != "v0.3.2" ||
		record.Sequence != 2 || record.ID != "op1-publisher" || !record.Issued.Equal(now.UTC().Truncate(time.Second)) ||
		len(record.Pulls) != 1 {
		t.Errorf("the record is %+v; want v0.3.2 latest, v0.3.1 needing its fix, its place kept", record)
	}
	var stdout, stderr bytes.Buffer
	if status := run([]string{"--record", path}, now, &stdout, &stderr); status != exitUsage {
		t.Errorf("without a version: status %d; want a usage error", status)
	}
}

// A release older than the latest, and a version given another digest than it was released with,
// are refused, writing nothing (the root key audit's F11).
func TestRun_RefusesAnOlderReleaseOrAnotherDigestForAVersion(t *testing.T) {
	t.Parallel()
	path := filepath.Join(t.TempDir(), "release")
	digest := "sha256:" + strings.Repeat("e", 64)
	now := time.UnixMilli(1_800_000_000_000)
	var stdout, stderr bytes.Buffer
	if status := run([]string{
		"--record", path, "--version", "v0.3.2", "--digest", "sha256:" + strings.Repeat("f", 64), "--id", "op1-x",
		"--root-version", "1",
	}, now, &stdout, &stderr); status != exitSuccess {
		t.Fatalf("the first release: %d %s", status, stderr.String())
	}
	for _, refused := range [][]string{
		{"--record", path, "--version", "v0.3.0", "--digest", digest},
		{"--record", path, "--version", "v0.3.2", "--digest", digest},
	} {
		var stdout, stderr bytes.Buffer
		if status := run(refused, now, &stdout, &stderr); status != exitFailure {
			t.Errorf("%v: status %d, %q; want refused", refused, status, stderr.String())
		}
	}
	if again, readErr := release.Read(path); readErr != nil || again.Latest != "v0.3.2" || again.Sequence != 1 {
		t.Errorf("a refused release left the record %+v, %v; want it as it was", again, readErr)
	}
}

// A root version older than the record's own is refused, writing nothing: a core takes no record
// under an older chain (release.Record.IsNewerThan), so v0.8.16's, written under a workflow variable
// left at 1 after the chain's rotation to 2, failed only at its signing (the owner, 2026-11-28). The
// record's own version and a newer one are taken.
func TestRun_RefusesARootVersionOlderThanTheRecords(t *testing.T) {
	t.Parallel()
	path := filepath.Join(t.TempDir(), "release")
	digest := "sha256:" + strings.Repeat("e", 64)
	now := time.UnixMilli(1_800_000_000_000)
	write := func(version, rootVersion string) (int, string) {
		var stdout, stderr bytes.Buffer
		status := run([]string{
			"--record", path, "--version", version, "--digest", digest, "--id", "op1-x", "--root-version", rootVersion,
		}, now, &stdout, &stderr)
		return status, stderr.String()
	}
	if status, said := write("v0.3.1", "2"); status != exitSuccess {
		t.Fatalf("the first release: %d %s", status, said)
	}
	status, said := write("v0.3.2", "1")
	if status != exitFailure || !strings.Contains(said, "--root-version 1 is older than the record's own, 2") {
		t.Errorf("root version 1 after 2: status %d, %q; want refused, naming both", status, said)
	}
	if record := mustRead(t, path); record.Latest != "v0.3.1" || record.RootVersion != 2 {
		t.Errorf("the refused release left %+v; want the record as it was", record)
	}
	for _, step := range [][2]string{{"v0.3.2", "2"}, {"v0.3.3", "3"}} {
		if status, said := write(step[0], step[1]); status != exitSuccess {
			t.Errorf("%s under root version %s: %d %s; want written", step[0], step[1], status, said)
		}
	}
}

// What a release needs of the discovery is written into the record with it (D586 §4); a need that is
// not <boundary>=<major>, and a security release needing more than the release before it (D586 §8),
// are refused, writing nothing.
func TestRun_WritesWhatAReleaseNeedsOfTheDiscovery(t *testing.T) {
	t.Parallel()
	path := filepath.Join(t.TempDir(), "release")
	digest := func(hex string) string { return "sha256:" + strings.Repeat(hex, 64) }
	now := time.UnixMilli(1_800_000_000_000)
	runs := func(arguments ...string) int {
		var stdout, stderr bytes.Buffer
		return run(append([]string{"--record", path}, arguments...), now, &stdout, &stderr)
	}
	if status := runs("--version", "v0.3.1", "--digest", digest("a"), "--id", "op1-publisher", "--root-version", "1",
		"--needs", "discovery-core=1"); status != exitSuccess {
		t.Fatalf("a release needing discovery-core=1: status %d", status)
	}
	later := digest("b")
	if status := runs("--version", "v0.3.2", "--digest", later, "--needs", "discovery-core"); status != exitFailure {
		t.Errorf("a need with no major: status %d; want a failure", status)
	}
	if status := runs("--version", "v0.3.2", "--digest", later, "--security", "a sign-in could be guessed",
		"--needs", "discovery-core=2"); status != exitFailure {
		t.Errorf("a security release needing more: status %d; want a failure", status)
	}
	if status := runs("--version", "v0.3.2", "--digest", later, "--needs", "discovery-core=2"); status != exitSuccess {
		t.Fatalf("a plain release needing discovery-core=2: status %d", status)
	}
	record := mustRead(t, path)
	if record.Latest != "v0.3.2" || record.Sequence != 2 || record.Needs["v0.3.1"]["discovery-core"] != "1" ||
		record.Needs["v0.3.2"]["discovery-core"] != "2" || len(record.Pending) != 0 {
		t.Errorf("the record is %+v; want v0.3.2 needing discovery-core=2 and nothing of the refused runs", record)
	}
}

// The workflow names no number: the need is the protocol major the tag's own source speaks (D586 §4).
func TestRun_WritesTheProtocolMajorItsSourceSpeaksAsTheReleasesNeed(t *testing.T) {
	t.Parallel()
	path := filepath.Join(t.TempDir(), "release")
	var stdout, stderr bytes.Buffer
	status := run([]string{
		"--record", path, "--version", "v0.3.1", "--digest", "sha256:" + strings.Repeat("a", 64),
		"--id", "op1-publisher", "--root-version", "1", "--needs-of-source",
	}, time.UnixMilli(1_800_000_000_000), &stdout, &stderr)
	if status != exitSuccess {
		t.Fatalf("status %d: %s", status, stderr.String())
	}
	want := strconv.Itoa(discoveryproto.ProtocolMajor)
	if got := mustRead(t, path).Needs["v0.3.1"]; len(got) != 1 || got["discovery-core"] != want {
		t.Errorf("the release needs %v; want discovery-core=%s alone", got, want)
	}
}

// mustRead is the record at path.
func mustRead(t *testing.T, path string) release.Record {
	t.Helper()
	record, err := release.Read(path)
	if err != nil {
		t.Fatal(err)
	}
	return record
}

// Where a release came from, its commit, build and SBOM hash, is written with it, each optional; one
// given that is not well formed writes nothing and exits non-zero (D810 §2).
func TestRun_WritesWhereAReleaseCameFrom(t *testing.T) {
	t.Parallel()
	path := filepath.Join(t.TempDir(), "release")
	digest := "sha256:" + strings.Repeat("e", 64)
	sbom := "sha256:" + strings.Repeat("5", 64)
	commit := strings.Repeat("c", 40)
	now := time.UnixMilli(1_800_000_000_000)
	var stdout, stderr bytes.Buffer
	if status := run([]string{
		"--record", path, "--version", "v0.3.1", "--digest", digest, "--id", "op1-x", "--root-version", "1",
	}, now, &stdout, &stderr); status != exitSuccess {
		t.Fatalf("a release without its provenance: %d %s", status, stderr.String())
	}
	later := "sha256:" + strings.Repeat("f", 64)
	for _, refused := range [][]string{
		{"--commit", "c0ffee"}, {"--build", "http://ci.example/runs/1"}, {"--sbom", "sha256:5"},
	} {
		arguments := append([]string{"--record", path, "--version", "v0.3.2", "--digest", later}, refused...)
		if status := run(arguments, now, &stdout, &stderr); status != exitFailure {
			t.Errorf("%v: status %d; want refused", refused, status)
		}
	}
	if status := run([]string{
		"--record", path, "--version", "v0.3.2", "--digest", later, "--commit", commit,
		"--build", "https://ci.example/runs/2", "--sbom", sbom,
	}, now, &stdout, &stderr); status != exitSuccess {
		t.Fatalf("a release with its provenance: %d %s", status, stderr.String())
	}
	record, err := release.Read(path)
	if err != nil {
		t.Fatal(err)
	}
	want := release.Provenance{Commit: commit, Build: "https://ci.example/runs/2", SBOM: sbom}
	if record.Sequence != 2 || record.Provenance["v0.3.2"] != want || !record.Provenance["v0.3.1"].IsEmpty() {
		t.Errorf("the record is %+v; want v0.3.2's provenance %+v, sequence 2, v0.3.1 none", record, want)
	}
}

// A release names its install script's hash (D811); once one has, a release after it with none is
// refused, so no release reaches households without the script they fetch from it. Before any had
// one, a release with none is written.
func TestRun_RefusesAReleaseWithNoInstallScriptOnceOneHadOne(t *testing.T) {
	t.Parallel()
	path := filepath.Join(t.TempDir(), "release")
	install := "sha256:" + strings.Repeat("9", 64)
	now := time.UnixMilli(1_800_000_000_000)
	var stdout, stderr bytes.Buffer
	for _, each := range []struct {
		arguments []string
		want      int
	}{
		{
			[]string{"--version", "v0.3.1", "--digest", "sha256:" + strings.Repeat("1", 64), "--id", "op1-x"},
			exitSuccess,
		},
		{
			[]string{"--version", "v0.3.2", "--digest", "sha256:" + strings.Repeat("2", 64), "--install", install},
			exitSuccess,
		},
		{[]string{"--version", "v0.3.3", "--digest", "sha256:" + strings.Repeat("3", 64)}, exitFailure},
		{
			[]string{"--version", "v0.3.3", "--digest", "sha256:" + strings.Repeat("3", 64), "--install", "sha256:9"},
			exitFailure,
		},
	} {
		arguments := append([]string{"--record", path, "--root-version", "1"}, each.arguments...)
		if status := run(arguments, now, &stdout, &stderr); status != each.want {
			t.Errorf("%v: status %d; want %d (%s)", each.arguments, status, each.want, stderr.String())
		}
	}
	record, err := release.Read(path)
	if err != nil {
		t.Fatal(err)
	}
	if record.Latest != "v0.3.2" || record.Provenance["v0.3.2"].Install != install {
		t.Errorf("the record is %+v; want v0.3.2 the latest, its install script %s", record, install)
	}
}
