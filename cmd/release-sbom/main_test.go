// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"bytes"
	"crypto/sha256"
	"crypto/sha512"
	"debug/buildinfo"
	"encoding/hex"
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"runtime/debug"
	"slices"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/pkg/strictjson"
)

const fixtureLock = "testdata/lock.json"

// thisBinary is the test's own binary, a Go binary whose modules it records.
func thisBinary(t *testing.T) string {
	t.Helper()
	path, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	return path
}

// written runs release-sbom with arguments and the out file, and is the file and what it printed.
func written(t *testing.T, arguments ...string) (contents []byte, printed string) {
	t.Helper()
	out := filepath.Join(t.TempDir(), "sbom.cdx.json")
	var stdout, stderr bytes.Buffer
	if status := run(append(arguments, "--out", out), &stdout, &stderr); status != exitSuccess {
		t.Fatalf("run(%v) = %d, %s", arguments, status, stderr.String())
	}
	contents, err := os.ReadFile(out)
	if err != nil {
		t.Fatal(err)
	}
	return contents, stdout.String()
}

// The same binary, lock file and flags write the same bytes, numbered by their content and dated by
// none, and the hash printed is the file's.
func TestRun_WritesTheSameBytesForTheSameInputs(t *testing.T) {
	t.Parallel()
	inputs := []string{"--binary", thisBinary(t), "--lock", fixtureLock, "--version", "v0.4.0"}
	first, printed := written(t, inputs...)
	again, _ := written(t, inputs...)
	sum := sha256.Sum256(first)
	if !bytes.Equal(first, again) || printed != "sha256:"+hex.EncodeToString(sum[:])+"\n" {
		t.Errorf("two runs wrote %d and %d bytes, equal %v, and printed %q; want the same bytes and their hash",
			len(first), len(again), bytes.Equal(first, again), printed)
	}
	document := readDocument(t, first)
	if document.BOMFormat != "CycloneDX" || document.SpecVersion != "1.6" || document.Metadata.Timestamp != "" ||
		!serialPattern.MatchString(document.SerialNumber) || document.Metadata.Component.Version != "v0.4.0" ||
		document.Metadata.Component.Name != "orpheum" {
		t.Errorf("the document is %+v; want CycloneDX 1.6 of orpheum v0.4.0, undated, with a serial number",
			document.Metadata)
	}
	info, err := buildinfo.ReadFile(thisBinary(t))
	if err != nil {
		t.Fatal(err)
	}
	toolchain, _, _ := strings.Cut(info.GoVersion, " ")
	if purls := purlsOf(document); !slices.Contains(purls, golangPURL("std", toolchain)) ||
		len(purls) != 1+len(info.Deps)+4 || !slices.IsSorted(purls) {
		t.Errorf("the components are %v; want, sorted, the Go standard library, the binary's %d modules and the "+
			"lock's four packages", purls, len(info.Deps))
	}
	other, _ := written(t, "--binary", thisBinary(t), "--lock", fixtureLock, "--version", "v0.4.1")
	if strings.Contains(string(other), document.SerialNumber) {
		t.Error("another release was numbered the same; want its serial number derived from its content")
	}
}

// A serial number and a time given are written as given.
func TestRun_WritesTheSerialNumberAndTimeGiven(t *testing.T) {
	t.Parallel()
	inputs := []string{"--binary", thisBinary(t), "--lock", fixtureLock, "--version", "v0.4.0"}
	serial := "urn:uuid:01234567-89ab-cdef-0123-456789abcdef"
	given, _ := written(t, append(inputs, "--serial", serial, "--timestamp", "2026-12-23T09:00:00Z")...)
	if !strings.Contains(string(given), `"serialNumber": "`+serial+`"`) ||
		!strings.Contains(string(given), `"timestamp": "2026-12-23T09:00:00Z"`) {
		t.Errorf("the document %s; want the serial number and time given", given)
	}
}

// readDocument is the SBOM written.
func readDocument(t *testing.T, written []byte) bom {
	t.Helper()
	var document bom
	if err := strictjson.Unmarshal(written, &document); err != nil {
		t.Fatal(err)
	}
	return document
}

// purlsOf are the purls of the document's components, in its order.
func purlsOf(document bom) []string {
	purls := make([]string, 0, len(document.Components))
	for _, each := range document.Components {
		purls = append(purls, each.PURL)
	}
	return purls
}

