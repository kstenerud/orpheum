// SPDX-License-Identifier: AGPL-3.0-or-later

// Command release-sbom writes a release's software bill of materials (D810 §1): CycloneDX 1.6 JSON
// listing the Go modules the release's binary was built with, as the binary records them, the web
// client's npm packages, as its lock file pins them, and the image's Debian packages, as its dpkg
// status file says they are installed. The release workflow runs it on the image's binary and status
// file:
//
//	go run ./cmd/release-sbom --binary <the image's /usr/local/bin/orpheum> \
//	  --lock web/package-lock.json --version v0.4.0 --out sbom.cdx.json \
//	  [--dpkg <the image's /var/lib/dpkg/status>] [--serial urn:uuid:…] [--timestamp 2026-12-23T09:00:00Z]
//
// and prints the file's hash, sha256:…, which release-record's --sbom writes into the signed record.
// It is written with the standard library alone, so no generator is a dependency (D810 §1).
//
// # Invariants
//
//   - The same binary, lock file and flags write the same bytes: components sorted, no time unless
//     --timestamp gives one, the serial number derived from the content unless --serial gives one.
//     TestRun_WritesTheSameBytesForTheSameInputs, TestRun_WritesTheSerialNumberAndTimeGiven.
//   - Every Go module the binary records, the replacement where one is replaced, and the Go standard
//     library are components with a pkg:golang purl, a module's go.sum hash a property (CycloneDX
//     names no h1 algorithm). TestGoComponents_AreEveryModuleTheBinaryRecords.
//   - Every npm package the lock file pins is a component with a pkg:npm purl, a scope's @ encoded,
//     its integrity a hash in hexadecimal, a development one marked and scoped excluded; the root,
//     the workspaces and their links are not. TestNPMComponents_AreEveryPackageTheLockPins.
//   - Every Debian package the status file says is installed is a component with a pkg:deb/debian
//     purl naming its architecture; one removed with its configuration kept is not (D812 §6).
//     TestDebComponents_AreEveryPackageTheStatusFileSaysIsInstalled.
//   - The metadata names what of the image the components leave out: FFmpeg, a pinned build and no
//     package, and the host's kernel and drivers always, the Debian packages when no status file is
//     given (D812 §6). TestRun_SaysWhatOfTheImageItDoesNotList.
//   - A file that is no Go binary, a lock file of another version, or a status file naming no
//     installed package writes nothing and exits non-zero. TestRun_RefusesWhatItCannotRead.
//
// # Read before changing
//
//   - D810; D812 §6; CycloneDX 1.6's JSON schema; the purl specification's golang, npm and deb types.
//
// # Where to change
//
//   - main.go: the flags and the file; bom.go: the document; golang.go, npm.go and dpkg.go: each
//     ecosystem.
package main
