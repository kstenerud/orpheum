// SPDX-License-Identifier: AGPL-3.0-or-later

// Package probe runs ffprobe on one file, through execx, and turns its output into the probe
// record the core stores verbatim. Hostile bytes stop here: the core receives only the parsed
// record.
//
// # Invariants
//
//   - ffprobe's JSON is another program's (D458): read by strictjson.Foreign, anything JSON allows
//     within D456's limits, and a tag said twice keeps its first value, as ffprobe shows it
//     (ffprobeOutput). TestParse_ATagSaidTwiceKeepsItsFirstValueAsFfprobeShowsIt.
//   - Imports nothing from internal/core and never touches the database. Enforced by the depguard
//     rule node-boundary and, transitively, TestArch_NodeNeverImportsCore.
//   - Starts no process except through internal/node/execx. Enforced by the depguard rule exec-
//     only-in-execx, the forbidigo rules tagged [exec] and [execve], and
//     TestArch_OnlyExecxImportsOsExec.
//   - Removes, renames and truncates nothing. Enforced by the forbidigo rule tagged [delete].
//   - ffprobe reads the input by the file: protocol only, so no filename is read as a URL or a
//     concat list, or, when the node streams the film, by the fdproxy protocol only, given no
//     path (execx.Film, D330). TestProbe_RunsFFprobeOnTheFileProtocolOnly.
//   - A record is bounded: valid UTF-8, bounded strings, and a file with too many streams or
//     chapters is refused rather than cut short. TestParse_BoundsWhatAHostileFileCanMakeTheNodeReport.
//   - A disc image's main title is told what only the disc says: which disc and title it is, its
//     duration, its chapters where the stream has none, and its streams' languages by identifier,
//     a stream's own kept (D350 §4). TestProbe_ADiscsTitleCarriesWhatOnlyTheDiscSays; with the
//     pinned ffprobe reading both discs' titles through fdproxy,
//     TestProbe_ThePinnedFFprobeReadsADiscsMainTitleServedFromItsImage (integration tier).
//   - The same output always makes the same record, whatever order Go iterates a map in
//     (scanner.md: deleting the node's cache changes nothing it reports).
//     TestParse_IsTheSameRecordEveryTime.
//   - An H.264 or HEVC picture that says it reorders frames (has_b_frames), yet whose every packet
//     among the file's first 200, at least 24 of its own, is shown at its decode time, is marked to be
//     re-timed, judged by the first ffprobe call and those packets alone; nothing else is
//     (design/plans/audio-switch-and-retiming-2026-11-01.md §2.4).
//     TestParse_APictureWhoseBFramesCarryNoDisplayTimesNeedsRetiming,
//     TestParse_JudgesRetimingByTheFirstPacketsAlone; with the pinned ffprobe, on clips flattened as
//     file 5667 is, TestProbe_MarksAPictureWhoseBFramesCarryNoDisplayTimes (integration tier).
//   - A sound whose first packet alone lasts more than a second, each of at least its next 8 a frame
//     (at most 250 ms), is marked with how much longer its first lasts than its second, the stretch
//     the core and the sound made take as a wrong time (D534 §1); nothing else is. It is judged by the
//     file's first 200 packets, or, where they hold its first, lasting seconds, and too few after it,
//     by a second ffprobe call listing its first 25 packets alone, at most 16 tracks so listed: file
//     18306's first 200 hold one of its sound's. A file whose sounds' first packets last a frame lists
//     no track alone. TestParse_ASoundWhoseFirstPacketAloneLastsSecondsIsMarkedWithTheStretch,
//     TestProbe_ASoundWhoseLongFirstPacketTheFirstPacketsCannotJudgeIsListedAlone; with the pinned
//     ffprobe, TestProbe_MarksASoundWhoseFirstPacketAloneLastsSeconds (integration tier).
//   - A film lasts to where its longer track's data really ends, its picture's (not an attached
//     cover's) or its sound's, a sound's less its first packet's stretch, as it plays, never to a
//     container's length saying more or less than is there (D578). Each such track's end
//     (ProbeStream.DataEndMs) is the end of its last packet, read by a further ffprobe call from 5 s
//     before the declared end, then each 4 times longer while a track has no packet in it, to the whole
//     file; a packet ending more than 10 minutes past the declared length is a broken time, not data.
//     A tail that cannot be read keeps the container's length, and a disc's title is not measured.
//     TestProbe_TheFilmLastsToTheRealEndOfItsLongerTrack,
//     TestProbe_ATailHoldingNoPacketOfATrackIsReadLongerToTheWholeFile,
//     TestProbe_APacketFarPastTheDeclaredLengthIsNoEnd, TestWithFilmLength_AStretchedSoundEndsWhereItPlays;
//     with the pinned ffprobe, TestProbe_AFilmLastsToWhereItsLongerTracksDataEnds (integration tier).
//   - When a file says it was recorded is a QuickTime creationdate, else its container's
//     creation_time, else its first video track's, and a clock's zero or a time before 1950 is none
//     (D349 §4). TestParse_TheTimeAFileSaysItWasRecordedAt.
//   - A picture's sample aspect ratio, the shape of one of its pixels, is ffprobe's
//     sample_aspect_ratio as two numbers; a square pixel, none said, "0:1", "N/A" or a term not a
//     positive number at most 65535 is none, read as square (D579).
//     TestParse_APicturesSampleAspectRatioIsReadAndASquareOneIsNone; with the pinned ffprobe,
//     TestProbe_ReadsAPicturesSampleAspectRatio (integration tier).
//   - A picture's field order is ffprobe's field_order, "progressive" and "unknown" read as none, so
//     a picture coded as interlaced fields says so and a progressive one's facts are as before
//     (D645). TestParse_APicturesFieldOrderIsRead; with the pinned ffprobe,
//     TestProbe_ReadsAPicturesFieldOrder (integration tier).
//   - A picture whose stream says it is progressive is read as interlaced where any of the pictures
//     decoded at five places along the film, the middle of each fifth, three packets of its own at
//     each, by a further ffprobe call, is coded as interlaced fields: its field order that picture's,
//     tt or bb. Only the first picture not an attached cover is sampled, and not where its stream says
//     it is interlaced already, nor a disc's title; a sampling that fails leaves the record as it is
//     (the 12-13 batch's item 3, design/research/interlaced-sampling-2026-12-11.md).
//     TestProbe_APictureSaidProgressiveIsInterlacedWhereASampledPictureIsCodedSo,
//     TestProbe_SamplesThePicturesFieldsAtFivePlacesAlongTheFilm; with the pinned ffprobe,
//     TestProbe_FindsAPictureThatTurnsInterlacedPartWay (integration tier).
//   - A play's field sample (SampleFieldsAt, D676 §4) decodes three packets of the one picture
//     stream asked, at the place asked from the film's start, and says the field order of the first
//     coded as fields, none for a progressive picture, ErrNoPictureSampled where none decoded.
//     TestSampleFieldsAt_ReadsTheFieldsOfOnePlace.
//   - A look at the pixels (LookAtFields, D721 §2) runs FFmpeg's idet over 50 pictures at each of the
//     probe's five places, and says a field order where more than half a place's pictures are woven
//     or a fifth are repeated fields, telecined. TestLookAtFields_FindsWovenAndTelecinedPictures,
//     TestLookAtFields_LooksAtFiftyPicturesAtTheProbesFivePlaces; with the pinned FFmpeg,
//     TestLookAtFields_FindsWovenAndTelecinedFilmsCodedProgressive (integration tier).
//   - A probe keeping its output (ProbeKeepingOutput) records every ffprobe run it made, its
//     arguments less the film's input and what it wrote, and Reparse replays them alone to the same
//     probe, running nothing; output lacking a run the probe asks now, or of a disc's title, whose
//     probe reads the disc, cannot give it (D868 §2).
//     TestReparse_ReadsTheProbeAgainFromItsKeptOutputAlone,
//     TestReparse_AKeptOutputLackingARunCannotGiveTheProbe,
//     TestReparse_ADiscTitlesKeptOutputIsNotReadAgain.
//
// # Read before changing
//
//   - D126: hostile bytes never reach the core.
//   - D26: FFmpeg is confined.
//   - D112: the node reports its confinement.
//   - docs/contributors/design/plans/scanner.md.
//
// # Where to change
//
//   - The ffprobe arguments and the output parser: probe.go runs ffprobe, bounded in what it may
//     say; soundstart.go judges a sound's first packet (D534 §1), listing a track's first packets
//     alone where it must; dataend.go measures where each track ends (D578); fields.go samples a
//     picture's fields along the film; parse.go reads its
//     output into the record, refusing a file past the
//     bounds on streams and chapters. disc.go: the record of a disc's main title.
package probe
