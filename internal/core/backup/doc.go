// SPDX-License-Identifier: AGPL-3.0-or-later

// Package backup writes and restores backups of an instance's persistent directory (D242 §5): a
// tarball in the backups directory of its files, its database a VACUUM INTO snapshot. A backup is
// made by orpheum backup, or by an admin from the admin interface (Service). A restore is asked by
// orpheum restore with the server stopped, or by an admin over the web, which checks a private copy of
// the backup (CheckBackup) and writes an order the next start carries out (AskRestore, file-picker.md
// §9.2); either way a start does it, never a running server, and first keeps a backup of what it
// replaces. The pre-migration snapshots are the store's migration runner's, not this
// package's. A backup holds the server's keys only when asked for: secret.key, the identity key, and
// the certificates' and ACME account's private keys (D289 §2); restoring without them marks sealed
// secrets as needing re-entry, and the core is issued a new certificate.
//
// # Invariants
//
//   - Imports nothing from internal/node, never os/exec, and no image or media parser. Enforced by
//     the depguard rule core-boundary, and transitively by TestArch_CoreNeverImportsNode and
//     TestArch_CoreNeverExecs.
//   - Opens no file and walks no directory; files are internal/core/instancedir's. Enforced by the
//     forbidigo rule tagged [core-fs].
//   - Imports no database/sql or SQLite driver; it calls internal/store. Enforced by the depguard
//     rule sql-only-in-store and TestArch_OnlyStoreImportsDatabaseSQL.
//   - A restore refuses a file without the application_id and one whose compatible_version is
//     newer. Enforced by TestMakePlan_RefusesAForeignOrNewerBackup.
//   - A restore refuses a backup below the baseline schema, which the server would refuse at
//     start (D228). Enforced by TestMakePlan_RefusesABackupOlderThanTheBaseline.
//   - A restore says what it will overwrite, keeps it, and runs only with the server stopped; its
//     plan changes nothing. It takes a backup, or the database snapshot the migration runner keeps
//     before it migrates, which replaces the database alone (D181).
//     TestRestore_TakesTheDatabaseSnapshotKeptBeforeAMigration, Enforced by TestRestore_KeepsTheDatabaseItReplaces,
//     TestRestore_RefusesWhileTheServerRuns and TestMakePlan_LeavesNothingBehind.
//   - A backup holds ciphertext only, and the server's keys (secret.key, the identity key, the
//     certificates' and ACME account's private keys) only when asked for, and the installation id
//     never, so a copy restored on another machine is another installation (D437 §5); restoring without them
//     marks secrets as needing re-entry and loses nothing else. Enforced by
//     TestWrite_LeavesEveryPrivateKeyOutUnlessAskedForTheKeys, TestWrite_RefusesToIncludeAKeyThereIsNot,
//     TestRestore_WithoutTheKeyMarksSecretsNeedingReentryAndLosesNothingElse and
//     TestRestore_WithTheIncludedKeyOpensSecrets; every table's copy, by the store's
//     TestBackup_ARestoredCopyReproducesEveryTable.
//   - The key salt, which is no secret, is in every backup, one made without the keys too, so a restore
//     leaves every person's away-from-home key working (D527 §2.2).
//     TestWrite_KeepsTheKeySaltInEveryBackup.
//   - A backup whose database copy fails its integrity check is refused and leaves nothing behind
//     (D303 §7, M6), as does one whose copy is cut short, its check cancelled by a stop; a copy of
//     its name there already, another backup's of the same second, is refused and left alone.
//     Enforced by TestWrite_RefusesADamagedCopyAndLeavesNothingBehind,
//     TestWrite_ACopyCutShortLeavesNothingBehind and
//     TestWrite_LeavesTheSnapshotOfAnotherBackupInTheSameSecondAlone.
//   - With a backup copies folder (`start --backup-copies`, Windows's compose file, D594, D595), each
//     backup made once the server has anyone is also written there whole, without the server's keys
//     (D861 §4). Beside the copies stands one keys' file, KeysFileName, the keys sealed by the key
//     Argon2id made from a password an admin chose, which the server keeps and never the password:
//     written at every copy and at every change of the password, and not at all until one is chosen.
//     A restore from the folder names the file, and installs its keys only given the password
//     (Plan.OpenKeys). Enforced by TestMake_ACopyHoldsNoKeysAndTheKeysFileBesideItOpensWithThePassword,
//     the secrets package's TestBackupKeys_OpenOnlyWithThePasswordAndRefuseAFileAltered and
//     TestMake_WritesNoCopyWhileTheServerHasNoOne.
//   - A copy that fails costs nothing else: the backup stands, and the failure is logged once for
//     each cause. Enforced by TestMake_ACopyThatFailsLeavesTheBackupStandingAndIsLoggedOnce.
//   - The last copy's failure is kept in memory, its whole text, for Updates and backups
//     (CopyFailure, D595 §8, D835 §4), until a copy is written again. Enforced by
//     TestCopyFailure_IsKeptUntilACopyIsWrittenAgain.
//   - At start, the hidden temporary a copy cut short by a crash left in the folder is removed, and
//     no other file of it. Enforced by TestCatchUpCopies_RemovesWhatACopyCutShortLeftAndNoOtherFile.
//   - Thinning removes the copy of each backup it prunes and no other file of the folder, which is the
//     user's. Enforced by TestPrune_RemovesAPrunedBackupsCopyAndLeavesEveryOtherFile.
//   - At start, a folder without a copy of the newest backup asks for a backup.
//     Enforced by TestCatchUpCopies_AsksForABackupWhenTheNewestHasNoCopy.
//   - The newest backup the server made is judged by its name's time, never a copy kept before a
//     restore or a migration, and is old past backupAgeWarningHours: one judgement for orpheum
//     doctor and the server's attention (Newest.IsOld, D835 §3). Enforced by the API's
//     TestNeedsAttention_UpdateSaysTheNewestBackupIsOld and
//     TestBackups_SayWhenTheNewestBackupTheServerMadeWasMade.
//   - A restore from a folder takes its newest backup by its name's time, and its plan names the file.
//     Enforced by TestMakePlan_FromAFolderTakesTheNewestBackupAndNamesIt.
//   - A restore runs through an order kept in the restore directory, written at each state (asked,
//     making, swapping, swapped, done): it makes the restored data apart from the live data, with this
//     machine's installation id, the database migrated and every sign-in ended, and only then swaps it
//     in; a stop at any state is taken up by the next start, one while it was made ending it not
//     restored rather than trying again, and the live data is all old or all new (file-picker.md §9.3).
//     Enforced by TestRestore_SwapsTheBackupInAndKeepsThisMachinesInstallation and
//     TestResumeRestore_TakesUpAnOrderStoppedAtEachState.
//   - An order whose keys only the asking process held, stopped before they were installed, and one
//     whose copy changed, end not restored, the live data untouched. Enforced by
//     TestResumeRestore_EndsNotRestoredWhenTheKeysOrTheCopyAreGone.
//   - Only an asked order can be cancelled; a restore is refused while one waits; an order stopped at
//     its swap is finished by the next command reading the config, or refused while another holds the
//     lock. Enforced by TestCancelRestore_TakesBackOnlyAnAskedOrder and
//     TestRestore_RefusesWhileAnOrderWaits.
//   - A backup is named for the minute it was made, in local time, and its kind (hourly, by-admin,
//     before-restore), a clash counted on; the old names are still read (web-restore.md §5, D864 §1).
//     Enforced by TestBackupNames_SayTheLocalMinuteAndKindAndTheOldOnesAreStillRead and
//     TestHandleBackup_NamesAScheduledBackupHourlyAndAnAdminsByAdmin.
//   - Only a mark this server's key, or the previous one it keeps, made over the backup's database as
//     read and its kind says this server made it; the manifest's other words prove nothing
//     (file-picker.md §10). Enforced by TestMakePlan_ABackupIsThisServersOnlyByItsMarkOverItsDatabaseAndKind.
//   - The keys sealed inside a backup open only with the backups password and only for its own
//     database, as the plan read it and as the restore copied it (D864 §2). Enforced by
//     TestRestore_TheKeysInsideABackupOpenOnlyForItsOwnDatabase,
//     TestRestore_ABackupChangedAfterItsKeysOpenedIsRefused and the secrets package's
//     TestBackupKeysFor_OpenOnlyForTheDatabaseTheyWereSealedFor.
//   - A restore asked over the web reads a private copy of the backup, opened through its folder as a
//     plain file, never the file again; the server holds one check at a time, removes its copy after
//     CheckKeptFor by its clock, and a restore names only the check it holds (file-picker.md §9.2).
//     Enforced by TestCheckBackup_ReadsACopyAndRemovesItPastItsTime,
//     TestAskRestore_AsksOnlyTheCheckTheServerHoldsAndEndsIt and
//     TestCheckBackup_RefusesALinkAPathOutAndANameOfAnotherEnding.
//   - A backup to check is named by its absolute path, anywhere the process can read (D888); a
//     relative path, a . or .. step, a hidden name, a backup being written and a name without one of
//     NameEndings are refused before anything is opened, and the copy keeps its bounds. Enforced by
//     TestCheckBackup_ReadsABackupOutsideTheBackupsFolder and
//     TestCheckBackup_RefusesALinkAPathOutAndANameOfAnotherEnding.
//   - A check unpacks the backup's database, which holds password hashes, into the restore folder,
//     never the run directory a node can read, and removes it with the copy. The copy goes on Cancel,
//     on refusal, past CheckKeptFor and at a start no order names it; a new check ends the one before,
//     even one still being made. Enforced by TestCheckBackup_NeverWritesTheDatabaseWhereANodeCanRead,
//     TestCheckBackup_ARefusedFileLeavesNoCopy, TestRemoveChecks_ByAStartLeavesNoCheckCopy and
//     TestCheckBackup_ANewCheckEndsTheOneBeingMade.
//   - A check says whether the restore changes where the server is reached, by the config.toml and
//     network.toml the backup holds against the present ones, the address it is reached at then, and
//     the backup's shouldAdministerFromAway (D866), off when it keeps none (file-picker.md §9.3).
//     Enforced by TestCheckBackup_SaysWhenTheRestoredServerIsReachedElsewhere and
//     TestCheckBackup_ReadsTheBackupsAdministeringFromAway.
//
// # Read before changing
//
//   - D77: back up with VACUUM INTO and test the restore.
//   - D181: the migration policy and its snapshots.
//   - D185: the database is backed up whole.
//   - D228: a schema below the baseline cannot be migrated.
//   - D194 §4: backups and the key.
//   - D242 §5: a backup is a tarball of the persistent directory.
//   - docs/contributors/design/plans/backup-restore.md.
//   - A backup is a job, a person's or the schedule's: the schedule's is asked for once the newest
//     backup is backupEveryHours old, skipped when nothing was committed since the last this server
//     made, and never holds secret.key; the backups are thinned to the newest backupsKeptHourly,
//     then the newest of each day back to backupsKeptDaily days and of each week back to
//     backupsKeptWeekly, and the copies kept before a restore or a migration are never pruned
//     (D305 §2, D243 §11). TestQueueScheduled_AsksOnceTheNewestIsAnHourOld,
//     TestQueueScheduled_SkipsABackupWhenNothingChangedSinceTheLast,
//     TestPrune_ThinsToTheNewestHourlyThenOneADayThenOneAWeek,
//     TestJobArgsMerge_HoldsTheKeyWhenEitherAskedAndARunningOneCoversWhatItHolds.
//
// # Where to change
//
//   - backup.go: Write (orpheum backup, --include-key, and Service.Make for the admin interface),
//     MakePlan and Restore (orpheum restore). The archive itself is internal/core/instancedir's
//     (archive.go), the only core package that touches files.
//   - jobs.go: a backup as a job (D243 §11): a person's request, the scheduled one the sweep asks
//     for, the handler, which thins the backups, and how two requests merge.
//   - check.go: a backup checked for a restore over the web, and the restore asked of the check
//     (file-picker.md §9.2); the endpoints are internal/core/api's restore.go.
package backup
