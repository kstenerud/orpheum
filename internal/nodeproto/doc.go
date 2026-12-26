// SPDX-License-Identifier: AGPL-3.0-or-later

// Package nodeproto is the wire between core and node: the JSON messages of cut-a §4 (hello, the
// status, the commands, and the results and progress of the jobs they carry), the byte socket's
// routes and the probe record, as plain types. The version is the path's (/node/v1, /bytes/v1);
// no message carries one. It holds no logic but what a type says of itself, a method reading its own
// fields (ProbeStream.IsPicture, the one test of a cover both sides need), so both sides can import
// it without importing each other.
//
// # Invariants
//
//   - Imports nothing from the module except internal/platform. Enforced by the depguard rule
//     nodeproto-is-types and TestArch_NodeprotoHasNoLogic.
//   - Every field is camelCase on the wire with an explicit tag. Enforced by tagliatelle and
//     musttag.
//   - A closed set of record or command types is a sum type, and every type switch over it is
//     exhaustive. Enforced by gochecksumtype.
//   - Every hello says the protocol version it speaks (ProtocolVersion), raised with any change the
//     other side would misread (D233 §9). A change to any message's fields, their types or wire
//     names, fails until the version is raised and its shape recorded:
//     TestProtocolVersion_IsRaisedWithAnyChangeToTheWire. So does a route added, moved or dropped,
//     until the version is raised and its routes recorded:
//     TestProtocolVersion_IsRaisedWithAnyChangeToTheRoutes. A change to what a value means is the
//     review's.
//   - Every probe says the ProbeVersion that read it, raised with any change to what the probe says
//     of a file, so a file an older probe read is read again (D535 §1, §2). A fact added or removed
//     fails until it is raised and its facts recorded:
//     TestProbeVersion_IsRaisedWithAnyChangeToWhatTheProbeReads; the wire's shape counts the version,
//     so a raise raises ProtocolVersion too. A change to how a fact is read is the review's.
//   - Every probe says the ProbeShapeVersion it is spelled at, raised with any change to its fields,
//     a rename, a unit or a move among them, which a step upgrades a kept probe through and reads no
//     file (D868 §1). A change to the probe's fields fails until it is raised and its shape recorded:
//     TestProbeShapeVersion_IsRaisedWithAnyChangeToHowTheProbeIsSpelled; its step and golden,
//     internal/core/library's TestDecodeProbe_EachShapeUpgradesToTheNewest.
//   - Each thing the node makes has a recipe (recipe.go), raised with any change to the FFmpeg
//     arguments it is made by, and named in the key of what it made, so what an older recipe made is
//     never served as the new one's (D536 §1, §2). Each recipe's first version adds nothing to a key
//     (D536 §4). Its arguments for each of a fixed set of commands are recorded at the version
//     wanted of the file it stands for, a change failing until a raise concerning it records it
//     (D649 §7): TestChunkRecipes_HoldEachRaiseToTheFilesItConcerns (internal/node/chunks),
//     TestFrameStillRecipe_HoldsEachRaiseToTheFilesItConcerns (internal/node/artwork),
//     TestLoudnessRecipe_HoldsEachRaiseToTheTracksItConcerns (internal/node/readthrough); the wire's
//     shape counts every recipe, so a raise raises ProtocolVersion too. A change to what the node
//     does with FFmpeg's output is the review's.
//   - How much of a node's work runs at once, its slots and its devices' readers, is one table,
//     Limits, which the core's exchanges and the node's work list both read, so a default is never
//     spelled twice (node-work-design-2026-12-07 D10): TestLimits_TheCoreAndTheAgentReadTheOneTable,
//     TestLimits_ANamedDeviceHasItsLimitAndAnUnnamedOneTheTables.
//   - Which work runs in the idle scheduling class is one list, Work.RunsIdle, which the core's
//     tiers, the node's work list and the makers that start its runs all read, so a maker moved out
//     of the idle class leaves it on both sides at once (D739, D750 §2); a probe read again
//     (ReadProbe) is among it, the slow pass at idle of D868 §3:
//     TestRunsIdle_TheCoreTheWorkListAndTheMakersReadTheOneList,
//     TestRunsIdle_IsATrickplayRunAndALookAtThePixels.
//   - A command and a result name their job, and the attempt at it (its token), in the envelope
//     alone, and the node answers every job on one path (D234 §2, D238 §2).
//     TestEnvelope_AJobIsNamedByTheEnvelopeAloneNeverByWhatItCarries.
//
// # Read before changing
//
//   - D240: a scan is a listing and an examining, each a job, whose records are a result's.
//   - D100: a command names its target by path and payload hash.
//   - D107: the node channel is authenticated by socket permissions in Cut A.
//   - D234 §2: the core sends requests the node answers, each matched by id.
//   - D127: the node dials out; the file channel is deleted (D193).
//   - D85: the node protocol is under the compatibility contract.
//   - docs/contributors/design/plans/cut-a.md §4.
//
// # Where to change
//
//   - One file per feature, each holding both directions: hello.go, report.go (the scan records and
//     the node's status), listing.go (a scan's list and examine commands and their answers),
//     commands.go (the long-poll, each command naming its job), result.go (the node's word on how
//     an attempt ended, on one path), progress.go (its word on where one is, best effort, on
//     another), and artwork.go, chunks.go, subtitle.go, readthrough.go, repeats.go and
//     trickplay.go, each a command's payload and its answer's; speedtrial.go, a row of the
//     node's start-up speed trials, which its status carries; trickplay.go also posts each sheet a
//     run finishes, a piece, on a path of its own. stall.go: what a node saw of an FFmpeg run it
//     stopped as stalled, which
//     those answers carry. bytes.go names a file on the node's byte socket. probe.go: the probe
//     record a scan reports and the core keeps; limits.go, how much of a node's work runs at once;
//     idle.go, which work runs in the idle scheduling class;
//     shape.go, the size a probed picture is shown at
//     (D579).
package nodeproto
