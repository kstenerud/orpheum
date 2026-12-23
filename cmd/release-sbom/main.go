// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"crypto/sha256"
	"debug/buildinfo"
	"encoding/hex"
	"flag"
	"fmt"
	"io"
	"os"
	"regexp"
	"time"
)

// Exit statuses: a usage error is told apart from a file it could not read or write.
const (
	exitSuccess = 0
	exitFailure = 1
	exitUsage   = 2
)

// serialPattern is a serial number as CycloneDX takes one.
var serialPattern = regexp.MustCompile(`^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

func main() {
	os.Exit(run(os.Args[1:], os.Stdout, os.Stderr))
}

// run writes the SBOM its arguments name, prints its hash, and returns the exit status.
func run(arguments []string, stdout, stderr io.Writer) int {
	flags := flag.NewFlagSet("release-sbom", flag.ContinueOnError)
	flags.SetOutput(stderr)
	binary := flags.String("binary", "", "the release's built Go binary, whose modules it lists (required)")
	lock := flags.String("lock", "", "the web client's lock file, web/package-lock.json (required)")
	tag := flags.String("version", "", "the release's tag, v0.4.0 (required)")
	out := flags.String("out", "", "the SBOM's file, sbom.cdx.json (required)")
	serial := flags.String("serial", "", "the SBOM's serial number, urn:uuid:...; omitted, one derived from "+
		"its content, so the same inputs write the same bytes")
	timestamp := flags.String("timestamp", "", "when the SBOM was made, RFC 3339; omitted, none, so the same "+
		"inputs write the same bytes")
	if err := flags.Parse(arguments); err != nil || *binary == "" || *lock == "" || *tag == "" || *out == "" ||
		flags.NArg() != 0 {
		return write(stderr, "usage: release-sbom --binary <file> --lock <package-lock.json> --version <tag> "+
			"--out <sbom.cdx.json> [--serial <urn:uuid:...>] [--timestamp <RFC 3339>]\n", exitUsage)
	}
	if *serial != "" && !serialPattern.MatchString(*serial) {
		return write(stderr, fmt.Sprintf("release-sbom: --serial %q is no urn:uuid:<uuid> in lower case\n", *serial),
			exitUsage)
	}
	if *timestamp != "" {
		if _, err := time.Parse(time.RFC3339, *timestamp); err != nil {
			return write(stderr, fmt.Sprintf("release-sbom: --timestamp: %v\n", err), exitUsage)
		}
	}
	written, err := sbom(*binary, *lock, *tag, *timestamp, *serial)
	if err == nil {
		err = os.WriteFile(*out, written, 0o644) //nolint:gosec // published beside the release: it holds no secret
	}
	if err != nil {
		return write(stderr, fmt.Sprintf("release-sbom: %v\n", err), exitFailure)
	}
	sum := sha256.Sum256(written)
	return write(stdout, "sha256:"+hex.EncodeToString(sum[:])+"\n", exitSuccess)
}

// sbom is the SBOM of release tag: the modules of the Go binary at binaryPath and the packages the
// lock file at lockPath pins.
func sbom(binaryPath, lockPath, tag, timestamp, serial string) ([]byte, error) {
	info, err := buildinfo.ReadFile(binaryPath)
	if err != nil {
		return nil, fmt.Errorf("read the binary's modules: %w", err)
	}
	contents, err := os.ReadFile(lockPath) //nolint:gosec // the path is the workflow's own
	if err != nil {
		return nil, fmt.Errorf("read the lock file: %w", err)
	}
	npm, err := npmComponents(contents)
	if err != nil {
		return nil, fmt.Errorf("read the lock file %s: %w", lockPath, err)
	}
	return document(tag, info.Main.Path, timestamp, serial, append(goComponents(info), npm...))
}

// write writes text and returns status, or a failure when text could not be written.
func write(writer io.Writer, text string, status int) int {
	if _, err := io.WriteString(writer, text); err != nil {
		return exitFailure
	}
	return status
}
