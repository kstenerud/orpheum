> **ABOUTME:** The Go half of the 2026-12-12 test audit: where the Go tiers' time goes, by package and test, and each finding with its evidence, its cost, the change proposed and what could slip through.

# Go test audit, 2026-12-12

This audit was read-only. No test, lint or build was run.

Sources:
- the recorded timings in `.dev/test-timings/go/` (20 passes) and `.dev/test-timings/go-integration/`;
- `/yoloai/cache/check-pr-2026-11-30f.log`;
- the code at HEAD ("test(web): the skipped row's test presses until a card has focus, not the row's See all").

**M** marks a measured figure, taken from the recorded timings or logs. **I** marks an inferred one, reasoned from the code and not measured.

How to read the timings:
- The unit tier is mostly cached. Of 20 passes, the uncached ones took 76–79 s (M); the cached ones took 20–29 s.
- Per-test milliseconds are inflated by contention: 4791 tests sum to about 3815 test-seconds inside a 79 s pass. Package wall time is the useful figure. Per-test numbers below are medians over the passes in which the package actually ran.

## 1. Top 15: where the time goes

| # | Package / test | Tier | Wall (M) | Cause |
|---|---|---|---|---|
| 1 | `store` `TestReferenceScale` | integration | 72–80 s alone, 134–162 s since 12-11 | The fill takes 65.9 s of a 70.7 s run (M, check-pr log). Every row goes through an unprepared `ExecContext`: about 13.7k videos × ~13 statements, about 250k SQL compiles (I). |
| 2 | `store` `TestReferenceScale_ListsStayAsFastWithTheDeepestFolderOwningAPlace` | integration | 134–162 s, alongside #1 | Runs a **second full `fillReferenceScale`** in parallel with #1. The two fills contend (I: on modernc's global allocator lock, `libc allocatorMu`), so the tier went from about 80 s to about 150 s (M). |
| 3 | `core/api` (727 tests) | unit | 69–70 s, the critical path of the uncached pass | Many in-process SQLite databases. test-weight §35 measured 5–9.9 s of CPU in the driver's allocator lock. 725 of 727 tests are already `t.Parallel`. |
| 4 | `core/identify` | unit | 49.5–52.6 s | Three tests: `TestPass_OverRandomLibrariesAgain…` (12 subtests of 9–13 s), `TestMatch_ASweepSearchesAgainTwoHundredTitles…` (22–33 s) and `TestPass_OverAnUnchangedLibraryRunsTheSameStatements…` (15–19 s). |
| 5 | `cmd/orpheum` | unit | 37.7–41 s | `TestChooseEncoder_TwoWorkingGPUsAreMeasuredOnAClipAndLogged` (16–33 s) and the `TestPlayback_*` tests (9–10 s each): shell fake-FFmpeg spawns plus whole servers. |
| 6 | `core/auth` | unit | 28.3 s | PBKDF2 at `proof.RealmRounds = 600_000` (discovery/proof/realm.go:16), run again on every `karlsPersonKey` call. Tests: `TestPersonKey_…` 13.1 s, `TestTakeRealmSignIn_TakesTheOldKey…` 10.5 s, `TestRealmKey_…` 9.1 s, `TestTakeRealmSignIn_TakesARightProof…` 7.1 s. |
| 7 | `core/assembly` | unit | 22–26 s | `TestScenario_S25_…` (19–26 s): 200 films and an overnight back-off, all through jobs and SQLite. |
| 8 | `store` (145 tests) | unit | 19.7–25 s | 45 `openMigrated` calls, each running a **full Migrate** (store_test.go:43; storetest's template cannot be imported because of the cycle). `TestQueryPlans_*` take 4–5 s. |
| 9 | `core/library` | unit | 18–24 s | Spread out: no test over 3.5 s, so the cost is per-database setup. |
| 10 | `core/chunks` | unit | 19–20 s | `TestStartOnLadder_*` and `TestHandleMakeChunks_*` at 7–8 s: ladder trials through fakes. |
| 11 | `core/backup` (26 tests) | unit | 17.7 s | `openAt` (backup_test.go:60–76) runs `store.Open` plus a **full `Migrate`** per test, plus key generation. |
| 12 | `archtest` | unit | 11–17.6 s | `go list -deps -json`/`-export` subprocesses (already behind `sync.Once`). `TestArch_EachTableHasOneWritingPackage` takes 4.7 s. |
| 13 | `core/nodes` | unit | 10–12 s | Spread out. |
| 14 | `cmd/orpheum` `TestM2_*` / `TestPlayback_EachContainerAdded…` | integration | 18 s / 13 s | Real FFmpeg, by design. |
| 15 | `core/api` `TestNeedsAttention_CountsASeriesUnplacedEpisodesPastFiveThousand` | unit | 11.3 s | 5000+ rows. Already reduced once (§34). |

Others between 7 and 11 s (M): providers/trakt 10.7, storesources 9–10, interest 8.8, problemreport 7.9, jobs 7.7, execx 7.5.

## 2. Ranked findings

### F1. Prepare the reference-scale fill's statements once
- **Evidence:** `refscale_test.go:233–297`. `fillReferenceScale` sends every insert through `filler.tx.ExecContext(query, args…)`, plus a `SELECT last_insert_rowid()` per row in `lastID()`. The check-pr log shows "53.3 MB, filled in 1m5.9s" out of 70.7 s (M). test-weight §34 found that SQL compiling dominated seeds and cut them 17× by preparing once (M, earlier).
- **Change:** `tx.PrepareContext` each statement once and reuse it. Take the id from `Result.LastInsertId()` instead of a query. The rows stay byte-identical: the PCG(1,2) sequence and the order are unchanged, so the comparison with `statistics/persistent.tsv` is untouched.
- **Saving (I):** the fill drops from about 66 s to about 5–10 s, so each refscale test drops from about 70 s to 10–15 s, and the integration tier from about 150 s to about 30 s (about 120 s per integration run, in check-pr and CI).
- **Risk:** low. The statistics comparison is a built-in tripwire: if the data changed, it fails.

### F2. Fold the deepest-folder test into `TestReferenceScale`, or remove it
- **Evidence:** `refscale_folders_test.go` (75 lines) repeats `openTemporary`, the baseline migration and the whole fill. It then times `referencePages` best of 9 before and after steps 117–118. Since it landed on 12-11, the tier went from 77–86 s to 140–165 s (M). Its question, D671 §3, is answered: step 0118 fixed the view. The absolute `pageBudget` of 50 ms in `checkPageBudgets` still guards every page.
- **Change, option (a):** time `referencePages` inside `TestReferenceScale` at the step-116 point, then again after the last step, in the one database: `OnBeforeStep`, or migrating in two halves. That needs one fill, not two.
- **Change, option (b):** delete the test and rely on `pageBudget`. Owner's word needed (rule 5, `Test-Weakened`).
- **Saving (I):** about 70 s of integration wall today. With F1 alone it saves about 10 s.
- **Risk:** (a) none; (b) a 20% relative slowdown under 50 ms would go unseen.

### F3. The step-count metric as proposed cannot be built on this driver; use page counts or keep the wall clock with a wide relative margin
- **Evidence:** the proposal (plans/navigation-and-widgets-answers-2026-10-27.md, near line 7413) wants `sqlite3_stmt_status` VM steps. modernc.org/sqlite v1.59.0 does not expose it. `Xsqlite3_stmt_status` exists in `lib/`, but needs the driver's unexported statement pointer and TLS, so reaching it means reflection or unsafe code into the driver. The driver does expose `(*conn).Status(DBStatusOp, reset)` (dbstatus.go): CacheHit, CacheMiss and CacheWrite per connection, reachable through `sql.Conn.Raw`.
- **Metrics now:**
  - The folders test's `after > was+was/5 && after > was+5ms` is a relative wall-clock comparison of two runs in one process. That is the sound way to use a clock. But A121's 29% on CI against 8% locally is just as likely a real difference in that hardware's cache behaviour as noise: page-cache size changes which plan costs what.
  - `pageBudget = 50ms` is absolute and machine-dependent. Series progress runs at 21 ms locally (M), about 2.4× headroom. Slow CI hardware could trip it.
  - `stepBudget = 10s` against steps of 56–148 ms (M) is fine.
- **Change:** for a machine-independent "did this query get more expensive" check, compare the page-access count (CacheHit+CacheMiss, after a reset) of each reference page before and after. It is deterministic for one database and one plan. It is blind to CPU spent inside one step (string work, JSON), so keep the wall clock as a log line plus the absolute budget. Fallbacks:
  - thread CPU time (`getrusage(RUSAGE_THREAD)` under `LockOSThread`): less noisy than the wall clock, still machine-dependent;
  - perf instruction counts: GitHub hosted runners likely have no PMU (I).
- **Saving:** no time; it removes a flake class.
- **Risk:** low. Needs the owner's choice, since the plan names stmt_status.

### F4. Memoize the 600k-round PBKDF2 in auth's tests
- **Evidence:** realm_test.go's `karlsPersonKey` calls `proof.PersonKey` (`RealmRounds = 600_000`, realm.go:16, used at :66) on each of its 20 calls. The service derives keys again at createUser, ChangePassword and SetRealm. Four tests take 7–13 s each (M); the package wall is 28.3 s (M). Argon2 is already cut to 8 KiB × 1 for tests (settingstest.go:25–27). PBKDF2 has no such setting.
- **Change, step 1:** memoize the expected key per password in the test helper (`sync.Map`).
- **Change, step 2:** to reach the service's own derivations too, make the round count a field the service takes, default `RealmRounds`, with tests passing a small count. That is a production seam for tests: weigh it against tests-reaching-into-code. The rounds must stay equal on both sides of the proof, and discovery's tests must keep the real count.
- **Saving (I):** step 1 cuts the package from about 28 s to about 15 s. Step 2 cuts it to under 5 s. It is not on the unit critical path (api, 70 s), so the gain shows mostly in `make spot` and in CPU shared with api.
- **Risk:** step 1 none; step 2 low.

### F5. One migration template per process in `store` and `backup`
- **Evidence:**
  - `store_test.go:43` `openMigrated` runs a full `Migrate` (baseline `0086_baseline.sql`, 56 KB, plus steps 0087–0118 and the statistics load) for each of 45 calls.
  - `backup_test.go:60–76` `openAt` does the same for 26 tests.
  - `cmd/orpheum/serve_test.go:437` is the third.
  - `storetest.OpenMigrated`/`WriteMigrated` already build a `sync.Once` template and copy it.
  - test-weight's "Looked for and left" table covered seeds, not migrations.
- **Change:**
  - backup: call `storetest.WriteMigrated(tb, path)` before `store.Open`. That is the existing mechanism, so no rule-11 conflict.
  - store, in package, where the import cycle bars storetest: give `openMigrated` a `sync.Once` template copied per test, the same shape as storetest's.
  - That leaves two implementations of one job. Either move the template core into a tiny leaf package both import, or record the pair as the sanctioned exception. Rule 11: ask the owner which.
- **Saving (I):** a full migration on a fresh file is about 0.1–0.3 s of CPU under contention, so about 70 migrations come to roughly 10–20 CPU-seconds. Expect about 3–6 s of wall for store and backup each.
- **Risk:** low. Each test still gets its own file. Keep one test per package migrating from empty, which the migration tests already do.

### F6. ChooseEncoder: an in-process fake `Runner` instead of the shell fake FFmpeg
- **Evidence:** `cmd/orpheum/node_encoder_test.go:42` takes 16–33 s (M). `speedtrial.MeasureForChoice(runner Runner, …)` takes an interface. The test drives `fake-ffmpeg.sh`, a /bin/sh script that forks env and cat several times per run, once per trial. The test's subject is "measured on a clip and logged", which is about choosing and logging, not process handling. execx's own tests cover that.
- **Change:** pass a `Runner` fake that returns canned speeds. Keep one test of the shell path elsewhere. It already exists in execx and in the `TestPlayback_*` tests.
- **Saving (I):** about 15–30 s of test time, and 5–10 s of cmd/orpheum's 38–41 s wall.
- **Risk:** low.

### F7. identify's random-library test: 12 seeds is a nightly amount, not a per-change one
- **Evidence:** `random_test.go:33` runs 3 kinds × 4 seeds, each building two libraries, whole and batched (`identify.BatchRows(…,1)`): 12 subtests of 9–13 s (M, contention-inflated). Package wall: 49.5–52.6 s (M). test-weight §13 already noted "seeds raised and left raised".
- **Change:** in the unit tier, run 1 seed per kind, rotating with the day or the commit so coverage still accumulates. Run all 4 in `check-everything`. The sweep test (`match_test.go:470`, 201 films × 4 rounds, 22–33 s) is sized at production's batch of 200, which is the point of it. Keep it, or move it to the integration tier.
- **Saving (I):** identify drops from about 50 s to about 25 s.
- **Risk:** this weakens the per-change run. Owner's word required (rule 5).

### F8. core/api is the unit critical path; split it across processes
- **Evidence:** 69–70 s of the 76–79 s uncached pass (M). 725 of 727 tests are already parallel (M), so more `t.Parallel` is no lever. §35 measured 5–9.9 s of api's CPU in modernc's allocator mutex (`libc allocatorMu`, mem_musl.go:30). That lock is process-global, so one package's tests serialize on it however many cores there are.
- **Change:** split core/api's tests into 2–4 processes. Two routes:
  - by package: move route groups into sub-packages, a real design change;
  - by sharding: have go-test run `go test -run` with disjoint name sets as separate processes, which is the lead's pipeline domain.
- **Saving (I):** if lock-bound, the critical path drops from about 70 s to the next package (identify, about 50 s, or about 25 s after F7). An uncached unit pass drops from about 79 s to 40–50 s. Unmeasured: profile one api run with `-cpu` set and check that mutex wait dominates before acting.
- **Risk:** medium effort, no test change.

### F9. Smaller items
- `TestScenario_S25_ATMDBOutageOvernight…` (assembly, 19–26 s M): 200 films is the story's number (D231 §5). Its claims (the films are listed at once, the probes stay under 20, every fetch is done at its first attempt) would hold at 20 films. Owner's word, since it is a scenario with stated numbers.
- archtest: the `go list -export -deps` call (writers_test.go:223) costs about 4–5 s and is already `sync.Once`. It is fine as it is. Only a cache keyed on go.sum and the tree would help, which is not worth it.
- `store` `TestQueryPlans_EveryQueryReadsByAnIndexOrSaysWhy` (unit) and refscale's `checkQueryPlans` (integration) both check that the listing queries avoid full scans:
  - the unit test checks every query, using the committed statistics that Migrate loads;
  - refscale checks only the listing queries, using fresh ANALYZE statistics.

  The overlap is deliberate (the planner with real statistics against the committed ones), and the statistics comparison makes the two agree. Leave both: the cost is small.

## 3. Proposed removals, consolidations, weakenings

| Test | Proposal | Why |
|---|---|---|
| `TestReferenceScale_ListsStayAsFastWithTheDeepestFolderOwningAPlace` | Consolidate into `TestReferenceScale` (one fill), or remove | Second full fill; question answered by step 0118; `pageBudget` still guards. About 70 s. |
| `TestPass_OverRandomLibrariesAgainWritesNothingAndMakesNoTitleEachPass` | Weaken in the unit tier to 1 rotating seed per kind; all seeds in check-everything | 12 × ~10 s. Owner's word (rule 5). |
| `TestChooseEncoder_TwoWorkingGPUsAreMeasuredOnAClipAndLogged` | Keep the assertions, swap the shell fake for a `Runner` fake | The process path is covered elsewhere. |
| `TestScenario_S25_…` | Optionally 200 → 20 films | Claims are independent of count. Owner's word. |
| `TestMatch_ASweepSearchesAgainTwoHundredTitlesFoundToMatchNothing` | Keep; optionally move to integration | 200 is production's batch size; that is the claim. |

Nothing found that duplicates the web tests. The lead's pipeline work was not examined.

### Production code kept or bent for tests (extends tests-reaching-into-code-2026-12-07.md)
New beyond that file's list (I, from reading; check against `scripts/tests_read_code.allow`):
- `identify.BatchRows` and `identify.RaiseSearchRules`, used by random_test and match_test. Where they are exported only through export_test.go, they are already covered by the "export_test files (identify 7)" count. Confirm that neither is a production export used only by tests.
- F4 step 2 would add one more seam (PBKDF2 rounds). Weigh it before adding.
- No other production code shaped for tests found in the slow packages.

## 4. Checked and found fine
- **t.Parallel coverage:** about 100% in every slow package (api 725/727, store all, identify, auth, library) (M, by grep). No lever left there.
- **Real time:**
  - the rtcapi pacer runs on a fake clock;
  - the remaining `time.Sleep` calls are 1–10 ms polls (operations_test:337, nodes/connection_test:66, discovery one_copy/session, diskschedule, execx watch, fdproxy channel_test:741, agent answer/devices, store slow_write/writer_gate);
  - `lossy_link_internal_test.go:141` sleeps for its loss window, which is short;
  - execx film/fdproxy kill bounds (`took > 30s`) are upper bounds, not waits.

  None shows in the slow lists.
- **Argon2:** already cheapened for tests (settingstest.go:25–27; auth_test.go:344).
- **stepBudget** of 10 s against 56–148 ms steps: wide enough to never flake, tight enough to catch a rewrite of a big table.
- **storetest.OpenMigrated:** the template plus copy plus no-op re-migrate plus `CheckInvariants` (23 queries plus 2 FTS integrity checks) at cleanup is a sound shared prerequisite. Its cleanup checks run once per test; at about 25 small queries they are cheap against the test.
- **go-dev pass:** about 1 s (M).
- **Integration tier selection:** tag-limited, `-run`-limited and impact-scoped given BASE. Without refscale it is about 29–36 s (M).
- **archtest's `go list` calls:** behind `sync.Once`.
- **A prebuilt reference-scale database cached on disk:** possible, keyed by a hash of the baseline SQL and the filler source. With F1 it is not worth the stale-cache risk, so not recommended.
