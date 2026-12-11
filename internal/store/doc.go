// SPDX-License-Identifier: AGPL-3.0-or-later

// Package store is the database: the one Open() for persistent.db and cache.db with its pragmas read
// back at startup, the single writer connection and the reader pool, our migration runner, the
// sqlc-generated queries in sqlcgen, and search's hand-written static statements, three that find
// hits and three that find the ids a searched list holds (MatchListed). It knows tables, not
// features.
//
// # Invariants
//
//   - It is the only package that imports database/sql or the SQLite driver. Enforced by the
//     depguard rule sql-only-in-store and TestArch_OnlyStoreImportsDatabaseSQL.
//   - It imports nothing from internal/core or internal/node. Enforced by the depguard rule store-
//     is-below-core.
//   - SQL is never built by string concatenation, but for OpenCache's DROP of an object its own
//     record of cache.db's parts names, checked as a plain identifier first (D646). Enforced by
//     gosec (G201, G202).
//   - Every query names its columns; no SELECT * or RETURNING *. Enforced by
//     TestArch_QueriesNameEveryColumn.
//   - The store knows tables, not who changes them; each table has one writing package, named in
//     schema.md's "Who writes each table", and any other package asks it (architecture map F5).
//     Enforced by TestArch_EachTableHasOneWritingPackage.
//   - Who holds an assigned job's work (cache.db's job_holder) is written by the queue alone, in
//     the transaction that records the job assigned, and goes as the job leaves assigned (trigger
//     job_au): a holder exists only while its job is assigned, and an assignment and its holder
//     are written together or not at all (node-work-design-2026-12-07 phase 2, D2). Enforced by
//     TestArch_OnlyTheQueueWritesWhoHoldsAJob, TestJobStorage_AnAssignmentWhoseHolderCannotBeWrittenLeavesNeither
//     and TestJobStorage_AJobLeavingAssignedLetsItsHolderGo.
//   - Every table of either database says what a rescan that discards what was made does with its
//     rows (PersistentTablesInADiscard, CacheTablesInADiscard, D535 §10): kept as a person's doing,
//     discarded as the rescan starts, by the read or by the match again, rewritten by the rescan, or
//     outside its scope, with the reason, and a table kept or discarded names the test that shows it.
//     Enforced by TestDiscard_EveryTableSaysWhatADiscardDoesWithIt.
//   - The system library, which holds the server's own videos, is in no list of libraries or
//     anything drawn from them, and its name is outside the libraries' name space; the server finds
//     it by its kind alone (D435 §1–3). Enforced by TestArch_TheSystemLibraryIsInNoListing and
//     TestSchema_TheSystemLibraryIsLeftOutOfVersionLibrary.
//   - A place is one library's: library_place, and version_library over it, give a place to the
//     library whose live folder lies deepest above it on its node, a folder inside another taking
//     its places from the outer (D671 §1, §3); a node's path is one live folder's, held by a unique
//     index, and a live folder is a live library's, a library's delete retiring its folders (§2,
//     §10). Enforced by TestLibraryPlace_APlaceIsTheLibrarysWhoseFolderIsDeepestAboveIt and
//     TestMigrate_AFolderTwoLibrariesShareStaysWithTheOlderAfterStep0117.
//   - Rows are closed and their errors checked. Enforced by sqlclosecheck and rowserrcheck.
//   - Generated code in sqlcgen is never edited by hand. Enforced by make check-generated and the
//     pre-edit hook.
//   - Generated code has no untyped value (interface{} or any) outside DBTX. Enforced by
//     TestGeneratedQueries_HaveNoUntypedValues.
//   - Every connection's pragmas read back as set, on the writer and the readers, or Open refuses.
//     Enforced by TestVerifyPragmas_RefusesAConnectionWithoutThem.
//   - Every connection runs synchronous NORMAL unless its options set SkipsDiskSyncs, a test's
//     choice (OFF: a test's file outlives no power cut); left unset it is NORMAL, and Open refuses
//     a connection at anything but what was asked. Enforced by
//     TestOpen_SyncsTheDiskUnlessToldToSkipIt.
//   - A database opened with a clock checkpoints on a connection of its own and no commit runs a
//     checkpoint: every connection, the checkpointer's too, reads back wal_autocheckpoint 0, or
//     Open refuses; with no clock, SQLite's 1000 pages (D596 §1). Enforced by
//     TestOpen_LeavesSQLitesCheckpointOutOfEveryCommitWhereItsCheckpointerRuns and
//     TestWrite_PastAThousandPagesLeavesTheCheckpointToTheCheckpointer.
//   - The checkpointer copies the log into the database file with a PASSIVE checkpoint at each
//     tick, truncates a log past journal_size_limit's pages, and reports a checkpoint slower than
//     SlowCheckpointAfter (D596 §2–3). Enforced by TestCheckpointer_CopiesTheLogIntoTheDatabaseOnItsTick,
//     TestCheckpointer_TruncatesALogPastItsBound and TestCheckpointer_ReportsACheckpointThatTookLong.
//   - Close stops the checkpointer before it closes the connections, and the last close still
//     checkpoints the log whole and removes it (D596 §4). Enforced by
//     TestClose_StopsTheCheckpointerAndTheLastCloseStillCheckpoints.
//   - A non-empty file without our application_id is refused, never migrated. Enforced by
//     TestOpen_RefusesAFileThatIsNotOurs.
//   - An open its filesystem refused WAL's shared memory map (SQLITE_IOERR_SHMMAP, a mergerfs pool
//     mounted cache.files=off) says so and what to do in plain words, the driver's error wrapped.
//     Enforced by TestOpen_SaysPlainlyAFilesystemThatRefusesTheSharedMemoryMap.
//   - Writes go through Write on the one writer; the reader pool is query_only. Enforced by
//     TestRead_RefusesAWrite and TestWrite_RollsBackWhenTheChangeFails.
//   - Every reader a pool opens stays open, on persistent.db and cache.db, with or without a load
//     of the planner's statistics: a closed one loses its parsed schema and its page cache.
//     Enforced by TestOpen_KeepsEveryReaderItOpens.
//   - ReadTx's queries, on either database, all see one commit, whatever commits meanwhile (D303,
//     M2). Enforced by TestReadTx_SeesOneCommitWhateverCommitsMeanwhile and
//     TestCacheReadTx_SeesOneCommitWhateverCommitsMeanwhile.
//   - WriteUnlessUnchanged runs a derivation in a read transaction first and takes the writer only
//     when SQLite refused it a write there, so one that finds nothing to change never takes it
//     (D303, DL9, DL11); WouldWrite says only whether it would write, for one that then writes in
//     batches. Enforced by TestWriteUnlessUnchanged_TakesTheWriterOnlyForADerivationThatWrites.
//   - Commits counts each write that commits, and none that rolls back: read inside a write it is
//     exact, so a work that writes in batches knows whether anyone else wrote since it read (D303,
//     M1; D304 §2). Enforced by TestCommits_CountsEachWriteThatCommitsAndNoneThatRollsBack.
//   - Every write takes the one writer through the writer gate: a write whose context a person
//     waits on (internal/platform/waiting) before background work, and background work once
//     passed over backgroundPassedOverAtMost times (D303, DL11). Enforced by
//     TestWriterGate_HandsTheWriterToAPersonBeforeBackgroundWork and
//     TestWriterGate_BackgroundWorkGoesNextOncePassedOverEnough.
//   - A slow write's report names the write it waited behind (D303, DL17). Enforced by
//     TestWrite_ASlowWaitNamesTheWriteItWaitedBehind.
//   - A backup reads a snapshot on the maintenance connection, never the writer, so writes go on
//     while it copies (D303 §7). Enforced by TestBackupInto_CopiesWhileAWriteHoldsTheWriter. A copy
//     that fails integrity_check is refused (M6). Enforced by
//     TestBackupInto_RefusesACopyThatFailsItsIntegrityCheck.
//   - A title's and a series' found_at and found_file_modified_at, which newest first walks by an
//     index, are derived from their files by step 0058's triggers, kept on the item since step 0072
//     as its view item_found defines them, whatever writes the files, versions or members, and only
//     on a change. Enforced by TestFound_FilmsNewestFirstByTheScanThatFoundThemThenTheirFilesTime,
//     TestFound_ASeriesIsAsNewAsItsNewestEpisode, and the invariant "every title and series is as
//     new as its files say".
//   - Every query of both databases, and each of search's statements, reads by an index, or is
//     listed with why it may read a whole table; an entry naming D303 is a defect the redesign
//     removes (D303, DL1). Enforced by TestQueryPlans_EveryQueryReadsByAnIndexOrSaysWhy. Each search
//     narrows to a few rows for each value it binds, by the committed statistics, or is listed with
//     why (DL2). Enforced by TestQueryPlans_EverySearchNarrowsToAFewRows.
//   - A write made under a request that only reads (waiting.ForAReader) is reported to
//     OnReaderWrite, and storetest's databases fail the test that made it unless
//     ReaderWriteAllowed allows it, with why; the server warns of it on the same terms, one list
//     for both (D303, DL10). Enforced by TestWrite_ReportsAWriteAReadingRequestMakes and
//     cmd/orpheum's TestLoggingReaderWrites_WarnsOnlyOfAWriteNoReadingRequestMayMake.
//   - CheckInvariants names every invariant of invariants.sql that does not hold, with a dangling
//     foreign key and a full-text index that disagrees with its text, and storetest runs it after
//     every test (D303, M7); the running server checks them at start and daily, logging each one
//     broken. Enforced by TestCheckInvariants_NamesEachThatDoesNotHold, and internal/core/assembly's
//     TestSweeps_TheDatabasesInvariantsAreCheckedDailyAndEachBrokenOneLoggedAsAnError.
//   - Every statement either database runs, search's included, counts by its query's name into the
//     querytally.Tally its context carries, and every write transaction counts once (D303, DL6).
//     Enforced by TestTally_CountsEveryStatementByItsNameAndEveryWrite.
//   - A write, on either database, prepares each statement that returns no rows once and runs it
//     from there, counting every run; statements returning rows are prepared as they run, since
//     reusing one could reset it under a reader of its earlier rows. Every statement a write kept
//     is closed when it ends, committed, rolled back or panicking. Enforced by
//     TestWrite_PreparesEachStatementThatReturnsNoRowsOnceAWrite and
//     TestWrite_ClosesTheStatementsItKeptWhenItEnds.
//   - A transaction whose function panics, a write's or a read's, is rolled back before the panic
//     goes on, so its connection goes back to the next caller. Enforced by
//     TestWrite_APanickingChangeLeavesTheWriterToTheNextWrite and
//     TestReadTx_APanickingReadGivesItsReaderBack.
//   - Every upsert writes only when it changes something, unless its query opts out and says why
//     (D303, DL9). Enforced by sqlc vet's upsert-only-if-changed rule and
//     TestUpserts_EachWritesOnlyWhenItChangesSomething.
//   - Every Migrate loads the committed planner statistics, which every connection then plans by,
//     and nothing else runs ANALYZE or PRAGMA optimize (D303 §3, DL15). Enforced by
//     TestStatistics_NameTheSchemasIndexesAndNoOthers, TestStatistics_AReaderOpenedBeforeThemPlansByThem
//     and storesources' TestStatistics_NothingElseAnalyzes.
//   - A fresh schema equals testdata/golden/schema-vNNNN.sql for the current version, and the
//     baseline alone the golden for its version. Enforced by TestMigrate_FreshSchemaEqualsTheGolden.
//   - Each step commits alone, so an interrupted migration resumes and ends identical; a step
//     that fails rolls back whole. Enforced by TestMigrate_ResumesAfterAnInterruption and
//     TestMigrate_RollsBackAStepThatFailsHalfway.
//   - The runner refuses a step that leaves a dangling foreign key, reissues an id or breaks a
//     view. Enforced by TestMigrate_RefusesAStepThatBreaksWhatSQLCannotCheck.
//   - A newer database is refused unless it declared itself compatible, and the refusal names
//     the snapshot. Enforced by TestMigrate_RefusesANewerDatabaseAndNamesTheSnapshot.
//   - The pre-migration snapshot survives success. Enforced by
//     TestMigrate_KeepsTheSnapshotAfterSuccess.
//   - A snapshot found under its name is trusted only whole and of the version; any other, and a
//     copy refused or cut short, is removed through the caller's RemoveSnapshotFile: the store
//     removes no file itself (D144). Enforced by TestMigrate_RemovesASnapshotFoundDamagedBeforeTrustingIt,
//     TestMigrate_RemovesASnapshotItsCheckRefused.
//   - A committed step, the baseline included, is never edited, renamed or deleted: migrations are
//     live from the baseline at 0086 (migrations/LIVE, D460). Enforced by the pre-edit hook and
//     TestSteps_MatchTheCommittedChecksums.
//   - Until migrations are live (no migrations/LIVE), the steps are a baseline and at most one
//     step after it (D228); once production runs (migrations/CHECKPOINT), the baseline is the
//     version it holds, with every step since kept (D272 §5). Enforced by
//     TestSteps_KeepTheMigrationWindow and TestWindowProblem_HoldsTheBaselineAtTheCheckpointAndOneStepBeforeIt.
//   - A baseline builds only a new file. A database below its version is refused, and one that
//     reached its version through the step it folded carries on. Enforced by
//     TestMigrate_ADatabaseMigratedThroughTheFoldedStepsCarriesOn and
//     TestMigrate_ABaselineBuildsANewDatabaseAtItsVersion.
//   - Each applied step's checksum is recorded in the step's own transaction, and a database
//     where an applied step has since changed is refused (plan-deviations P17). Enforced by
//     TestMigrate_RecordsEveryStepsChecksumAndRefusesOneThatChanged.
//   - cache.db is built from one schema file, cache/schema.sql, kept by parts and never migrated
//     (D646): at open, a part whose version differs from its header's, or that the schema no longer
//     has, is dropped and built again empty, with the parts its header says are discarded with it,
//     in one transaction, and the other parts keep their rows; OpenCache says which it discarded.
//     Enforced by TestOpenCache_RebuildsEmptyAPartWhoseVersionChangedAndKeepsTheOthersRows,
//     TestOpenCache_DiscardsWithAPartThePartsItsHeaderSaysGoWithIt and
//     TestOpenCache_DropsAPartTheSchemaNoLongerHas.
//   - A cache.db of version 62, the last versioned whole, is adopted as every part at version 1, its
//     rows kept; a file of another version is reported as outdated for the caller to delete.
//     Enforced by TestOpenCache_AdoptsAFileOfTheLastVersionKeptWholeWithItsRows,
//     TestOpenCache_ReportsAFileOfAnotherOldVersionAsOutdated and
//     TestOpenCache_ReportsAnotherVersionAsOutdated.
//   - Every cache table is in a part, an index or trigger in its table's, no foreign key crosses
//     parts, and a column <table>_id naming another part's table is covered by that part's
//     "discarded with it". Enforced by
//     TestCacheParts_EveryTableIsInAPartAndNothingNamesAnotherPartsRowsUndeclared.
//   - cache.db carries its own application_id, so persistent.db is never taken for a cache and
//     discarded. Enforced by TestOpenCache_RefusesPersistentDB.
//   - Cache queries are generated into cachegen, apart from sqlcgen, so a library query cannot
//     name a cache table (M2-1). Enforced by sqlc.yaml's two entries.
//   - JobStorage keeps internal/platform/jobqueue's storage promises on cache.db's job table: the
//     claim order, the counted attempt, a merge only into a queued job, a cancelled job that
//     stays cancelled, and a target held by its own column (D227 §2, D231 §2).
//     TestJobStorage_ClaimsInOrderAndCountsTheAttempt,
//     TestJobStorage_ShowsThePlanTheOpenJobsAndMergesOnlyIntoAQueuedOne,
//     TestJobStorage_RecordsAWaitWithItsFlagsAndNeverUndoesACancel,
//     TestJobStorage_RequeuesWithTheAttemptCountedAndKnowsATargetByItsColumn.
//   - Every step after the baseline has a test on its rows (D228); the baseline, 0086, folded
//     steps 0049 to 0086, whose tests went with them (D460). A database built from it holds
//     production's schema word for word, as the fold found against the golden the steps built.
//     Enforced by TestMigrate_FreshSchemaEqualsTheGolden from then on, and review.
//   - Every write to a row people edit (a field set by hand, a library, a user, a role, a setting)
//     raises its revision (sql.md M1). Enforced by TestRevision_EachUpdateOfAnEditedRowRaisesIt.
//   - The schema keeps the rules D303 put in the engine: every table, both databases', STRICT; a
//     work and a sequence an item of their kind; an id at a source only with its source; every
//     library's hours between checks, one at least, whatever it notices changes by (D541 §1); one
//     sort key per item in each locale; the full-text indexes rewritten only on change; an index for
//     each path a query takes. Enforced by TestSchema_EveryTableIsStrict,
//     TestSchema_RefusesRowsThatBreakTheirRules,
//     TestMigrate_EveryLibraryHasItsHoursBetweenChecksAfterStep0101,
//     TestSchema_ASortKeyIsOnePerItemInEachLocaleAndReadByIt,
//     TestSchema_TheTextIndexesAreRewrittenOnlyOnChange and TestSchema_EachPathsIndexServesIt.
//   - A foreign key whose parent can be deleted, or that cascades or sets null, has an index on its
//     child columns, or is listed with why (D303, DL3). Enforced by
//     TestSchema_AForeignKeyWhoseParentCanGoHasAChildIndex.
//     The runner's handling of such a step, and of a rebuild, is tested on synthetic steps in
//     TestMigrate_ADataTransformingStepKeepsTheRowsAndRaisesTheCompatibleVersion and
//     TestMigrate_ARebuildKeepsTheIDsAndTheIDSequence.
//   - Open and the runner take their choices (the reader pool minimum, the free-space database
//     multiple) from the caller and refuse zero, never a value from here (D201). Enforced by
//     TestOpen_RefusesOptionsNobodyChose.
//   - A migration the free space cannot hold, the snapshot plus a rebuild's worst case, is refused
//     before anything is written (D228 §4).
//     TestMigrate_RefusesWhenTheFreeSpaceCannotHoldItAndChangesNothing.
//   - Every query for a title's live files takes the live files of its live versions, so they
//     agree once a version can be removed. Enforced by
//     TestTitleFiles_EveryQueryLeavesOutARemovedVersion.
//
// # Read before changing
//
//   - D6: sqlc, no ORM.
//   - D31: SQLite, pure-Go driver, WAL, pragmas read back (as refined by D193).
//   - D181: the migration policy and our small runner.
//   - D228: until migrations are live, a baseline and one step, and a change folds the last step.
//   - D460: migrations are live from the baseline at 0086, production's schema.
//   - D185: the schema as SQL that runs.
//   - D303: the data-layer principles (standards/sql.md §13).
//   - D596: each database's own checkpointer; no commit runs a checkpoint.
//   - D173: tombstones, not deletes; live_* views.
//   - docs/contributors/design/plans/schema.md, docs/contributors/design/plans/migrations.md.
//   - docs/contributors/standards/sql.md.
//
// # Where to change
//
//   - storesources/: the store's tests that read the whole module's sources (every generated query
//     has a caller, nothing else runs ANALYZE), apart so the store's own tests stay cached.
//   - open.go is a twin of orpheum-connect's (look-alike-watch-list.md, Twins): a change to it is
//     copied there in the same batch, and checked to work there; ours.go is Orpheum's own.
//   - migrations/: numbered SQL files, each with its line in migrations/SHA256SUMS (sha256sum's
//     format). Migrations are live (D460): a schema change is the next step, append-only, and
//     the baseline, 0086_baseline.sql, is never folded again. The goldens are regenerated with
//     go test ./internal/store -run Golden -update.
//   - queries/: one .sql file per concern; run make generate.
//   - cache/schema.sql and cache/queries/: cache.db. Raise a part's version on any change to its
//     statements; a new table goes in the part it belongs with, or in a new part (D646).
//   - cache.go: OpenCache, and cache.db's Read and Write; cache_parts.go: the parts, their record
//     and what an open discards and builds. jobs.go: the job queue's storage on
//     cache.db (JobStorage), which internal/platform/jobqueue drives.
//   - search.go: search's three statements, hand-written because sqlc cannot parse FTS5's MATCH;
//     static SQL with parameters only.
//   - checkpoint.go: the checkpointer each database opened with a clock runs (D596).
//   - open.go: Open, the pragmas and their read-back, Read, ReadTx, Write, Commits and OrNotFound;
//     derive.go: WriteUnlessUnchanged and WouldWrite;
//     writer_gate.go: the order in which writes take the one writer; tally.go: counting each
//     statement into its context's tally.
//   - steps.go and migrate.go: the embedded steps and the runner (D181); migrate_checks.go: the
//     checks a step cannot make of itself (dangling foreign keys, reissued ids, views that no
//     longer compile); step_record.go: the applied steps' checksums, and the refusal of a file
//     below the baseline (D228).
//   - backup.go: VACUUM INTO, and reading a backup without changing it.
//   - statistics/persistent.tsv and statistics.go: the committed planner statistics and their
//     loading; TestReferenceScale writes them with -update-statistics.
//   - invariants.sql and invariants.go: what must never be true of persistent.db, as queries that
//     return where it is (D303, M7); add one with each rule a row or a set of rows must keep.
//   - migrate.go's requireSpaceToMigrate: the pre-migration free-space preflight, which measures
//     through internal/platform/diskspace.
//   - failure.go: IsStorageFailure, a database's disk failing rather than what was written, which
//     parks the work that writes (D231 §5).
package store
