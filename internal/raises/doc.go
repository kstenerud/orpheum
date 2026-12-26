// SPDX-License-Identifier: AGPL-3.0-or-later

// Package raises is each kind of derived work's raises (D649): its versions, why each was raised and
// which files each concerns, said as values of the facts a file's kept probe holds. The version a
// file's work is wanted at is the newest raise that concerns it, so a raise that mends how one kind
// of file is read or drawn makes the work of those files again, and no other's. The raises are data,
// raises.json, embedded, which the release script can read too: a concern can be printed, logged
// and checked. It is also the one flattening of a probe into named facts (Facts), which the core's
// library compares a probe read again by, and the one choice of a file's main picture
// (MainPicture). The core and the node both import it.
//
// # Invariants
//
//   - Imports nothing of the module but internal/nodeproto and pkg/strictjson, so the core and the
//     node can both import it: the core's and the node's own rules hold through it,
//     TestArch_CoreNeverImportsNode and TestArch_NodeNeverImportsCore.
//   - raises.json lists every kind and only those; each kind's versions rise from a first that
//     concerns every file, so a file no raise concerns keeps the first; each raise says why; and a
//     kind of no file (the search rules, the node's records) concerns nothing. Checked as it is read
//     (Check, which the binary asks before it starts anything):
//     TestRaises_VersionsRiseAndTheFirstConcernsEveryFile,
//     TestRaises_AKindThatIsNotAFilesTakesNoConcern.
//   - A concern names only facts a probe has, by their names in Facts, each with values of its
//     form: TestRaises_AConcernNamesOnlyFactsAProbeHas.
//   - Each kind's newest raise is the version its work is made at, wherever that is said: the
//     node's protocol's constants (nodeproto.ProbeVersion and the recipes), which hold no logic, are
//     checked against it, and every other kind reads its version here (Newest), so a raise is made in
//     one place: TestRaises_EachKindsNewestIsItsConstant.
//   - A file's work is wanted at the newest raise concerning it, never below the first:
//     TestWanted_AFileNoRaiseConcernsKeepsTheOlderVersion, TestWanted_AFileARaiseConcernsWantsIt.
//   - A raise's concern is said in words, every fact and value of it:
//     TestConcernText_SaysWhichFilesInWords.
//   - A probe raise says whether it reads the media or only the output ffprobe wrote (reads), and
//     no other kind's does; a file is read again from its media where any raise owed it reads it
//     (Set.ReadsMedia, D868 §2): TestSet_AProbeRaiseSaysWhetherItReadsTheMedia.
//
// # The language of a concern
//
// A raise's concerns are a list, any one of which concerns a file. A concern names facts, each with
// a list of values, and concerns a file whose every named fact is one of its values. A fact is
// named as Facts names it: "format." and the container's field ("format.formatNames"), "picture."
// and the main picture's stream's ("picture.codec", "picture.video.fieldOrder"), and, for a sound
// track's work, "sound." and the track's ("sound.audio.channelLayout"); FactNames lists them. A
// value is a word as the probe says it, a whole number in decimal, or "true"; a list (the
// container's format names, a stream's dispositions) matches when it holds any listed value; "" is
// a fact the file does not have, as a fact at its zero value is none. A concern sees one picture,
// the main one, and one sound, the one asked of: there is no "any stream".
//
// # Read before changing
//
//   - D649: why a raise names the files it concerns, and the order owed work is made in.
//   - D646: cache.db's parts, discarded one by one, which D649 extends to derived work.
//   - D535, D536: the probe's version and the recipes', which these raises now carry.
//
// # Where to change
//
//   - raises.json: a raise. Add it after the kind's newest, with why and, when it is for some files
//     alone, its concerns; a nodeproto constant of the kind rises with it. A probe raise says what it
//     reads: "output" for a change to how ffprobe's output is parsed, "media" for one to how ffprobe
//     runs (D868 §2).
//   - raises.go: the kinds, how raises.json is read and checked, and how a raise concerns a file.
//   - facts.go: a probe's facts and their names; the main picture.
//   - owed.go: how an owner of a kind says, at a start, how many files owe its work.
//   - set.go: the raises as a value a service is given, the shipped ones or a test's raised past them.
package raises