// Every module the binary records is a component with its purl and its go.sum hash as a property, a
// replacement in place of what it replaces, and the Go standard library at the toolchain's version.
func TestGoComponents_AreEveryModuleTheBinaryRecords(t *testing.T) {
	t.Parallel()
	info, err := debug.ParseBuildInfo(strings.Join([]string{
		"path\texample.com/product/cmd/product",
		"mod\texample.com/product\t(devel)\t",
		"dep\texample.com/old\tv1.0.0\th1:old=",
		"=>\texample.com/new\tv1.1.0\th1:new=",
		"dep\tgithub.com/Upper/Case\tv2.0.0+incompatible\th1:up=",
		"",
	}, "\n"))
	if err != nil {
		t.Fatal(err)
	}
	info.GoVersion = "go1.26.0 X:nocoverageredesign" // ReadFile reads it from the binary, not the text
	sum := func(value string) []property { return []property{{Name: goSumProperty, Value: value}} }
	want := []component{
		library("std", "go1.26.0", "pkg:golang/std@go1.26.0"),
		{
			Type: "library", BOMRef: "pkg:golang/example.com/new@v1.1.0", Name: "example.com/new", Version: "v1.1.0",
			PURL: "pkg:golang/example.com/new@v1.1.0", Properties: sum("h1:new="),
		},
		{
			Type: "library", BOMRef: "pkg:golang/github.com/Upper/Case@v2.0.0%2Bincompatible",
			Name: "github.com/Upper/Case", Version: "v2.0.0+incompatible",
			PURL: "pkg:golang/github.com/Upper/Case@v2.0.0%2Bincompatible", Properties: sum("h1:up="),
		},
	}
	if got := goComponents(info); !reflect.DeepEqual(got, want) {
		t.Errorf("goComponents = %+v; want %+v", got, want)
	}
}

// Every package the lock pins under node_modules is a component: a scope's @ encoded in its purl,
// its integrity in hexadecimal, a development package marked and scoped excluded, one installed twice
// a single component that is development only when each install is; the root, a workspace and a link
// are none.
func TestNPMComponents_AreEveryPackageTheLockPins(t *testing.T) {
	t.Parallel()
	contents, err := os.ReadFile(fixtureLock)
	if err != nil {
		t.Fatal(err)
	}
	got, err := npmComponents(contents)
	if err != nil {
		t.Fatal(err)
	}
	byPURL := map[string]component{}
	for _, each := range got {
		byPURL[each.PURL] = each
	}
	runtimeSum, leftPadSum := sha512.Sum512([]byte("runtime")), sha512.Sum512([]byte("left-pad"))
	development := []property{{Name: developmentProperty, Value: "true"}}
	want := map[string]component{
		"pkg:npm/%40scope/runtime@2.0.0": {
			Type: "library", BOMRef: "pkg:npm/%40scope/runtime@2.0.0", Name: "@scope/runtime", Version: "2.0.0",
			PURL: "pkg:npm/%40scope/runtime@2.0.0", Hashes: []hash{{"SHA-512", hex.EncodeToString(runtimeSum[:])}},
		},
		"pkg:npm/left-pad@1.3.0": {
			Type: "library", BOMRef: "pkg:npm/left-pad@1.3.0", Name: "left-pad", Version: "1.3.0", Scope: "excluded",
			PURL: "pkg:npm/left-pad@1.3.0", Hashes: []hash{{"SHA-512", hex.EncodeToString(leftPadSum[:])}},
			Properties: development,
		},
		"pkg:npm/shared@1.0.0": {
			Type: "library", BOMRef: "pkg:npm/shared@1.0.0", Name: "shared", Version: "1.0.0",
			PURL: "pkg:npm/shared@1.0.0", Hashes: []hash{{"SHA-1", "d18aac96b905b4b3c839891b7a91c9414149514c"}},
		},
		"pkg:npm/tool@0.1.0": {
			Type: "library", BOMRef: "pkg:npm/tool@0.1.0", Name: "tool", Version: "0.1.0", Scope: "excluded",
			PURL: "pkg:npm/tool@0.1.0", Properties: development,
		},
	}
	if len(got) != len(want) || !reflect.DeepEqual(byPURL, want) {
		t.Errorf("npmComponents = %+v; want %+v", got, want)
	}
}

// A file that is no Go binary, a lock file of another version, and a malformed serial number or time
// write nothing and exit non-zero.
func TestRun_RefusesWhatItCannotRead(t *testing.T) {
	t.Parallel()
	directory := t.TempDir()
	oldLock := filepath.Join(directory, "old.json")
	if err := os.WriteFile(oldLock, []byte(`{"lockfileVersion": 1, "dependencies": {}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := npmComponents([]byte(`{"lockfileVersion": 1}`)); !errors.Is(err, ErrNotALock) {
		t.Errorf("a lock of version 1: %v; want ErrNotALock", err)
	}
	for _, each := range []struct {
		arguments []string
		status    int
	}{
		{[]string{"--binary", fixtureLock, "--lock", fixtureLock}, exitFailure},
		{[]string{"--binary", thisBinary(t), "--lock", oldLock}, exitFailure},
		{[]string{"--binary", thisBinary(t), "--lock", fixtureLock, "--serial", "1234"}, exitUsage},
		{[]string{"--binary", thisBinary(t), "--lock", fixtureLock, "--timestamp", "yesterday"}, exitUsage},
		{[]string{"--binary", thisBinary(t), "--lock", fixtureLock, "--version", ""}, exitUsage},
	} {
		out := filepath.Join(directory, "sbom.cdx.json")
		var stdout, stderr bytes.Buffer
		arguments := append([]string{"--version", "v0.4.0", "--out", out}, each.arguments...)
		if status := run(arguments, &stdout, &stderr); status != each.status {
			t.Errorf("%v: status %d, %s; want %d", each.arguments, status, stderr.String(), each.status)
		}
		if _, err := os.Stat(out); !errors.Is(err, os.ErrNotExist) {
			t.Errorf("%v: wrote the SBOM; want nothing written", each.arguments)
		}
	}
}
