// SPDX-License-Identifier: AGPL-3.0-or-later

// Command release-record writes a release into the unsigned release record (security-updates.md
// Part A; discovery/release), as the release workflow runs it at each release:
//
//	go run ./cmd/release-record --record release --version v0.3.2 --digest sha256:… \
//	  [--security "what the release fixes, in a sentence for an admin"] [--pull registry.example/orpheum] \
//	  [--needs discovery-core=2]... [--needs-of-source]   (what the release needs of the discovery,
//	  D586 §4; --needs-of-source, which the workflow passes, is the protocol major the source speaks)
//	  [--id op1-… --root-version <n>]   (for a record made new, or after a rotation)
//	  [--commit <40 hex>] [--build https://…] [--sbom sha256:…]   (where the release came from, D810 §2:
//	  its source commit, the run that built it, and release-sbom's hash of its SBOM)
//	  [--install sha256:…]   (the hash of the install script the release attaches, D812 §1)
//	  [--schema-of-source]   (the database schema the release runs, which the workflow passes, D852 §3)
//
// It withdraws a release, the owner's advice given every time and never a default (D852 §3), and
// undoes a withdrawal:
//
//	go run ./cmd/release-record --record release --withdraw v0.3.2 --why "one line for an admin" \
//	  --advice wait|update|back=v0.3.1|stop [--advice-text "the owner's own line, after or alone"]
//	go run ./cmd/release-record --record release --restore v0.3.2
//
// and says how to sign it with an everyday key of the publisher root: `ssh-keygen -Y sign -n
// orpheum-release-v1`, then `go run ./cmd/discovery-sign check --kind release`, which publishes it. It
// is a program of its own, not a subcommand of `orpheum`, since no household runs it; it is Go, not a
// script, so the record is written by the very type a core reads it with.
//
// # Invariants
//
//   - A release is written into the record by release.Record.Released, dated, its sequence one more;
//     a release older than the latest, or a version given another digest, writes nothing and exits
//     non-zero; a written record says how to sign it.
//     TestRun_WritesEachReleaseIntoTheRecordAndRefusesAnOlderOne.
//   - A --root-version older than the record's own writes nothing and exits non-zero, in the workflow
//     and not at the signing. TestRun_RefusesARootVersionOlderThanTheRecords.
//   - What a release needs of the discovery is written with it; a need that is no
//     <boundary>=<major>, and a security release needing more than the release before it, write
//     nothing and exit non-zero (D586 §8). TestRun_WritesWhatAReleaseNeedsOfTheDiscovery.
//   - With --needs-of-source a release needs a discovery that answers the protocol major its source
//     speaks, so no person writes the number at a release (principles §17).
//     TestRun_WritesTheProtocolMajorItsSourceSpeaksAsTheReleasesNeed.
//   - Where a release came from, its --commit, --build and --sbom, is written with it, each optional;
//     one given that is not well formed writes nothing and exits non-zero (D810 §2).
//     TestRun_WritesWhereAReleaseCameFrom.
//   - Once a release has named an install script, a release with none, or with one not well formed,
//     writes nothing and exits non-zero (D812 §2).
//     TestRun_RefusesAReleaseWithNoInstallScriptOnceOneHadOne.
//   - --withdraw writes the owner's advice, --advice-text alone the owner's own; a withdrawal without
//     advice writes nothing and exits non-zero; --restore undoes one; --schema-of-source writes the
//     schema of the source (D852). TestRun_WithdrawsWithTheOwnersAdviceAndRestores.
//
// # Read before changing
//
//   - docs/contributors/design/plans/security-updates.md; D393 §2; D810; D812; D852.
//
// # Where to change
//
//   - main.go: the flags; withdraw.go: withdrawing and restoring; discovery/release: the record and a
//     release's change to it.
package main
