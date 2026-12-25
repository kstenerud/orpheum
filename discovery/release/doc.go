// SPDX-License-Identifier: AGPL-3.0-or-later

// Package release is the release record (security-updates.md Part A; D393 §2; the root key audit's
// §3.1): signed by a key of Orpheum's publisher root, a chain of its own compiled into every binary,
// never a discovery's. The release workflow writes it (`go run ./cmd/release-record`), the owner signs
// it (`ssh-keygen -Y sign`, then `go run ./cmd/discovery-sign check`), and every discovery and the
// publisher's own places serve it at RecordPath beside the publisher's chain. A core follows that
// chain, opens the record, and takes what it says of its own version; the install's bootstrap checks
// it with ssh-keygen before it runs any image. A public building block (D275 §1).
//
// The record, in the strict line format:
//
//	orpheum-signed release 1
//	id op1-…
//	root-version 3
//	sequence 57
//	issued 2026-11-02T09:00:00Z
//	expires 2026-12-02T09:00:00Z
//	latest v0.4.0
//	image v0.4.0 sha256:…        (each release's multi-architecture image digest, newest first)
//	pending v0.3.2 v0.4.0 <summary>   (a fix a version lacks: version, fixed in, what it fixes)
//	needs v0.4.0 discovery-core=2     (what a release needs of the discovery: <boundary>=<major>...)
//	commit v0.4.0 <40 hex>            (the source commit a release was built from, D810 §2)
//	build v0.4.0 https://…            (the run that built its image)
//	sbom v0.4.0 sha256:…              (its sbom.cdx.json's hash)
//	install v0.4.0 sha256:…           (its orpheum-install.sh's hash, D811)
//	withdrawn v0.4.0 <time> <why>     (a release the owner withdrew, D852 §1)
//	advice v0.4.0 back v0.3.2 <words> (what an admin on it should do: wait, update, back <tag>, stop, own)
//	schema v0.3.2 96                  (a release's database schema version, D852 §3)
//	pull ghcr.io/kstenerud/orpheum    (where an image may be pulled: mirrors, the digest is the release)
//	location https://…                (where the record is served)
//
// # Invariants
//
//   - A core is told of its own version and nothing else: the latest, its digest and where to pull
//     it only when the latest is newer, and its version's own pending fix, or, older than every
//     release named, the oldest's. TestFor_TellsACoreOfItsOwnVersionAlone.
//   - The record names its newest KeptReleases releases alone, a security summary and a build's URL
//     bounded, so however many releases come it stays under half the signed format's cap; a core
//     keeps each digest it has seen, so a release dropped is not one changed.
//     TestReleased_TheRecordNamesItsNewestReleasesAloneAndStaysUnderTheCap.
//   - A record is taken only signed by the publisher's chain in the release namespace, naming its id
//     and a root version it has reached, never a discovery's chain; it reads back as written.
//     TestOpen_ARecordIsTakenOnlySignedByThePublishersKey, TestWrite_ReadsBackWhatItWrote.
//   - A released version's digest never changes. TestReleased_AVersionsDigestNeverChanges.
//   - A security release marks every older release lacking a fix; an older release, a tag that is
//     none and a digest that is none are refused; each release dates the record and adds one to its
//     sequence. TestReleased_ASecurityFixMarksEveryOlderReleaseThatLacksOne.
//   - What a release needs of the discovery (D586 §4) is a plain line, the format staying 1, so a
//     core that predates it skips it; a release that needs nothing has none. A discovery meets a need
//     when it names the boundary and speaks the major, and nothing else meets one.
//     TestNeeds_AreWrittenAsAPlainLineThatAnOlderCoreSkips,
//     TestNeeds_AreMetByADiscoverySpeakingEachMajorNeeded.
//   - A need a core cannot read is a need not met, holding its release back, never a record refused;
//     the writer still refuses one (ParseNeeds, D785 §4).
//     TestParse_ANeedTheCoreCannotReadIsNotMetAndTheRecordStillHolds.
//   - A security release never needs more of the discovery than the release before it (D586 §8).
//     TestNeeding_ASecurityReleaseNeverNeedsMoreThanTheReleaseBeforeIt.
//   - A release's provenance, its source commit, build, SBOM hash and install script's hash (D810 §2,
//     D811), is plain lines, the format staying 1, so a core that predates them skips them. A core
//     decides nothing from them (D810 §3), so a line it cannot read never refuses the record: a value
//     is kept as written, and a line naming no release, with no value, or a release again is dropped;
//     the writer refuses a part not well formed. TestProvenance_IsWrittenAsPlainLinesThatAnOlderCoreSkips,
//     TestProvenance_ALineNotReadIsKeptOrDroppedNeverRefused,
//     TestBuilt_KeepsWhatIsNotGivenAndRefusesWhatIsNotWellFormed.
//   - A released version's source commit, once the record names it, is refused another; its build's
//     URL may be replaced, a retried run's (D813). TestBuilt_ARecordedCommitNeverChangesButTheBuildMay.
//   - A withdrawal is the next record (D852 §1): the latest moves back to the newest release not
//     withdrawn, the withdrawn release's image kept, so its digest still never changes; it is undone
//     by the next. TestWithdrawing_MovesTheLatestBackAndKeepsTheImage.
//   - Every withdrawal carries the owner's advice, never a default, which the record can follow
//     (D852 §3); the last release not withdrawn is never withdrawn, and a withdrawn version is never
//     released again. Releasing a newer version advises every withdrawn release before it to update
//     to it (§4). TestWithdrawing_RefusesAWithdrawalWithNoAdviceOrOneItCannotFollow,
//     TestWithdrawing_NeverLeavesNoReleaseAndNeverAdvisesAWithdrawnOne,
//     TestReleased_AdvisesTheWithdrawnToUpdateAndNeverReleasesThemAgain.
//   - A core on a withdrawn release is told when, why and the advice, and, advised back, the older
//     release's digest and schema; no other core is told of it.
//     TestFor_TellsACoreOnAWithdrawnReleaseWhatTheOwnerAdvises.
//   - The withdrawal and schema lines are plain lines, the format staying 1, which a core that
//     predates them skips; a line a core cannot read is dropped, never the record refused; with them
//     the record stays under half the cap. TestWithdrawn_IsWrittenAsPlainLinesThatAnOlderCoreSkips,
//     TestWithdrawing_TheRecordStaysUnderTheCap.
//   - Versions are compared as semantic versions, a pre-release before its release.
//     TestCompare_OrdersAsSemanticVersions.
//   - Imports nothing from internal/. Enforced by TestArch_PublicPackagesImportNothingInternal.
//
// # Read before changing
//
//   - docs/contributors/design/plans/security-updates.md; D393 §2, §6, §8; the audit's F2, F4, F11.
//   - D586 §4, §8: a core is offered no release its discovery does not support.
//   - D810: a release's provenance in its record; D813: its commit never changes.
//   - D852: withdrawing a release, with the owner's advice.
//
// # Where to change
//
//   - release.go: the record, its lines, opening a signed one, telling a core, a release's change.
//   - needs.go: what a release needs of the discovery, and whether a discovery meets it.
//   - provenance.go: where a release came from, its commit, build and SBOM hash.
//   - withdrawn.go: withdrawing a release, its advice, and each release's database schema.
//   - prune.go: the newest releases kept, and the fix a release dropped lacks.
//   - version.go: comparing versions.
package release
