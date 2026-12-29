// SPDX-License-Identifier: AGPL-3.0-or-later

// Package byteserver serves the node's read-only socket (/run/orpheum/node.sock): GET only, file
// ranges by path and payload hash, the chunks in the prepared directory.
// It carries no commands. A request whose hash no longer matches the path is refused.
//
// # Invariants
//
//   - Imports nothing from internal/core and never touches the database. Enforced by the depguard
//     rule node-boundary and, transitively, TestArch_NodeNeverImportsCore.
//   - Starts no process except through internal/node/execx. Enforced by the depguard rule exec-
//     only-in-execx, the forbidigo rules tagged [exec] and [execve], and
//     TestArch_OnlyExecxImportsOsExec.
//   - Removes, renames and truncates nothing itself: a chunk found damaged is dropped by the prepared
//     shelf it asks (prepared.Shelf.OpenChecked). Enforced by the forbidigo rule tagged [delete].
//   - Opens media only through the read-only confine.MediaRoot. Enforced by the forbidigo rule
//     tagged [media-root].
//   - A file's bytes are served only while its payload hash is the one the request names; a file
//     replaced at its path is refused, even after its identity was remembered. It is opened and
//     checked by internal/node/namedfile, as every command's file is. Enforced by
//     TestServeFile_RefusesAFileThatIsNoLongerTheOneAskedFor.
//   - The payload hashes it remembers are the node's one namedfile.Hashes, which the agent shares
//     (SharingHashes). TestServeFile_RemembersHashesInTheOnesItShares.
//   - Nothing outside a root is served: not a path that climbs out, an absolute path, a
//     directory or a root the node does not have. Enforced by TestServeFile_NamesNothingOutsideARoot.
//   - A store's init and chunks are served only by a name of a store's shape, never its manifest or
//     a run's raw files or a file's record (D247 §10). Enforced by
//     TestServeStoreFile_ServesAStoresInitAndChunksAndNothingElse.
//   - A store's file is served only once the prepared shelf has checked its size and every byte
//     against its record, before any byte is sent; one that is not what its record says is dropped by
//     the shelf and answered 404, as one not made yet, which the core has made again (D392 §4).
//     TestServeStoreFile_ServesNoChunkThatIsNotWhatItsRecordSays.
//   - A result the node holds, too large to post, is served whole by its attempt's token, and
//     nothing for a token it does not hold (D234 §5).
//     TestServeResult_ServesAHeldResultByItsTokenAndNothingElse.
//   - A probe of a place, a root or a directory inside one, answers whether it can be read now, with
//     its facts, opening nothing under it, outside every queue (D327 §1, D328 §6); a path outside
//     every root is refused. A place whose root holds a reading that has not returned is not
//     answering at once, and asks while a probe of a place runs share it, one probe at a time
//     (D327 §2). TestServeProbe_AnswersAReadableRootWithItsFacts,
//     TestServeProbe_AnswersAPlaceInsideARoot,
//     TestServeProbe_ARootHoldingAStuckReadingIsNotAnsweringAtOnce,
//     TestServeProbe_AsksWhileAProbeRunsShareIt.
//   - The folders in a folder, a root or a folder inside one by a clean path, are its real folders, no
//     link and no hidden one, for an admin choosing a library folder (D359 §2); a path no root holds
//     is refused, and one whose share has gone away is not answering within the open window, never
//     waited on, its asks shared as a probe's are.
//     TestServeFolders_ListsTheRealFoldersInAFolderInsideARootAndNothingOutside,
//     TestServeFolders_AShareThatHasGoneIsNotAnsweringWithinTheWindow. A file named under a library
//     folder inside a root is served as one under the root, nothing climbing out of the folder, and
//     its disk keyed by the root (D359 §4).
//     TestServeFile_ServesAFileUnderALibraryFolderInsideARootAndNothingOutsideIt.
//   - Each folder listed carries how many videos it holds, in it and below it, as a scan of it would
//     read them by internal/platform/videofile, no link followed; the counts of a listing end at its
//     budget, about 300 ms by the server's clock, and a folder not counted by then carries no count,
//     never a part of one, the share left not stuck (D539 §7); so does the folder itself, absent when
//     any folder of it was not counted; a listing asked not to count counts nothing.
//     TestServeFolders_CountsEachFoldersVideosAsAScanWouldReadThem,
//     TestServeFolders_AFolderNotCountedWithinTheBudgetCarriesNoCount,
//     TestServeFolders_AListingAskedNotToCountCountsNothing.
//   - Asked for them, a listing names the folder's regular files, cut at nodeproto.FolderFilesMost and
//     saying so, its folders never cut; it counts the entries it left out, hidden, links and names not
//     UTF-8; a folder the node may not read says notAllowed; and asks share a running listing only
//     when they ask the same (file-picker.md §4).
//     TestServeFolders_ListsAFoldersFilesWhenAskedAndCountsWhatItLeftOut,
//     TestServeFolders_CutsAFoldersFilesAtTheMostAndSaysSo,
//     TestServeFolders_AFolderTheNodeMayNotReadSaysItIsNotAllowed,
//     TestServeFolders_AsksShareARunningListingOnlyWhenTheyAskTheSame,
//     TestServeFolders_RefusesAChoiceThatIsNotTrueOrFalse.
//   - Asked for kinds of file or extensions, a listing names a file of one of the kinds, as a scan
//     reads it by its name (videofile, never a list of its own), or with one of the extensions in any
//     case; asked for neither, every file; folders always; and it counts the regular files it did
//     not list. A kind it does not know, or an extension with a dot, is refused (D884 §7).
//     TestServeFolders_ListsTheFilesOfTheKindsAndExtensionsAskedAndCountsTheRest,
//     TestFoldersRequest_RefusesAnUnknownKindOfFileAndAnExtensionThatIsNotOne.
//   - A folder the node's user may not open and list, and a file it may not read, by the kernel's
//     own check (faccessat), stay listed and are named as not allowed (D884 §5).
//     TestServeFolders_NamesTheFoldersAndFilesTheNodeMayNotUse.
//   - A readable listing says what the node can tell of a volume at the folder; a failed one says
//     none (D884 §6). TestServeFolders_AReadableListingSaysWhatCanBeToldOfAVolumeThere.
//   - A refused open of a file is logged with its reason, its root and its payload hash, at warn for a
//     500 or 504 and at info otherwise; its path, and the error naming it, only at debug (the logging
//     drill of 2026-12-01). TestServeFile_LogsARefusedOpenWithItsReasonAndNoPathAboveDebug.
//   - GET and HEAD only; Range and If-Range are honoured. Enforced by TestServeFile_OnlyReads and
//     TestServeFile_HonoursRangeAndIfRange.
//   - The recent log is every line the node process kept, whatever level it writes, each field's
//     value with its kind, outside every queue and touching no disk; a node given none answers 404,
//     as one of protocol 64 does (D524 §3).
//     TestServeRecentLog_SaysEveryLineTheNodeKeptWithItsFieldsKinds,
//     TestServeRecentLog_IsNotFoundOnANodeKeepingNone.
//   - The recent log carries the node's lines from before it last started, from its recent log
//     files in its instance folder, at most nodeproto.RecentLogEarlierMost (proposals-2026-12-02
//     E4). Enforced by TestServeRecentLog_SaysTheLinesFromBeforeTheNodeLastStarted.
//   - A shared read that panics answers each of its asks 500 and is read afresh at the next ask
//     (pkg/guard). TestSharedReads_AReadThatPanicsAnswersItsAsksAndIsReadAfresh.
//   - The folder search gives each root walked, in component-wise byte order, then its folders depth
//     first, names in byte order: no link, no hidden folder, none a scan skips, none past 32 levels,
//     and no root inside it, walked as itself, or not at all as the system folder is (file-picker.md
//     §6). TestServeFolderNames_GivesTheRootsAndTheirFoldersDepthFirstInByteOrder.
//   - A page of it keeps nothing but the folders' reads: resumed from the last path given, a walk
//     gives every path once at any page size, and a cursor whose folder has gone goes on after it;
//     one no root walked holds is refused.
//     TestServeFolderNames_ResumesFromTheLastPathGivenAtEveryPageSize,
//     TestServeFolderNames_GoesOnPastAGoneCursorAndRefusesOneOutside.
//   - Each folder's read is one read by its path, however many pages ask, outliving them; a page that
//     got no further says it is waiting with the cursor it was asked; an answer no page took is kept
//     30 seconds. TestServeFolderNames_ASlowReadIsOneSharedReadAndAPageWaitingOnItSaysSo,
//     TestServeFolderNames_AFinishedReadsAnswerIsKeptForThePageAfter30SecondsAtMost.
//   - A search's read past its window is counted once and ends its root's walk, and never marks the
//     disk stuck (D881 §2). TestServeFolderNames_AStalledReadEndsItsRootsWalkAndLeavesTheDiskOpen.
//
// # Read before changing
//
//   - D193 §1: the core reads bytes from the node's socket.
//   - D100: a command names its target by identity, not by path.
//   - D128: the node keeps what it makes.
//   - D327: the probe, a question answered outside every queue.
//   - D524 §3: the recent log, for a problem report.
//   - docs/contributors/design/plans/cut-a.md §4.
//
// # Where to change
//
//   - byteserver.go: the file route, the chunks' route (D217 §5, D247 §10), and the held results' route.
//   - probe.go: the probe of a root (D327), and the sharing of a read among asks.
//   - folders.go: the folders in a folder (D359 §2).
//   - foldernames.go: the folder search's walk of the roots (file-picker.md §6, D881 §2).
//   - recentlog.go: the node's recent log (D524 §3).
package byteserver
