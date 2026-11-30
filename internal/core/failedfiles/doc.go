// SPDX-License-Identifier: AGPL-3.0-or-later

// Package failedfiles gathers the admin's list of files that failed (D583): one row for each file
// and each thing that failed of it (its play, its scan, its pictures, its subtitles, its sound),
// with the words the failure left, when, how many times and on which version. It reads what the
// server already keeps, the failures of unknown cause (D511, internal/core/unexpected) whose subject
// is a file, the failures each kind of work keeps as a fact of a file's bytes (D231 §4), and the
// files a scan found no picture in (media-kinds-and-sets.md §11.2); and it
// keeps the one thing nothing else did, a player's failure that is its file's fault (D590 §1,
// player_failure), as a signed-in page reports it. It also says which of its rows an admin has not
// looked at, given when they last looked.
//
// # Invariants
//
//   - A failure of unknown cause is listed under the file its subject names, a chunk store's and a
//     fetched subtitle's under the file they are of, with its kind, version, times and count; one
//     whose subject is no file is not listed. Enforced by
//     TestList_AFailureOfUnknownCauseIsListedUnderTheFileItsSubjectNames.
//   - A failure kept as a fact is listed under each live file of its bytes, the facts of one file and
//     one thing gathered into one row; scrub-bar pictures made at another version list none.
//     Enforced by TestList_AFailureKeptAsAFactIsListedUnderEachLiveFileOfItsBytes.
//   - A fact's row names the version its newest failure happened on, and pictures that failed keep
//     when, so they sort by it and are looked at by it, not by key; a fact kept before either was
//     kept leaves it empty, and the row is listed as before. Enforced by
//     TestList_AFailureKeptWithItsVersionAndTimeListsThemAndIsSeenByTime and, for a fact with
//     neither, TestList_AFailureKeptAsAFactIsListedUnderEachLiveFileOfItsBytes.
//   - A player's failure is its file's fault, and listed as its play, when the server could not make a
//     chunk (cannotMake), at once, and when the player could not decode, only once a second device has
//     failed so on the file (the first kept with the one device that failed, sole_device_id); no
//     other code is kept. Enforced by
//     TestPlayerFailed_ACannotMakeIsTheFilesFaultAtOnceADecodeOnceASecondDeviceFailsSo; that a page
//     with no credential, or a stranger's, never counts against a file, by
//     TestClientProblems_APlayersFailureThatIsTheFilesFaultListsTheFileAndAStrangersNever
//     (internal/core/api).
//   - A player's failures of one file are one play row; of a file whose play the server already lists
//     failing, they are counted in the server's row and not listed again. Enforced by
//     TestList_APlayersFailureOfAFileTheServerListsAPlayOfIsCountedInTheServersRow.
//   - A file a scan found no picture in (library.ReasonNoPicture) is listed as its scan, with
//     NoPictureError, in place of its other scan rows of no kind of work, and keeps no time, so it is
//     unseen once and not again at each scan of the same file; a file skipped for any other reason is
//     not listed. Enforced by TestList_AFileWithNoPictureIsListedOnceAndAFileSkippedOtherwiseNever.
//   - A file with no live place is not listed. Enforced by TestList_AFileNoLongerThereIsLeftOut.
//   - A row is not looked at when it failed after the admin last looked, and a row that keeps no time
//     when the admin has not seen it. Enforced by
//     TestUnseen_CountsWhatFailedAfterTheLookAndTheUndatedRowsNotSeen.
//
// # Read before changing
//
//   - D583: what feeds the list, what a row is, and what "looked at" means.
//   - D511: the failures of unknown cause. D231 §4: a failure kept as a fact.
//   - D590 §1: which of a player's failures are a file's fault.
//   - media-kinds-and-sets.md §11.2: a file with no picture is the admin's problem, not a video.
//
// # Where to change
//
//   - A new kind of work whose failures belong here: its case in whatOfKind, or its fact in
//     internal/store/queries/failed_file.sql.
package failedfiles
