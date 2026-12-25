// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"bytes"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/discovery/release"
	"github.com/kstenerud/orpheum/internal/store"
)

// A release written with --schema-of-source names the schema of the source; --withdraw writes the
// owner's advice, back=<tag> going back and --advice-text alone the owner's own, and refuses a
// withdrawal with none, writing nothing; --restore undoes it. Each says how to sign (D852).
func TestRun_WithdrawsWithTheOwnersAdviceAndRestores(t *testing.T) {
	t.Parallel()
	path := filepath.Join(t.TempDir(), "release")
	now := time.UnixMilli(1_800_000_000_000)
	for _, arguments := range [][]string{
		{
			"--record", path, "--version", "v0.3.1", "--digest", "sha256:" + strings.Repeat("e", 64),
			"--id", "op1-publisher", "--root-version", "1", "--schema-of-source",
		},
		{"--record", path, "--version", "v0.3.2", "--digest", "sha256:" + strings.Repeat("f", 64)},
		{"--record", path, "--withdraw", "v0.3.2", "--why", "a scan loses watched marks", "--advice", "back=v0.3.1"},
	} {
		var stdout, stderr bytes.Buffer
		if status := run(arguments, now, &stdout, &stderr); status != exitSuccess {
			t.Fatalf("run(%v) = %d, %s", arguments, status, stderr.String())
		}
		if !strings.Contains(stdout.String(), "ssh-keygen -Y sign -n orpheum-release-v1") {
			t.Errorf("run said %q; want the command that signs the record", stdout.String())
		}
	}
	record := readRecord(t, path)
	schema, err := store.SchemaVersion()
	if err != nil {
		t.Fatal(err)
	}
	advice := record.Withdrawn["v0.3.2"].Advice
	if record.Latest != "v0.3.1" || advice.Kind != release.AdviceBack || advice.Back != "v0.3.1" ||
		record.Schemas["v0.3.1"] != schema || record.Schemas["v0.3.2"] != 0 {
		t.Errorf("the record is %+v; want v0.3.2 withdrawn back to v0.3.1, v0.3.1's schema %d", record, schema)
	}
	assertRuns(t, path, now, exitSuccess, "--withdraw", "v0.3.2", "--why", "w", "--advice-text", "hold on")
	if record = readRecord(t, path); record.Withdrawn["v0.3.2"].Advice != (release.Advice{
		Kind: release.AdviceOwn, Words: "hold on",
	}) {
		t.Errorf("--advice-text alone: %+v; want the owner's own words", record.Withdrawn["v0.3.2"].Advice)
	}
	assertRuns(t, path, now, exitFailure, "--withdraw", "v0.3.2", "--why", "no advice")
	assertRuns(t, path, now, exitFailure, "--withdraw", "v0.3.2", "--restore", "v0.3.2", "--advice", "wait")
	if again := readRecord(t, path); again.Sequence != record.Sequence {
		t.Errorf("a refused withdrawal wrote sequence %d; want %d kept", again.Sequence, record.Sequence)
	}
	assertRuns(t, path, now, exitSuccess, "--restore", "v0.3.2")
	if record = readRecord(t, path); record.Latest != "v0.3.2" || record.IsWithdrawn("v0.3.2") {
		t.Errorf("restored: %+v; want v0.3.2 latest again", record)
	}
}

// readRecord is the record at path.
func readRecord(t *testing.T, path string) release.Record {
	t.Helper()
	record, err := release.Read(path)
	if err != nil {
		t.Fatal(err)
	}
	return record
}

// assertRuns runs the tool on the record at path with arguments and checks it exits with want.
func assertRuns(t *testing.T, path string, now time.Time, want int, arguments ...string) {
	t.Helper()
	var stdout, stderr bytes.Buffer
	if status := run(append([]string{"--record", path}, arguments...), now, &stdout, &stderr); status != want {
		t.Errorf("run(%v) = %d, %s; want %d", arguments, status, stderr.String(), want)
	}
}
