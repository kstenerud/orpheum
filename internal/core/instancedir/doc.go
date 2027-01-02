// SPDX-License-Identifier: AGPL-3.0-or-later

// Package instancedir is the only core package that touches the filesystem: a core instance's
// directories, as its top-level config names them (D242 §3). The persistent directory holds what a
// backup keeps (persistent.db, secret.key, the full config); the cache directory what can be
// rebuilt (cache.db, art/, trickplay/); the backups directory the backups and pre-migration snapshots; and the
// run directory what only a running server needs (its lock); and the restore directory, beside the
// persistent one, a restore's order and copies, and the setup code. It never opens a path under a media
// root; media bytes come from the node.
//
// # Invariants
//
//   - Imports nothing from internal/node, never os/exec, and no image or media parser. Enforced by
//     the depguard rule core-boundary, and transitively by TestArch_CoreNeverImportsNode and
//     TestArch_CoreNeverExecs.
//   - Imports no database/sql or SQLite driver; it calls internal/store. Enforced by the depguard
//     rule sql-only-in-store and TestArch_OnlyStoreImportsDatabaseSQL.
//   - It is the only core package allowed to open, create or remove files. Enforced by the
//     forbidigo rules tagged [core-fs] and [delete], whose path exceptions name this package.
//   - Errors from the filesystem are wrapped where they enter. Enforced by wrapcheck, which is
//     scoped to this package.
//   - Every persistent and run file is reached through os.Root, by a plain name, written
//     atomically with mode 0600. Enforced by TestPersistentAndRunFiles_RefuseAnythingButAPlainName
//     and TestWritePersistentFile_ReplacesAtomicallyWithMode0600.
//   - The setup code is kept in the restore directory, which no compose file gives a node, never in the
//     run directory, which every one does: a node taken over can neither make the first admin nor
//     order a restore onto a new server (file-picker.md §9.4). Enforced by
//     TestSetupCode_IsKeptWhereNoNodeIsGiven.
//   - A restore's picker is given only an absolute, clean path (no . or .. step, no doubled or
//     trailing slash), and lists names alone: hidden entries, links and a backup being made are
//     counted, never listed, and the files are cut at a ceiling (D888). Enforced by
//     TestCheckAbsolutePath_RefusesARelativePathAndAnyStepOut,
//     TestSplitChosenFile_RefusesAHiddenFileAndABackupBeingMade and
//     TestListFolder_ListsAnyFolderAndCountsWhatItLeavesOut.
//   - A filing report is bounded at ReportMostBytes: one past it is refused on write and on read,
//     never cut (D919 §4). Enforced by TestReport_PastItsBoundIsRefusedNeverCut.
//   - A running server holds the instance's lock, so restore cannot replace its database.
//     Enforced by TestLockInstance_RefusesASecondHolder.
//   - A backup is a gzipped tar of the persistent directory's files, its database a snapshot rather
//     than the live file and its WAL; a restore takes only an archive of plain files under
//     persistent/ with a database, and keeps a file the archive does not hold (D242 §5). Enforced
//     by TestBackupArchive_HoldsThePersistentFilesAndRestoresThem and
//     TestListBackupArchive_RefusesAnythingButPlainFilesUnderPersistent.
//   - Reading an archive refuses a name given twice and the names no backup holds and a restore
//     must never install: the installation id, the database's WAL, shared memory and journal, and
//     persistent.db.restoring (file-picker.md §10). Enforced by
//     TestListBackupArchive_RefusesANameTwiceAndNamesNoBackupHolds.
//   - A backup's manifest is its archive's first entry, read without unpacking the rest and bounded
//     in size, and never unpacked as a file (file-picker.md §10). Enforced by
//     TestBackupManifest_IsReadAloneAndBounded.
//   - Unpacking an archive writes no more than the room free on its disk, less a reserve, each
//     entry refused before any of it is written when it would pass what is left (ErrNoRoom); and
//     the context given ends the reading. Enforced by
//     TestRestorePersistentFromArchive_RefusesAnArchiveUnpackingPastTheRoom and
//     TestListBackupArchive_EndsWhenItsContextIsCancelled.
//   - A restore's swap renames persistent.new in and the persistent directory out as persistent.old,
//     syncing both parents, and is judged by persistent.new and then persistent.old, so a stop or a
//     refused rename anywhere leaves the data all old or all new and says which; what a start wrote
//     after the first rename is moved aside, never removed; persistent.old is removed only once the
//     order is restored, and, for an order not restored, put back where the persistent directory has
//     no config.toml; a restored order's made data is never swapped back out, so the data is always
//     what the order says (file-picker.md §9.3). Enforced by TestSwapInRestore_SwapsTheMadeDirectoryInAndKeepsTheOld,
//     TestSwapInRestore_MovesAsideWhatWasWrittenAfterTheFirstRename,
//     TestSwapInRestore_JudgesThePersistentDirectoryByItsConfig,
//     TestSwapInRestore_ARefusedRenameLeavesTheOldOrTheNewAndSaysWhich and
//     TestFinishRestore_RemovesTheOldDataOnlyWhenRestored.
//   - ReadFileBeside reads at most 1 MiB, refusing a larger file (file-picker.md §9.2). Enforced by
//     TestReadFileBeside_RefusesAFileLargerThanAMebibyte.
//   - A backup copies folder, outside the instance, is named by an absolute path and never made; a
//     copy is written whole into it, and its listing names its plain, visible files alone (D594).
//     Enforced by TestBackupCopies_WritesACopyWholeAndListsOnlyPlainFiles.
//   - A persistent directory on a network filesystem is refused (D31). Enforced by
//     TestRefuseNetworkFilesystemType_RefusesNetworkFilesystems.
//
// # Read before changing
//
//   - D193 §1: the core never opens a media file.
//   - D194 §3 and D198: secret.key lives in the persistent directory, mode 0600, never in the
//     database.
//   - D242: an instance is one directory; what each of its directories holds.
//   - D31: refuse to run with the database on a network filesystem.
//   - principles §2: the user's files are not ours to touch.
//   - docs/contributors/design/plans/cut-a.md §2.
//
// # Where to change
//
//   - instancedir.go: the layout (persistent.db, cache.db, the backups, persistent and run files) and
//     atomic writes; TimeLayout and SetAsideName: the time a file's name says it was made.
//   - archive.go: a backup's archive, written and read back (D242 §5).
//   - art.go: the artwork store under the cache directory; trickplay.go the scrub bar's sheets
//     beside it, by their SHA-256 alone. lock_unix.go: the instance's lock. The
//     sockets are internal/platform/unixsocket's, since the node listens on one too.
//     netfs_*.go: the network-filesystem refusal.
package instancedir
