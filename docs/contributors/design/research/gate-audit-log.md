> **ABOUTME:** The daily audit of each check type: whether every step its slowest run of the day ran
> needed to, or a verdict, map or cache it could have trusted was thrown away. The procedure, then one
> dated entry per check type per day. Every gate change it finds is the owner's (AGENTS.md rule 2).

# The daily gate audit

The owner, 2026-12-21: "Let's make the check audit you just did into a regular thing", with the
reminder put out by the check itself, "a mechanical thing, so that it doesn't become a rule that an
LLM can forget", and at most once a day per check type. The audit it repeats is
[check-pr-verdict-audit-2026-12-20.md](check-pr-verdict-audit-2026-12-20.md).

## The reminder

`scripts/gate_audit.py`. Every run `gate_runs.record` records (make check, check-turn,
check-browser, check-pr, spot, and any type added later) asks for its type's reminder. The first run
of a UTC day in the main checkout prints it and leaves it in `.git/gate-logs/audit-due/`; the Stop hook
says it at the next turn's end, once, as a passing gate's output reaches no one. An agent's worktree
leaves none and does not spend the day's mark.

## How an entry is made

1. `make gate-audit TARGET=<type>`. It prints the type's runs of the last day (count, median,
   failures), the slowest one's steps longest first, what that run's steps chose not to run and why
   (`.git/gate-logs/decisions.jsonl`, written by `gate_audit.decided`), and for check-pr, revert-red's
   lookups for the run: how many files each lookup found kept, stale or unprobed, and the files probed
   longest with why.
2. Ask of each long step: did what it tests change since it last passed? A step that ran in full
   with nothing it reads changed, a stale verdict whose `changed since` names nothing it reads, or a
   lookup that found "never probed" for a file the background probe should have probed, is a verdict
   thrown away. "No complete browser map", "may reach any" and the like are a scope widened for want
   of knowledge: name what knowledge would have narrowed it.
3. Where the report cannot answer, read the run's log (`.git/gate-logs/<type>-verbose.log`), and
   make the report answer it next time: a step that decides how much to run says why through
   `gate_audit.decided`, so its reason lands in the record and not only the log.
4. Write the entry below: the run audited, what was needed, what was tossed, and the proposals, each
   with what it saves. A day with nothing tossed is one line. Proposals go to the owner; none is built
   unasked.

## Entries

### 2026-12-25: make check

- **Runs:** 22 in the day, median 110 s, 10 failed. The slowest, 717 s against a budget of 90 s
  (2026-12-24 23:25, main checkout), at a load of 48.6 to 32.8 with agents' runs beside it, failed in
  the browser tier (218 s of the browser steps' 296 s); web-test 195 s, go-vet 167 s, web-format-check
  158 s, go-test 147 s.
- **Needed, or tossed?** Two scopes were widened, both closed by gate changes committed after it ran.
  web-test and the related browser tests ran every test because `system-backups.test.tsx` was
  deleted: "perf(web-tests): a deleted test file narrows the web run like any change" ends that.
  test-e2e-reached ran every spec, both passes, for want of a complete browser map, which the
  receiver's chunks had kept incomplete since 12-23: "fix(browser-map): the cast receiver's build
  records its chunks, so a player change runs the receiver's specs" is meant to complete it. The next
  run after a browser change shows whether it does. go-fmt, the generated checks and web-typecheck
  trusted their passes. The rest is the load. No new proposal.

### 2026-12-25: make check-pr

- **Runs:** 9 in the day, median 413 s, 3 failed. The slowest, 1749 s (2026-12-24 10:00, v0.9.1's
  batch, passed), is the one the 12-24 entry already audits. Revert-red took 1441 s of it: 85 files, 54
  stale, 29 kept.
- **Needed, or tossed?** Most of the stale verdicts' "changed since" lists name cast-receiver files
  (`device.ts`, `device.test.ts`, `guest-…`) for web-client files such as `modal-dialog.tsx`, whose
  probe then ran 201 s of "the tests using what it changed". Whether a receiver file is read by those
  tests the record does not say, because a verdict's dependency set is kept but not why each file
  is in it. Two of the slowest probes were the cost Proposal G removes (a nothing-reverted run
  repeated for the next red), and the browser probes are the cost F batches. Both were built after
  this run ("perf(revert-red): …"). The 2026-12-25 00:03 run failed on F23 and F4, both read in
  flakes.md, and two files found with nothing to notice, tested since.
- **Proposal, for the owner:** revert-red's audit line names, for one stale file, which test reads
  the file that made it stale. That shows whether the web's dependency set is too wide. It is a
  report change, saving nothing until it finds a wide set.

### 2026-12-26: make check-browser

- **Runs:** 16 in the day, median 210 s, 7 failed. The slowest, 379 s (2026-12-25 10:22, main
  checkout, passed) at a load of 19.6 to 5.8: web-test-browser 209 s, test-e2e-reached 170 s.
- **Needed, or tossed?** web-test-browser-related ran every test because "Home and a library's list
  have no gear" deleted `library-configure.css` with its page. The deleted-source change built today
  (12-25's check-turn entry) follows the page, but a deleted stylesheet still widens to everything,
  as the reach reads no CSS. test-e2e-reached ran every spec, both passes, because
  `key-listening.ts` was new and in no chunk the map knows: the map cannot place a file it has not
  built, which is needed. **Proposal for the owner:** a deleted stylesheet narrows as a deleted
  source now does, to the tests that reach the files importing it at the base. A stylesheet is
  deleted with its page, so it would let that run narrow as far as the page's own deletion; how
  much of the 209 s that saves is not measured. It comes up a few turns a week while slices move
  pages.
- **Built** (the owner's go, 2026-12-26: "test the stylesheet proposal and adopt it if it gives good
  savings"): "perf(gates): a changed or deleted stylesheet runs the tests reaching what imports it,
  and markdown none". Tried on the five December commits that deleted a stylesheet, the sheet rule
  alone saved nothing: each also changed a README, which the reach did not read, so each still ran
  whole. Markdown, which nothing imports, now reaches no test but those reading files by path, which
  run on every change. With both, four of the five narrow: the unit run to 398 to 463 of 648 files,
  the browser run to 97 to 115 of 130 (11 to 25 % fewer). The fifth also changed a NOTICE and
  images, and still runs whole. A change of stylesheets alone narrows further.

### 2026-12-26: make check-pr

- **Runs:** 14 in the day, median 469 s, 8 failed. The slowest, 1332 s against a budget of 3510 s
  (2026-12-25 23:14, the D852–D861 batch, failed) at a load of 16.7 to 3.0: revert-red 1050 s (84
  files, 35 stale, 49 never or not yet probed), the browser tier 187 s, web-lint-full 66 s,
  integration 54 s.
- **Needed, or tossed?** Needed: the batch was 53 commits, and none of its 84 files had a verdict
  current for its own change, so every probe was owed. The two slowest, `ui-gallery-settings.tsx`
  and `identify.tsx`, each ran about 280 s of vitest related after its narrower steps passed: the
  ladder doing its job on a revert no narrower test caught. The browser tier ran because the map
  could not place `api/openapi.json`, which the batch changed. The run failed on a file
  with nothing to notice, since tested or explained (the owner's `Refactor-Only:` for `metadata.go`).
  Nothing tossed; no proposal.
- **The next run** (2026-12-26, 1256 s, failed) passed code revert-red; browser revert-red found four
  files no test noticed reverted. Three now have tests ("test(web): the sign-in failures are on the
  account and person pages, and the gallery's lapse is a year at most (D861)"); the fourth,
  `identify.tsx`, only lost `useLookAgain` to `look-again.tsx` unchanged (D857), and carries the
  owner's `Refactor-Only:` (2026-12-26).

### 2026-12-26: make check

- **Runs:** 24 in the day, median 122 s, 12 failed. The slowest, 510 s against a budget of 90 s
  (2026-12-25 18:57, main checkout, passed) at a load of 8.0 to 11.4: the browser steps 411 s
  (web-test-browser 236 s, test-e2e-reached 175 s, all 41 specs, both passes), go-test 96 s.
- **Needed, or tossed?** Eleven steps trusted their passes. The 41 specs were reached, not widened
  for want of a map: the changes since its nearest pass were the Chromecast Play fix and the
  withdrawn banner's storage key, in the player and the shell every spec loads. web-test-browser-related
  narrowed to what the changes reach. Nothing tossed; no proposal.

### 2026-12-26: make check-turn

- **Runs:** 30 in the day, median 111 s, 11 failed. The slowest, 269 s against a budget of 90 s
  (2026-12-25 21:26, main checkout, passed) at a load of 6.4 rising to 39.1, with build agents beside
  it: go-test 255 s, web-test 252 s, go-vet 248 s, web-format-check 214 s, go-lint 213 s.
  check-generated-sql, check-generated-api and web-typecheck trusted their passes.
- **Needed, or tossed?** web-test again ran every test because a web source file had been deleted
  (`network-admin-away.tsx`, D861 §2): the case 12-25's proposal names, a second turn in two days.
  The proposal, since agreed and built (12-25's entry), narrows such a run to the tests that reached
  the deleted file at the base, plus those reaching what changed. The rest of the run was the load.
  No new proposal.

### 2026-12-26: make spot

- **Runs:** 219 in the day, median 46 s, 74 failed. 38 runs, 652 s, ran on a tree an earlier run had
  passed; 20, 1038 s, ran again on a tree that had failed. The slowest, 189 s (2026-12-25 22:46, main
  checkout, the D861 §5 sign-in failures' first commit, failed) at a load of 18.7 to 28.4: go test of
  9 packages 146 s, vitest on 439 files 121 s, golangci-lint 27 s, go vet 27 s, the reference-scale
  test 22 s.
- **Needed, or tossed?** Needed: the change was a new migration step, the generated API and SDK, and
  a word in `en.ts`, which every page's tests render, so the 439 files were what it reached. The
  1038 s on failed trees is commits refused and retried after a fix elsewhere in the tree (the lint
  of a moved function, a page's size ceiling), each run testing again what had passed. The 652 s on
  passed trees is not explained by the report: the pass key (12-22) should have ended those runs at
  once. Not yet read which part of the key differed; the next audit should make the report say
  (`gate_audit.decided` on a key's miss). No proposal until it does.

### 2026-12-25: make spot

- **Runs:** 209 in the day, median 32 s, 68 failed, most in agents' worktrees. 36 runs, 338 s, ran on
  a tree an earlier run had passed; 14, 412 s, ran again on a tree that had failed. The slowest, 115
  s (2026-12-24 11:20), failed: vitest on 71 related files 81 s, go test of 4 packages 60 s, the web
  type check 45 s. Each step tested what its change reached.
- **Needed, or tossed?** The 338 s on passed trees is the waste 12-22's proposal names, still not
  decided: spot keeps its pass keyed by the working tree, and a run on a passed tree ends at once.
  It would save about 340 s a day at today's rate, down from 1000 s on 12-23.

### 2026-12-25: make check-turn

- **Runs:** 33 in the day, median 106 s, 8 failed. The slowest, 168 s against a budget of 90 s
  (2026-12-25 01:21, main checkout), passed at a load of 20 to 34, with an agent's runs and the
  arrow-key browser tests beside it: web-test 163 s, go-test 146 s, web-format-check 144 s, go-vet
  134 s, go-lint 114 s. check-generated-sql and check-generated-api trusted their passes.
- **Needed, or tossed?** web-test ran every test because `web/apps/web/src/switch-user-code.tsx`
  had been deleted (slice 8). A deleted source file widens the run to everything, as a deleted test
  file did until 12-25's change. Every test that imported it had to change with it, or the type
  check would fail, so the tests the changed importers reach already cover the deletion.
  **Proposal for the owner:** a deleted source file narrows the web run to the tests that reached it
  at the last pass (the import graph at the base), plus those reaching what changed. That saves
  about 100 s of a turn that deletes a web file, a few turns a week while a slice moves pages.
  The rest of the run was the load.
- **Built** (the owner, 2026-12-26: "yes to the proposal"), in `perf(gates): a deleted web source
  runs the tests that loaded it, not the whole web suite`: the files that loaded a deleted source
  are read as the base had them, and the tests reaching them run; a loader the setup files load, a
  deleted declaration or non-source file, or a reach that cannot run still runs the whole suite. On
  12-26's deletion of `network-admin-away.tsx`, 115 test files instead of every one.

### 2026-12-25: make check-browser

- **Runs:** 24 in the day, median 296 s, 3 failed. The slowest, 398 s (2026-12-25 01:24, main
  checkout), at a load of 25.5 falling to 4.9 with slice 6a's agent building beside it, failed in
  test-e2e-reached (193 s) on F4, the Watch Together in-step check (284.0 ms against 200; flakes.md
  now names a suspect, the follower's seek-only 400 ms).
- **Needed, or tossed?** Both steps ran everything. web-test-browser-related ran every test because a
  source file was deleted, the same widening as check-turn's entry above, and its proposal covers it.
  test-e2e-reached ran every spec, both passes, for "no complete browser map", and that was a
  verdict thrown away: check-pr's full tier had made a complete map at 00:34, but in its own tree.
  `scripts/check_pr_snapshot.py` linked the map into that tree only where the working tree already
  had one, and a remade sandbox has none. So since the remake of 12-23, every full tier made its map
  where no make check read it, and every make check that touched the web ran the whole end-to-end
  tier. **Fixed** under the owner's go-ahead for gate changes ("fix(gate): check-pr's tree shares
  the browser map even when the working tree has none yet"). The stranded map was copied back too,
  which saves about 190 s of most turns that change the web client.

### 2026-12-24: make check-pr

- **Runs:** 2 in the day, median 1806 s, 1 failed. The slowest, 1862 s against a budget of 1740 s
  (2026-12-23 21:28, main checkout), at a load of 0.9 to 5.4, failed: revert-red 1572 s, the browser
  tier 759 s, the web's full lint 51 s. The other, closing v0.9.1's batch (2026-12-24 10:00), passed
  in 1748 s.
- **Needed, or tossed?** Revert-red's 1572 s held one hang and one red tree, not verdicts thrown away.
  901 s was `scripts/in_dev_image.py`'s probe timing out on a test that waited forever for a run that
  never started, fixed since ("test(gate): in_dev_image's terminate test gives up instead of hanging
  when the run never starts"). Five web files' probes were PROBE_BROKEN: their tests failed with
  nothing reverted, the Calibrate display work red at that commit, fixed before the batch closed. 33 of
  the 35 files were "never probed" because the sandbox had been remade that day, and the background
  probe's verdicts went with it; the browser tier ran in full for want of a complete browser map, for
  the same reason. Both are the remake's cost, covered by the question already put to the owner
  (carry the pass records and the browser map over a remake). No new proposal.

### 2026-12-24: make check

- **Runs:** 14 in the day, median 102 s, 10 failed. The slowest, 670 s against a budget of 90 s
  (2026-12-23 22:38, main checkout), at a load of 11.7 to 4.4, failed in the browser tier (303 s). The
  turn's steps ran alongside: go-test 196 s, go-vet 187 s, web-test 173 s, generate-sql 171 s,
  go-lint 159 s. The failure's own log was overwritten by a later failure, so what failed is not on
  record.
- **Needed, or tossed?** The run came after the sandbox was remade. It ran every end-to-end test,
  both passes, for want of a complete browser map, the cold start the make check-browser entry below
  records. web-typecheck trusted its pass and did not run; web-test and the related browser tests ran
  only what the changes reached. The rest is the load: the steps ran together on a machine where an
  agent's runs were going too. 1 run, 271 s, ran again on a tree an earlier run had failed, a re-run
  after a fix. No new proposal: carrying the map over a remake is the question already put to the owner.

### 2026-12-24: make check-browser

- **Runs:** 4 in the day, median 145 s, none failed. The slowest, 396 s, is the cold run after the
  sandbox was remade (2026-12-23 19:57), which 2026-12-23's entry already records under "Later that day".
- **Needed, or tossed?** As recorded there: the remake threw away the pass record and the browser
  map, not a verdict the gate held. The other runs were near the median. No new proposal; the
  question already put to the owner (carry both over a remake) covers it.

### 2026-12-24: make check-turn

- **Runs:** 4 in the day, median 122 s, none failed. The slowest, 258 s against a budget of 90 s
  (2026-12-23 19:53, main checkout), at a load of 0.6 rising to 7.8: web-lint 250 s, web-test 148 s,
  go-test 130 s, web-typecheck 125 s, web-format-check 116 s, generate-sql 113 s, check-scripts 60 s.
- **Needed, or tossed?** web-test ran every test because it found "no record of a pass": the sandbox
  had been remade that day, and its pass records and caches went with it. That made the first turn
  after the remake a cold run, and each step built from nothing. It is the cost of a new sandbox, not a
  verdict the gate had and dropped. The other runs that day were near the median. No proposal.

### 2026-12-24: make spot

- **Runs:** 23 in the day, median 25 s, 10 failed. The slowest, 154 s (2026-12-23 22:07) in an
  agent's worktree at a load of 6.6 to 13.2, failed: go test of 7 packages 117 s, vitest on 218 test
  files 76 s, the web type check 33 s, go vet of 31 importing packages 21 s, golangci-lint 20 s, the
  reference-scale test 17 s. It was the D773 §4 work, a migration and the device's name through the
  store, core and web, so each step tested what the change touched.
- **Needed, or tossed?** Needed: the slowest run's steps each read what changed. 3 runs, 48 s, ran
  on a tree an earlier run had passed, where the kept pass (2026-12-22's build) did not match. Its key
  also covers the commit compared against and the runs chosen, so a commit's spot after a working
  run compares against a different base. That is the agreed design, and 48 s a day is too little to
  ask for a change. No proposal.

### 2026-12-23: make spot

- **Runs:** 1 in the record (the sandbox was remade that day, so the record is the host's run alone),
  39 s, passed. It was the owner's `make install-script` commit, 3 paths under `deploy/bootstrap/`,
  at a load of 1.9 rising to 9.5, 261 s of CPU: its two steps, `go test` of `cmd/discovery-sign` and
  the owner's-domains test of `internal/core/discovery`, ran side by side and each built its package
  and what it imports, changed by the day's commits pulled just before.
- **Needed, or tossed?** Needed: both packages' sources had changed since Go's cache last held them,
  and each step tests what the commit touched (the script both tests read). No verdict thrown away.
  No proposal.

### 2026-12-23: make check-browser

- **Runs:** 22 in the day to 01:10 UTC, median 0 s (most found nothing to run), 5 failed; 1, 171 s,
  again on a tree that had failed. The slowest, 377 s (2026-12-22 12:15), failed in the end-to-end
  tier: the vitest browser tests took 203 s, and test-e2e-reached 174 s.
- **Needed, or tossed?** The same widening as make check's entry above: test-e2e-reached ran every
  spec because `web/apps/cast-receiver/src/device.ts` is in no chunk the browser map knows. The
  failures that day include the cast spec's stale locators, a real red fixed since ("test(e2e): the
  cast spec finds the castee's controls and the remote's film where D787 draws them"). No new
  proposal; make check's (the browser map learns the receiver's chunks) covers it.
- **Later that day:** the first run after the sandbox was remade, 19:57 UTC, took 396 s and passed,
  at a load of 7.8 falling to 5.8. `web-test-browser` ran every test in 207 s ("no record of a pass")
  and `test-e2e-reached` every spec in 189 s ("no complete browser map"). Like check-turn's cold run
  (below), the remake threw away the pass record and the map, not a step, and the same question to
  the owner covers both: carry them over a remake, and this run would have been a few seconds.

### 2026-12-23: make check-turn

- **Runs:** 26 in the day to 01:05 UTC, median 103 s, 4 failed; 1, 99 s, on a tree an earlier run had
  passed. The slowest, 184 s against its 90 s budget (2026-12-22 11:27), ran at a load of 6 rising to
  37, with agents working beside it. Its parallel steps each took several times their usual length
  (`go-vet` 162 s, `web-format-check` 161 s, `go-test` 160 s). The load made it slow, as on 12-21
  and 12-22.
- **Needed, or tossed?** No verdict was seen thrown away. `check-generated-sql` was kept by its pass,
  and `web-test` ran only what the changes reached. No proposal; spot's keep-by-tree (above) would
  cover the one repeat.
- **Later that day:** the first run after the sandbox was remade, 19:53 UTC, took 258 s and passed.
  Every step ran cold (`web-lint` 250 s, `web-test` 148 s with every test "no record of a pass",
  `go-test` 130 s, `web-typecheck` 125 s), on a tree that differed from the last one gated only by a
  docs commit and the owner's `deploy/bootstrap/` files. The remake threw these verdicts away, not a
  step. **For the owner:** should a remade sandbox carry the last pass's record and the caches over?
  `yoloai reset` is the owner's tool, outside the gates. It would save one full run, about 4 minutes,
  per remake. The owner: *"Sandbox resets: Sure go ahead."* `scripts/gate_carry.py` now keeps the
  area stamps, check's and check-turn's passed trees and the browser map in the home, which a reset
  keeps, and puts back what a checkout lacks around every gate taken into the image. Go's build cache
  and the web's caches are in Docker's volumes, which a reset keeps too. A reset's next run will show
  whether `go-test`'s cold run, 130 s, was its test cache seeing new file times.

### 2026-12-23: make check-pr

- **Runs:** 4 in the day to 00:55 UTC, median 708 s, 2 failed. The slowest, 2560 s against its 750 s
  budget (2026-12-22 22:57, the UI batch's first, 82 commits): code revert-red 1583 s, browser
  revert-red 828 s. Both failed on real gaps, since filled; the run after the fixes passed in 941 s.
- **Needed, or tossed?**
  - **Code revert-red:** 95 files, 57 of them stale. The "changed since" lists name
    `scripts/layout_repeats.allow` and web files the stale files' tests do not load. This is 12-22's
    Proposal E (a green web verdict kept by the whole `web/` tree), still not decided.
  - **Browser revert-red:** 5 files, each its own browser tier of about 160 s, one at a time: 1600 s
    of probe-tree time went to waiting for the tier. Three of the files (`navigation-rail.tsx`,
    `navigation-tabs.tsx`, `navigation-television.tsx`) came from one commit and the same two-line
    change. Code revert-red reverts stylesheets together and splits them only on a red; browser
    revert-red does not group files that way.
  - **Integration:** "Makefile is in no Go package, so it may reach any": a scope widened for want of a
    map from the Makefile's targets to packages. That cost 49 s, so it is not worth a map.
- **Proposal F, for the owner:** browser revert-red reverts the files still owed together in one
  tier run, as code revert-red does stylesheets, and splits them only when that run goes red. A green
  batch, the usual case, then costs one tier, about 160 s, in place of one tier for each file. Here
  that would have saved about 650 s of the step's 828 s.
- **Built** (the owner, 2026-12-24: "Go ahead with the gate changes"): `revert_red_browser_owed`,
  in `perf(revert-red): the browser files revert-red owes are reverted together, and halved when
  that fails`. A group's pass is kept under a part of its own, never as a file's own probe; a group
  of one goes to its own probe, so a red is never the group run's.
- **Again at 21:28 UTC**, after the sandbox was remade: 1862 s against its 1740 s budget, failed in
  code revert-red alone (1572 s); the rest passed. 33 of its 35 files had never been probed: the
  batch landed after the reset, before the background probe reached it. Two causes ate the time:
  - **One environmental failure, paid once per file.** Five web files went PROBE_BROKEN at 39 to
    132 s each, about 370 s in all. Each ran its tests, failed, then ran its own "nothing reverted"
    control, which failed on the same error: Vite refuses JASSUB's `?worker&url` import ("Denied
    ID") in revert-red's worktrees, whose `node_modules` lies outside their root.
  - **`scripts/in_dev_image.py` timed out at 901 s** with it reverted, so the probe could not tell.
  - The browser tier ran in full for want of a complete browser map: a cold start, not a cost to fix.
- **Proposal G, for the owner:** once one probe's "nothing reverted" control fails, revert-red runs
  that control once for the tree and marks the files that share its test files broken without
  probing them. Here that would have saved about 250 s. The fixes for the two failures themselves
  (allow the real `node_modules` path in Vite's `server.fs.allow`; settle `in_dev_image.py`'s probe)
  are gate changes, put to the owner the same night.
- **Built** (the owner, 2026-12-24): narrower than proposed, in `perf(revert-red): a
  nothing-reverted run that failed is not run again for the next red in its tree`. A failed control
  is kept in memory for its tree at head, and the next red failing the same tests there is broken at
  once with the same words; files are not marked broken before their own probe has run.

### 2026-12-23: make spot

- **Runs:** 210 in the day to 00:10 UTC, median 43 s, 75 failed. The slowest, 234 s (2026-12-22
  12:02) in an agent's worktree, at a load of 11 to 5: vitest on 501 test files 229 s, the web lint
  on 34 files 26 s. It ran in full on what a wide change reached (that day's rename sweeps); no step
  narrowed, and none could have.
- **Needed, or tossed?** 39 runs, 1022 s, ran on a tree an earlier run had passed (19% of runs, up
  from 17%); 9, 525 s, ran again on a tree that had failed.
- **Proposal, for the owner:** the same as 12-22's, still not decided: spot keeps its pass keyed by the
  working tree and a run on a passed tree ends at once. Saves about 1000 s a day at today's rate.

### 2026-12-23: make check

- **Runs:** 33 in the day to 00:10 UTC, median 201 s, 22 failed. The slowest, 664 s against its 90 s
  budget (2026-12-22 09:25) in an agent's worktree, at a load of 6 to 8. Its browser steps took
  383 s: test-e2e-reached 178 s, the browser-mode vitest 206 s. Its turn steps took 276 s: the web
  lint 270 s, go test 176 s and go vet 173 s, side by side.
- **Needed, or tossed?** A scope was widened for want of knowledge. test-e2e-reached ran every
  end-to-end test, both passes, because `web/apps/cast-receiver/src/device.ts` "is in no chunk the map
  can narrow to": the browser map knows the web app's chunks, not the cast receiver's. A receiver
  change reaches only the specs that load the receiver's page. The type check and the generated SQL
  were rightly kept; the vitest steps ran only what the change reached.
- **Proposal, for the owner:** the browser map also records the cast receiver's chunks, as it does the web app's (whether
  the receiver's build can give it the same manifest is not yet looked at), so a receiver change runs
  the specs that open it, not every spec. It saves most of the step's 178 s on a turn that touches
  only the receiver; how much depends on how many specs open the receiver, not yet counted.
- **Built** (the owner, 2026-12-24), in `fix(browser-map): the cast receiver's build records its
  chunks, so a player change runs the receiver's specs`. It closed a gap too: a player or SDK change
  never ran the receiver's specs, since no map knew the receiver loads them.
- **Again at 21:20 UTC,** asked once more after the sandbox was remade: 9 runs in the last day, median
  89 s, 8 failed (D814's slice, each on a different step). The slowest, 461 s at a load of 4 to 7,
  passed. test-e2e-reached ran everything (163 s) on "no complete browser map": the main checkout has
  no `.dev/browser-map/` since the sandbox was remade, a cold start and not a map thrown away. The
  browser-mode vitest ran every test (193 s) because a browser test file was deleted
  (`display-calibration-view.browser.test.tsx`): a scope widened for want of knowledge, as a deleted
  test file reaches no other test. **Proposal, for the owner:** a deleted test file narrows like any
  other change, to the tests what it imported reaches, and alone reaches none. Saves most of 193 s on
  a turn that deletes a browser test, which is rare: a small saving.
  **Built** (the owner, 2026-12-24), in `perf(web-tests): a deleted test file narrows the web run
  like any change`.

### 2026-12-21: make spot

- **Runs:** 104 in the day to 05:00 UTC (29 in agents' worktrees), median 30 s, 33 failed, 3429 s in
  all. The slowest, 108 s in an agent's worktree: vitest on 222 test files 67 s, go test on 6
  packages 60 s, the web type check 35 s.
- **Where the day's time went:** vitest 2622 s (named 1177, `related` 1446), go test 518, the web
  lint 504, the web type check 422, the docs gate 310, the gates' Python tests 293.
- **Needed, or tossed?** Not answerable from the record, which is itself the finding. Go's test
  cache, eslint's content cache and `tsc -b` keep their passes; vitest keeps none, so a spot that
  follows a passing spot on the same tree (the commit's own, after the one run while working) runs
  its tests again. How often that happens cannot be told: a spot run records how many paths changed,
  not which tree it ran on, and spot says why it chose its tests in its output only, not through
  `gate_audit.decided`. 14 consecutive runs after a pass had the same count of paths in the same
  worktree, an upper bound on such repeats.
- **Proposals, for the owner:**
  1. Spot records the working tree it ran on (`check_stamp.working_tree_id`, already imported) and
     says its choice of tests through `gate_audit.decided`, so the next audit can count repeats. A
     few lines; saves nothing itself.
  2. If (1) shows repeats are common: keep a passing vitest set keyed by the working tree, as
     `area_stamp` does for make check's steps, so a commit's spot right after a passing one skips
     it. Up to ~2600 s a day at today's rate, likely much less.
- **Built** (the owner, 2026-12-21: "agreed to your proposals"): (1). A spot run's record holds its
  `tree`, its choices go through `gate_audit.decided`, and `make gate-audit` counts the runs on a tree
  an earlier run had passed. (2) waits on what that count shows.

### 2026-12-22: make check-pr

- **Runs:** 6 in the day to 12:42 UTC, median 1171 s, 4 failed.
  - **The slowest:** 1589 s (2026-12-21 17:04, load 11.2 to 8.3). It failed in both revert-red steps.
    - **Code revert-red:** 144 files in 767 s: 92 kept, 33 stale, 19 unprobed.
    - **Browser revert-red:** 514 s.
  - **Today's batch run:** 474 s (12:34). It failed only on play-timing's "128 kb/s", a real red
    from the batch's probe change ("fix(probe): a bit rate is read in whole kbit/s rounded up…").
- **Needed, or tossed?** Verdicts were thrown away.
  - **The cause:** a green or claimed web verdict is kept by the whole `web/` tree.
    `revert_red_known.dirs_read` gives `["web"]` for any `npx`/`npm` run. The go-test run beside it
    adds every Go package compiled.
  - **The effect:** any web commit, anywhere in the client, makes every web green stale.
    - focus-memory.ts was stale for discovery-gate and rtcapi changes, which none of its tests
      load. It took 432 s.
    - Likewise popover-open.ts (271 s) and up-next.tsx (120 s).
  - **Reds are not affected.** A red vitest verdict is already kept by its failed tests' modules
    alone (`web_modules_read`).
  - **Not narrowable:** a red type check (`RED_BUILD`, page-controls.tsx, focus-containers.ts)
    reads the whole client, so its staleness is needed.
- **Proposal E, for the owner:** keep a green vitest run by the modules its tests read
  (`revert_red_web.modules_read` over the tests it ran), as a red already is.
  - **The saving:** the slowest run's three stale greens and claims named above re-probed for 823 s
    of probe-tree time. That is a share of the run's 767 s of revert-red wall time, spread over its
    six trees.
  - **The cost:** a module graph read per green; the risk is a test whose module graph misses a
    file it reads at run time.
  - **Not built (2026-12-25), back to the owner:** studied after the owner's go of 2026-12-24, it
    does not hold as written. A web file's green is every one of its runs passing, and one of them is
    the whole client's type check (`revert_red_web`'s `TYPECHECK`), which reads every web file: a
    green kept by its tests' modules would survive a change elsewhere that makes the revert fail to
    compile, and a kept green passes a file. Two more holes: the tests a green ran were chosen by the
    import graph then, so a test added later that imports the file would not make it stale unless
    every test file is in the key; and `vitest related` follows vitest's own graph, wider than
    `modules_read`'s. A sound narrowing keys the type check by the files that import the reverted file
    at any depth and what they import, which is near the whole client for any shared module. The
    proposal is withdrawn unless the owner wants that measured first.

### 2026-12-22: make spot

- **Runs:** 158 in the day to 04:00 UTC, median 34 s, 38 failed. The slowest, 154 s (2026-12-21
  17:40) in an agent's worktree, at a load of 26 to 30: vitest on 317 test files 99 s, go test on 7
  packages 83 s, the web lint 31 s, go vet 27 s, the reference-scale test 19 s. The load and a wide
  change made it slow; its steps recorded no narrowing because each ran in full on what the change reached.
- **Needed, or tossed?** 27 runs, 928 s, ran on a tree an earlier run had already passed: the count
  12-21's proposal (1) was built to give. Each re-ran its tests on a tree whose verdict was known,
  mostly a commit's spot after the one run while working. Another 2 runs, 124 s, ran again on a
  tree that had failed.
- **Proposal, for the owner:** 12-21's (2), now that (1) shows the repeats are common (17% of runs):
  spot keeps its pass keyed by the working tree, as `area_stamp` keeps make check's steps, and a run
  on a tree that passed says so and ends. Saves up to ~930 s a day at today's rate.
- **Agreed** (the owner, 2026-12-22: "agreed"), keyed by the tree, the commit compared against and
  the runs chosen, not the tree alone.
- **Built:** `spot_check.pass_key`; a pass is kept in the git common directory (the last 200), and a
  run whose key passed says so and ends. Its planning still runs first, the reach's cost included.

### 2026-12-22: make check and make check-browser

- **Runs:** make check 43 in the day to 03:30 UTC, median 217 s, 29 failed, 5 again on a tree an
  earlier run had failed (2085 s). The slowest, 579 s (2026-12-21 09:59), ran in an agent's worktree:
  `test-e2e-reached` ran every end-to-end test (173 s) for want of a browser map. make check-browser
  26, median 188 s, 8 failed; the slowest, 424 s (15:52), failed in `browser-tier` and ran every test
  because `test-walk.tsx` is in no chunk the map can narrow to.
- **Needed, or tossed?** Of the day's 34 recorded `test-e2e-reached` choices, 8 ran everything on
  "no complete browser map": each in an agent's worktree. The map is `.dev/browser-map/` in the
  checkout (`browser_map.BROWSER_MAP`); a worktree has none, though the main checkout's is complete
  and `impact.py` already checks that its commit is an ancestor of HEAD. That is a map thrown away.
  Another 10 ran everything on a test page or focus module "in no chunk" (`test-walk.tsx`,
  `focus-press.ts`, `test-player-menus.tsx`, `test-peer.ts`, …): the knowledge that would narrow them
  is which specs load those test pages, which the map does not record.
- **Proposal, for the owner:** `impact.py` reads the main checkout's map
  (`git rev-parse --git-common-dir`'s checkout) when the worktree has none, under the ancestor check
  it already makes. Saves ~170 s of each agent's make check whose change the map narrows, 8 runs in
  the day.
- **Agreed** (the owner, 2026-12-22: "proposal: Agreed").
- **Built:** a worktree with no complete map reads the main checkout's (`impact._main_checkouts_map`,
  through `git rev-parse --git-common-dir`), whose commit is still checked to be behind HEAD.

### 2026-12-22: make check-turn

- **Runs:** 32 in the day to 03:25 UTC, median 64 s, 6 failed. The slowest, 182 s against a budget
  of 90 s (2026-12-21 17:48), ran at a load of 8 rising to 38: its parallel steps each took several
  times their usual length (`go-vet` 172 s, `web-typecheck` 161 s, `web-format-check` 160 s). As on
  12-21, the load made it slow, not a lost verdict: agents' builds and tests ran beside it.
- **Needed, or tossed?** No verdict was seen thrown away. `check-generated-sql` was kept by its
  pass, and `web-test` ran only what the changes reached. `go-fmt` and `web-format-check` recorded
  no skip, so their trees had changed since their last pass, as that turn's Go and web edits did.
  No proposal.

### 2026-12-21: make check-turn

- **Runs:** 15 in the day to 05:00 UTC, median 45 s, 4 failed, 946 s in all. The slowest, 158 s
  against a budget of 90 s, ran at a load of 10 rising to 34: its parallel steps each took several
  times their usual length (the web format check 146 s, which `prettier --cache` behind
  `area_stamp` usually ends in seconds; `golangci-lint fmt` 41 s). The load, not a lost verdict,
  made it slow.
- **Needed, or tossed?** No verdict was seen thrown away; the record of decisions began after these
  runs, so a skip by `area_stamp` would not show yet. One step keeps no pass at all: `go-fmt` runs
  `golangci-lint fmt --diff ./...` over every Go file each run, 12 runs and 279 s in the day, while
  its neighbours `web-format-check` and `check-scripts` are kept by `area_stamp`.
- **Proposal, for the owner:** put `go-fmt` behind `area_stamp` keyed on the Go tree and
  `.golangci.yml`, as `web-format-check` is on `web`. Saves ~20 s of a turn's run whenever no Go file
  changed, much of the day's 279 s.
- **Built** (the owner, 2026-12-21): `go-fmt` runs under `area_stamp` on `GO_FMT_READ` (every
  `*.go`, `go.mod`, `.golangci.yml`).

### 2026-12-21: make check-browser

- **Runs:** 10 in the day to 05:00 UTC, median 90 s, 1 failed. The slowest, 350 s at a load of 5.5:
  the browser-mode tests 189 s, then the end-to-end specs the change reached 161 s, one after the
  other by design (mk/turn.mk: beside a cold build their Firefox failed to connect). Three runs took
  0 s and two under 15 s: both steps' kept passes held.
- **Needed, or tossed?** Not answerable: each step says why it ran all, some or none of its tests,
  but only in `check-browser-verbose.log`, which the next run overwrites; the slowest run's is gone.
  The 350 s run and the one after (347 s) ran 1.5 hours apart with both steps at their usual whole
  lengths, which fits a change reaching most tests, or no pass to measure from; which, the record
  cannot say.
- **Built** (the instrumenting the owner asked for, 2026-12-21, as at the other steps that choose how
  much to run): `web_tests.py` and `e2e_reached.py` say their choice through `gate_audit.decided`,
  and a whole run now says why (`every test: no record of a pass`). No gate's behaviour changed.

### 2026-12-21: make check

- **Runs:** 39 in the day to 06:00 UTC (12 in agents' worktrees), median 108 s, 31 failed, 6584 s in
  all. The slowest, 587 s against a budget of 90 s in an agent's worktree, started at a load of 13.7:
  the web lint 243 s, the browser-mode tests 159 s, the end-to-end specs reached 178 s, `go vet` 142 s,
  each several times its usual length. The load, not a lost verdict, made it slow; the record of
  decisions began after it, so no skip of its shows.
- **Needed, or tossed?** No verdict was seen thrown away. What the day shows is the failures: 31 of 39
  runs, each stopped at its first failing step (`--fail-fast`, the owner, 2026-10-06: a lint error is
  reported in seconds, not after the test suites). From 21:19 to 22:18 the main checkout ran it 15
  times, each failing on one quick static step (`check-claims` twice, `web-unused-check` four times,
  `check-docs`, `check-source` four times, `go-lint`, `go-test`, `web-test`, `web-format-check`),
  782 s in all before the run that passed. Each fix uncovered the next fault only on the next run.
  Whether a step failed twice on one fault cannot be told: make check records no tree, and no step's
  failure text is kept in the record. An agent's worktree failed `web-test-browser-run` four runs in
  a row (05:38–06:20, 131–388 s each), a fix loop on the browser tests.
- **Proposals, for the owner:**
  1. make check and check-turn record the working tree they ran on, as spot now does, so `make
     gate-audit` counts their repeats and a fix loop's runs can be told apart from re-runs of one
     fault. A few lines; saves nothing itself.
  2. Keep `--fail-fast`, but let the quick static steps (`check-source`, `check-claims`,
     `check-docs`, `check-media-names`, `web-unused-check`, seconds each) all finish before it
     stops the run, so one run names every static fault at once. In the 21:19 burst, eight of the
     fifteen runs failed on these alone; perhaps four of those runs, a few minutes, would have been
     saved. It amends the owner's 2026-10-06 choice, hence asked, not built.
- **Agreed** (the owner, 2026-12-21): (1) and (2).
- **Built:** (1). Every run of make check, check-turn, check-pr and check-browser records its `tree`
  (`gate_runs.tree`, which spot now uses too), and `make gate-audit` counts, beside the runs on a tree
  an earlier run had passed, those again on a tree an earlier run had failed: one fault run again,
  where a fix loop's runs each have a new tree.
- **Built:** (2). `step_clock.sh` notes each step as it starts (`<clock>.started`), and at the first
  failure `quiet_gate.py --fail-fast` lets the static steps already running end, up to 90 s, before it
  stops the rest; their failures are in the run's summary.

### 2026-12-21: make check-pr

- **Runs:** 10 in the day to 05:15 UTC, all in the main checkout, median 2016 s, 8 failed. The
  slowest, 4487 s (2026-12-20 07:11), is the run
  [check-pr-verdict-audit-2026-12-20.md](check-pr-verdict-audit-2026-12-20.md) audited; its
  proposals and revert-red's perf commits of 2026-12-20 14:46–17:31 came after it. The runs since
  then: 1885 s, 1963 s, 490 s, 288 s. Revert-red went from 4161 s to 1555–1626 s on a fresh batch,
  and 265 s on the re-run after a fix.
- **Needed, or tossed?** No verdict was seen thrown away. The 22:47 run's lookup found 70 files
  unprobed: 41 because their own change had no verdict yet (the run followed the D766 batch's commits
  before the background probe reached them) and 29 never probed. The re-run at 23:31 kept 64 of 71,
  probing only the 7 its fix changed. The 05:11 run failed in `test-integration` at 35 s, on stale
  planner statistics after D769's step 0122 (`TestReferenceScale`), so revert-red did not run.
- **What it found besides:** that failure surfaced only at check-pr, after both of D769's commits.
  `TestReferenceScale` carries the `integration` tag, so neither spot nor make check runs it, though
  only a migration or the statistics file can make it fail. The run also named flake F4 falsely
  (flakes.md), as make check did F3.
- **Proposal, for the owner:** spot runs `TestReferenceScale` (about 30 s) when a change touches
  `internal/store/migrations/` or `internal/store/statistics/`, so a migration's commit finds stale
  statistics. That saves a failed check-pr and its re-run for each migration whose statistics are
  forgotten: 288 s and a re-run this time.
- **Agreed** (the owner, 2026-12-21), with `known_flakes.py` matching only a run's failure lines
  (flakes.md, F3's **Named falsely**).
- **Built:** both. Spot runs `TestReferenceScale` (14 s warm) when a path under
  `internal/store/migrations/` or `internal/store/statistics/` changed; `known_flakes.py` leaves out
  vitest's printed blocks and each runner's line for a pass.

### 2026-12-27: make check-turn

- **Runs:** 21 in the day to 07:03 UTC, all in the main checkout, median 128 s, 8 failed. The
  slowest, 289 s (2026-12-26 15:11, exit 2), failed in `web-test` with a real failure; load 28.8 to
  51.2, with 2633 CPU-seconds spent by other work in the sandbox (three agents' worktrees) against the
  gate's own. Its steps were scoped as they should be: four skipped as unchanged since their last
  pass, `web-test` narrowed to the tests the changes reach. Its length was the machine's contention,
  not a step that need not have run.
- **Needed, or tossed?** Two runs (13:55 and 15:32, 117 s and 129 s) checked a tree an earlier run
  had passed minutes before. Every web step and five others trusted their verdicts, but `go-test`
  ran again in full, 115 s and 119 s of each: it keeps no "nothing it reads changed" verdict, and Go's
  own test cache did not answer for it. `check-claims`, `check-docs`, `check-media-names`, `go-vet`
  and `go-lint` ran again too, about 45 s together.
- **Proposal, for the owner:** `go-test`, and the five steps above, keep a verdict keyed by what they
  read, as the web steps do, and a run on a tree they passed does not run them again. That saves
  about 160 s of each such run: 246 s in this day. Not built; the gate is the owner's.

### 2026-12-27: make spot

- **Runs:** 138 in the day to 07:50 UTC, median 51 s, 56 failed. The slowest, 213 s (2026-12-26
  17:11, failed) in an agent's worktree at a load of 39 to 26: vitest on 445 test files 162 s, the web
  type check 94 s, go test on 5 packages 81 s. Its 28 changed paths reached that far, and it failed
  in four steps; it was the agent's working run, and every step it ran was needed.
- **Needed, or tossed?** 12-22's kept pass works: 20 of the 22 runs on a tree that had passed ended in
  under 8 s. Two did not, 153 s between them. At 18:00:46 the main checkout ran vitest on 446 files
  for 132 s on a working tree that had passed those same 446 files at 17:58; 17:14:49 did the same
  for 16 s. Between each pair a commit took part of the change, so the run compared against a new
  HEAD and chose a slightly different set (20 paths, not 21). The pass is keyed by the tree, the
  base and the whole set of runs, so one run different threw away the verdicts of all the others.
  A run's verdict depends on the tree and its command alone; the base only chooses which runs.
- **Proposal, for the owner:** keep each run's pass by the tree and that run's command, not the
  whole set by the base too: a run that passed on this tree is not run again, and only the runs not
  yet passed on it run. That would have saved the 153 s here, and it covers the commit made just
  after a passing spot.
- **Agreed** (the owner, 2026-12-27: "yes"). **Built:** "perf(spot): keep each run's pass by the
  tree and its own command"; a failed run runs again, and the runs that passed beside it are kept.

### 2026-12-28: make check-browser

- **Runs:** 10 in the day, median 258 s, 1 failed. The slowest, 403 s (2026-12-27 14:23, main
  checkout, passed) at a load of 32.1 to 10.2: `web-test-browser` 225 s, which ran only the tests the
  changes since its last pass reach, and `test-e2e-reached` 178 s, which ran every end-to-end test,
  both passes.
- **Needed, or tossed?** `test-e2e-reached` threw its map away for `web/apps/web/src/test-app.tsx`,
  "in no chunk the map can narrow to". It is not new (its last change is "feat(web): the web draws
  what a device's rights allow, admin and browsing among them"): it is the unit tests' helper, which
  no build takes in and no end-to-end spec imports, so changing it cannot change what a spec sees.
  The map lumps it with a new file, which it is not. 12-27's `together-pages.ts` was the other side of
  the same gap: a spec helper, which does reach the specs that import it.
- **Proposal, for the owner:** a changed file in no chunk that is neither a build's input nor imported
  by any end-to-end spec or its helpers (a `*.test.*` file's helper, read through the unit tests'
  import graph) reaches no spec, and a spec helper reaches only the specs importing it. Together with
  12-27's proposal for a new source, the step would widen only where a file's reach is truly unknown.
  That saves the step's ~175 s on a turn that changes a unit-test helper alone. **The owner agreed to
  its first half (2026-12-28): built**, a file only unit tests and their helpers load running no
  end-to-end test (`impact.py`); a spec helper's narrowing is not built.

### 2026-12-27: make check-browser

- **Runs:** 11 in the day to 07:05 UTC, all in the main checkout, median 201 s, 3 failed. The
  slowest, 378 s (2026-12-26 13:31, passed), at a load of 33.4 falling to 8.2: `web-test-browser`
  214 s, which ran only the tests the changes since its last pass reach, and `test-e2e-reached`
  164 s, which ran every end-to-end test, both passes.
- **Needed, or tossed?** A scope was widened for want of knowledge, twice. `test-e2e-reached` ran
  everything at 13:31 and again at 13:57 (368 s) because a new file, `person-status.ts` and then
  `person-letter.ts`, "is in no chunk the map can narrow to". 12-25's entry called that needed: the
  map cannot place a file it has not built. But a new source runs only through what imports it, and
  its importers are in the change and in chunks the map knows, so the specs that reach them are the
  ones that can reach it. A deleted source already narrows the same way, through its importers at
  the base. The other runs were scoped as they should be: three narrowed, two found nothing changed
  since a pass, and 11:30's spec helper (`together-pages.ts`) is one the map does not place.
- **Proposal, for the owner:** a new source file in no chunk narrows to the specs reaching the
  modules that import it at HEAD, as a deleted one does through its importers at the base; it
  widens to everything only when an importer is itself unplaced. That saves most of the step's
  ~160 s on a turn that adds a module, twice in this day. Not built; the gate is the owner's.

### 2026-12-27: make check-pr

- **Runs:** 10 in the day, median 596 s, 6 failed. The slowest, 2059 s against a budget of 4710 s
  (2026-12-26 16:29, main checkout, failed) at a load of 18.1 to 8.8: code revert-red 1694 s (123
  files: 54 stale, 45 never or not yet probed, 24 kept), the browser tier 288 s (failed),
  web-lint-full 84 s, the home acceptance tests 80 s, integration 67 s.
- **Needed, or tossed?** Mostly needed: a batch of the D867 work, most of whose files had no verdict
  for their own change, and a `Makefile` change that rightly widened integration and the browser map.
  Two verdicts were tossed. `talking-face-shown.css` (391 s) and `together-voice.css` (302 s) each
  had a red verdict made stale by changes to the Go server (`internal/core/api/…`, `internal/core/live/…`)
  and 42 more files. A stylesheet's verdict is kept by every top-level entry of the tree
  (`stylesheet_runs_read`), since the browser tier runs the server too. But both reds were found by
  vitest in browser mode, which reads only the web client, and a red stands while the failed tests'
  modules and the sheet are unchanged: a web red found by vitest is already kept that way
  (`web_modules_read`).
- **Proposal, for the owner:** keep a stylesheet's red found by vitest in browser mode by its
  failed tests' modules, as a web red found by vitest is, and by the whole tree only when the
  end-to-end tier found it. That would have saved the two probes' 693 s here.
- **Agreed** (the owner, 2026-12-27: "gate change: ok"). **Built:** "perf(revert-red): a stylesheet's
  red found in browser mode is kept by what its failed tests read".

### 2026-12-27: make check

- **Runs:** 10 in the day, median 316 s, 4 failed. The slowest, 606 s against a budget of 90 s
  (2026-12-26 17:24, main checkout, passed), at a load of 10.5 to 7.1: the browser steps 364 s
  (`web-test-browser` 235 s, `test-e2e-reached` 129 s), the turn's 237 s (`web-test` 224 s, `go-test`
  211 s, `web-format-check` 191 s, `go-vet` 179 s, `go-lint` 165 s).
- **Needed, or tossed?** Needed. The run followed "perf(spot): keep each run's pass by the tree and
  its own command", which changed the `Makefile`: a gate's change reaches every step, and the browser
  map rightly could not place it (decisions at 17:20). Within that, `web-test` and the related browser
  tests still ran only what the changes reached, and `test-e2e-reached` one reached test and two
  changed specs. The rest is the load and the steps' parallel run. No proposal.

### 2026-12-28: make spot

- **Runs:** 111 in the day, median 49 s, 43 failed. The slowest, 130 s (2026-12-27 21:27, main
  checkout, failed) at a load of 2.3 to 13.0: vitest 94 s over 452 test files, go test 64 s over four
  packages, the web type check 51 s.
- **Needed, or tossed?** Needed: vitest's 452 files are "the tests the changes reach", a change to a
  module most of the client imports (the take-over strings and hooks of that evening), and the Go
  packages were the ones changed. Fifteen runs on a tree an earlier run had passed took 84 s in all,
  the kept pass doing its job. Eight runs on a tree an earlier run had failed took 302 s; the record
  does not say why each ran again, which the proposal below would make it say.
- **Proposal, for the owner:** a spot run on a tree whose last spot failed, with nothing changed,
  prints that failure and exits at once, unless asked to run again (for a flake, recorded first in
  flakes.md). That would have saved most of the 302 s.
- **Agreed** (the owner, 2026-12-28: "agreed on the gate change"). **Built:** "perf(spot): a tree
  whose spot failed, unchanged, prints that failure and fails at once"; `make spot AGAIN=1` runs it
  again.

### 2026-12-29: make spot

- **Runs:** 110 in the day, median 46 s, 40 failed. The slowest, 151 s (2026-12-28 09:49, main
  checkout, failed) at a load of 14.7 to 26.0: vitest 123 s over 527 test files, the web type check
  67 s, go test 22 s over four packages.
- **Needed, or tossed?** Needed: the 527 files are the tests a change to a module most of the client
  imports reaches. The load, over twice the day's usual, slowed it; the record does not say what else
  ran then. Thirteen runs on a tree an earlier run
  had passed took 81 s in all, the kept pass doing its job. Eight runs on a tree an earlier run had
  failed took 115 s, down from 302 s; most came before "perf(spot): a tree whose spot failed,
  unchanged, prints that failure and fails at once" landed, and the record does not tell those apart
  from `AGAIN=1` runs.
- **Proposal:** none. Tomorrow's entry shows whether the failed-tree runs fall to the few `AGAIN=1`
  asks for.

### 2026-12-28: make check-turn

- **Runs:** 13 in the day, median 127 s, 2 failed. The slowest, 179 s against a budget of 90 s
  (2026-12-27 14:20, main checkout, passed), at a load of 17.4 to 32.1: `web-test` 174 s, `go-test`
  167 s, `web-format-check` 149 s, `go-vet` 131 s, run side by side.
- **Needed, or tossed?** Needed: the generated code, the type check and the views check were kept
  as passed, and `web-test` ran only what the changes reached. The rest is the load, which was the
  overnight walks' and the other runs', and the steps' parallel run. No proposal.

### 2026-12-29: make check-turn

- **Runs:** 18 in the day, median 129 s, 4 failed. The slowest, 220 s against a budget of 90 s
  (2026-12-28 15:08, main checkout, passed), at a load of 20.7 to 41.7: `go-test` 215 s, `web-test`
  210 s, `go-vet` 209 s, `web-format-check` 201 s, `go-lint` 168 s, run side by side.
- **Needed, or tossed?** Needed: the generated SQL and the type check were kept as passed, and
  `web-test` ran only what the changes reached. The rest is the load, at its peak over three times
  the machine's usual, under which the side-by-side steps each stretched to the run's length. That
  `web-format-check` took 201 s says the same: a formatter's check is seconds when the machine is
  free. No proposal; the load, not a step, is what to watch.

### 2026-12-28: make check

- **Runs:** 14 in the day, median 202 s, 10 failed. The slowest, 600 s against a budget of 90 s
  (2026-12-28 10:35, main checkout, passed), at a load of 3.6 to 5.7: `check-browser-steps` 390 s
  (`web-test-browser` 219 s, `test-e2e-reached` 170 s) and `check-turn-steps` 205 s (`web-test`
  200 s, `go-test` 196 s, `go-vet` 184 s, `web-format-check` 167 s, `go-lint` 165 s, side by side).
- **Needed, or tossed?** Needed. The generated SQL was kept as passed, and `web-test` and the
  related browser tests ran only what the changes reached. `test-e2e-reached` ran every end-to-end
  test because `web/packages/sdk/src/together-tuning.ts` was new and in no chunk of the build map;
  it is imported by `together.ts`, which ships, so no narrowing was due. The failures were the
  day's work failing its own tests, not the gate. The browser half's time is the cost D681 moved
  past the turn's end. No proposal.

### 2026-12-28: make check-pr

- **Runs:** 13 in the day, median 379 s, 6 failed. The slowest, 1143 s against a budget of 630 s
  (2026-12-27 13:36, main checkout, failed), at a load of 13.6 to 10.1: `check-revert-red-code`
  608 s, `check-revert-red-browser` 188 s, `test-browser` 180 s, `web-lint-full` 89 s.
- **Needed, or tossed?** Partly tossed. Revert-red probed 60 files: 45 verdicts were stale, and
  `browse.go` and `library_browsing.go` (356 s and 354 s, both GREEN again) went stale only because
  `internal/core/api/doc.go` and `internal/core/together/doc.go` changed, files of comments whose
  change no test can see. The browser tier ran whole because `api/openapi.json` changed and the
  browser map cannot place it, though what the browser loads of it is the generated
  `web/packages/sdk/src/gen/api.ts`, which the map can. `web-lint-full` linting 1122 files for a
  changed export type in the generated client was needed. The failures were the work's own
  (RED_TEST and RED_BUILD probes, an unused class), not the gate's.
- **Proposals, the owner's:** (1) a revert-red verdict stays fresh across a change to a file whose
  Go syntax tree, comments aside, is unchanged; (2) the browser map places `api/openapi.json` by
  the generated client it is made into. **Both agreed by the owner (2026-12-28) and built:** a tree
  changed only in Go comments keeps its verdicts (`revert_red_known.same_code`), save where the runs
  compiled `internal/archtest`, which reads the source as text; the spec is skipped by the browser map
  (`impact.PLACED_BY_ITS_CLIENT`).

### 2026-12-29: make check

- **Runs:** 17 in the day, median 226 s, 10 failed. The slowest, 909 s against a budget of 90 s
  (2026-12-28 12:22, an agent's worktree, failed), at a load of 16.5 to 5.7: `browser-tier` 454 s,
  failed; `check-turn-steps` 262 s (`web-lint` 261 s, `go-test` 164 s, `web-test` 160 s,
  `web-format-check` 155 s, `go-vet` 141 s, side by side).
- **Needed, or tossed?** Needed. The generated SQL and API, `go-fmt` and the type check were kept
  as passed, and `web-test` and the related browser tests ran only what the changes reached.
  `test-e2e-reached` ran every end-to-end test because `web/apps/web/src/local-device-details.tsx`
  was new and in no chunk of the build map; it ships in the client, so no narrowing was due. The
  steps run side by side stretched under the load. The failure was the work's own. No proposal.

### 2026-12-29: make check-browser

- **Runs:** 14 in the day, median 306 s, 4 failed. The slowest, 435 s (2026-12-28 17:05, main
  checkout, failed), at a load of 18.1 to 10.9: `test-e2e-reached` 435 s.
- **Needed, or tossed?** Tossed. `test-e2e-reached` ran every end-to-end test because "the browser
  map's commit is not behind HEAD": the map's commit, the style(together) episode-test commit,
  still exists, but `yoloai apply` had copied it onto main under a new hash. That is the same loss
  check-pr's checked mark had, which `branch_base.applied_as` mends by patch id.
- **Proposal, under the owner's go-ahead for gate changes (2026-12-28):** `impact.browser_scope`
  finds the map's commit by its `yoloai apply` copy (`branch_base.applied_as`), and narrows from
  there. It saves a whole end-to-end run, about 7 minutes under load, on each check-browser after
  an apply. **Built:** "build(gates): the browser map narrows from its commit's yoloai apply copy".

### 2026-12-29: make check-pr

- **Runs:** 7 in the day, median 424 s, 5 failed; 1 ran again on a tree an earlier run had failed
  (553 s). The slowest, 559 s against a budget of 1020 s (2026-12-29 07:04, main checkout, failed),
  at a load of 3.8 to 3.6: `check-revert-red-code` 264 s, `test-browser` 172 s,
  `test-acceptance-home` 76 s, `test-integration` 33 s.
- **Needed, or tossed?** Needed. Revert-red kept 10 of 13 verdicts and probed three: `devices.go`
  and `reset_admin.go`, stale because `internal/core/auth/doc.go` changed with them in the D879
  commit, and their dependents' runs compile `internal/archtest`, which reads the source as text, so
  a comment-only change there is not one `revert_red_known.same_code` may keep; and `app.tsx`, whose
  imports had changed. The browser step ran every test because `internal/core/assembly/assembly.go`
  changed and the map cannot place a server file: every browser test runs that core. Integration
  ran 2 of 14 packages and web-lint 17 files. The failures were the work's own (the file limit,
  revert-red's two files) and F15. No proposal.

### 2026-12-30: make spot

- **Runs:** 138 in the day, median 32 s, 48 failed; 15 ran on a tree an earlier run had passed
  (109 s), 3 again on one that had failed (39 s). The slowest, 646 s (2026-12-29 21:52, the slice 6
  agent's worktree, failed), at a load of 9.6 to 9.4: `go test` over 7 packages 641 s, vitest 259
  files 89 s.
- **Needed, or tossed?** Needed: the 7 packages were the ones the slice 6 commit changed or
  imported. The 641 s is F37's timeout (flakes.md), a test waiting out its deadline under three
  agents' load, not a scope widened. The 15 re-runs on a passed tree are commits of a tree spot had
  just passed in the same worktree; the pre-commit run does not trust the earlier pass. That is a
  verdict tossed (about 109 s a day), and trusting it would need the pass recorded against the
  index's tree. Proposal for the owner: the pre-commit spot keeps a pass for the same staged tree.

### 2026-12-30: make check-turn

- **Runs:** 20 in the day, median 124 s, 8 failed. The slowest, 201 s against a budget of 90 s
  (2026-12-29 22:40, main checkout, passed), at a load of 24.7 to 40.7 with three agents' runs
  beside it: its parallel steps all ran 90 to 195 s, `go-fmt` 62 s and `generate-sql` 159 s among them,
  which on an idle machine take a few seconds; the wall time is the load's.
- **Needed, or tossed?** Needed. The turn had cherry-picked the slice 6 follow-up's Go and wire
  changes, so `go-test`, `go-vet`, `go-lint` and the generated checks had what they read changed.
  `web-typecheck` trusted its pass, and `web-test` ran only the tests the changes reach. No proposal:
  the cost is agents' runs sharing the machine, which the lead's limit of three agents already bounds.

### 2026-12-30: make check

- **Runs:** 25 in the day, median 317 s, 7 failed. The slowest, 575 s against a budget of 90 s
  (2026-12-29 19:37, main checkout, passed), at a load of 7.1 to 10.0. The longest steps were
  `web-test-browser` (245 s) and `test-e2e-reached` (173 s), every end-to-end spec in both passes,
  because a stylesheet changed (slice 9's `library-folders.css`); `go-test` took 151 s.
- **Needed, or tossed?** The end-to-end scope was widened for want of knowledge: "a changed
  stylesheet's rules may style any page" holds for app-wide sheets, but a sheet one component
  imports may style only the pages whose chunks hold that component, which the browser map may
  already know; not yet checked. The generated checks, `go-fmt` and `web-typecheck` trusted their passes; `web-test` ran
  what the changes reach. Proposal for the owner: narrow a changed stylesheet to the chunks that
  import it when it is imported by one module, keeping "any page" for the app-wide sheets.

### 2026-12-30: make check-browser

- **Runs:** 12 in the day, median 202 s, 2 failed. The slowest, 392 s (2026-12-30 00:06, main
  checkout, passed), at a load of 21.1 to 9.4: `web-test-browser` 227 s (the related tests only),
  `test-e2e-reached` 165 s, every spec in both passes.
- **Needed, or tossed?** The end-to-end run was widened: `file-picker-finding.ts` was "in no chunk
  the map can narrow to". It is not new to the tree (slice 5 added it earlier in the night), so the
  likely cause is a map written before it existed and not rewritten since; not yet confirmed from the
  run's log. Proposal for the
  owner: a run that widens for a file the map does not hold rewrites the map at its end, so the next
  run narrows.

### 2026-12-30: make check-pr

- **Runs:** 14 in the day, median 264 s, 7 failed. The slowest, 1164 s against a budget of 630 s
  (2026-12-30 02:41, main checkout, failed on revert-red), at a load of 6.9 to 9.5: revert-red's code
  half 694 s, its browser half 163 s, the browser tier 157 s, web-lint-full 81 s.
- **Needed, or tossed?** The batch was large (130 files, slices 3 to 9 cherry-picked from agents'
  worktrees), and most of revert-red's time was needed: 53 files had no verdict yet and 13 were never
  probed, because the background probe did not keep up with commits landing by cherry-pick minutes
  apart. Two verdicts were thrown away for want of knowing what a probe reads: `file-picker.css`'s
  GREEN went stale for Go changes alone (`cmd/orpheum/start.go`, `internal/core/backup/…`) and its
  re-probe spent 283 s, 261 s of it the related browser tests; `dev_seed.go`'s went stale for backup
  and instancedir changes its package's tests do reach, so that one was needed. The browser tier ran in
  full because `cmd/orpheum/bugreport.go` changed since the browser map's commit and the map cannot
  place it, the same widening as the day's check-browser entry. Proposals for the owner: a web
  file's revert-red verdict goes stale only for changes under `web/` (saves the re-probe of a
  stylesheet or a web module after a Go-only commit, about 280 s here); and the browser map
  places a Go file outside the server's web-serving packages as reaching no spec, so a node or
  command change does not widen the tier (about 100 s a run).

### 2026-12-31: make spot

- **Runs:** 145 in the day, median 48 s, 47 failed; 22 ran on a tree an earlier run had passed
  (188 s), 6 again on one that had failed (37 s). The slowest, 159 s (2026-12-30 15:54, a client
  audit agent's worktree, failed in vitest, the web type check and the web lint), at a load of 11.8 to
  16.8 with three agents running: `go test` over 6 packages 122 s and vitest over 490 files 117 s, in
  parallel.
- **Needed, or tossed?** Needed: vitest's reason was "the tests the changes reach", and 490 of the
  web's files is what a change to a module most of the app imports reaches; the 6 Go packages were
  the commit's own. The time is load, not scope (the same 6 packages took 6.6 s three minutes later
  in another worktree). Tossed: the 22 runs on a passed tree, about 188 s, the verdict the 12-30 entry
  found; its proposal (the pre-commit spot keeps a pass for the same staged tree) is still the owner's
  to decide and is not built.

### 2026-12-31: make check

- **Runs:** 34 in the day, median 202 s, 20 failed; 2 ran again on a tree an earlier run had failed
  (230 s). The slowest, 696 s against a budget of 90 s (2026-12-30 21:08, a client audit agent's
  worktree, passed), at a load of 75.3 to 7.2: the browser steps 426 s (`web-test-browser` 233 s,
  `test-e2e-reached` 193 s, every spec in both passes), `web-lint` 265 s, `web-test` 165 s, `go-test`
  151 s, `web-format-check` 140 s.
- **Needed, or tossed?** The end-to-end run was widened because `web/apps/web/src/browser-flags.ts`
  was "in no chunk the map can narrow to". The file is new in that run's batch (wave 2's storage
  through Services), and no map run had seen it: the widening the 12-30 check-browser entry found,
  again. Its proposal (a run that widens for a file the map does not hold rewrites the map at its
  end) would have saved about 190 s here, the second time in two days, and is still the owner's to
  decide. `check-generated-sql` and `web-typecheck` trusted their passes; `web-test` and the related
  browser tests ran only what the changes reach. The other long steps are load: a load of 75 with
  three agents' runs beside it. Twenty failures of 34 are the agents' work in progress, which is what
  the gate is for.

### 2026-12-31: make check-pr

- **Runs:** 14 in the day, median 534 s, 6 failed. The slowest, 956 s against a budget of 1080 s
  (2026-12-30 21:35, the main checkout, failed), at a load of 5.5 to 0.6: `check-revert-red-code`
  653 s, the browser tier 157 s, acceptance at home 77 s, integration 52 s, the full web lint 51 s.
- **Needed, or tossed?** Revert-red's 653 s are two probes of 630 s each, of
  `internal/core/assembly/nodes.go` and `internal/node/agent/working.go`, run side by side. In each,
  the tests that name the change, and the package, took under 10 s; then "go test, its dependents"
  ran 602 s and failed. 602 s is `go test`'s own default `-timeout` of 10 minutes: with the change
  reverted, a dependent's test hung until Go killed it. The verdict, red, is right; it is bought with
  about 590 s of waiting on a hang. The unreverted run of the same tests took 5 to 12 s.
  **Proposal for the owner** (a gate change): a probe's `go test` runs carry a `-timeout` drawn from
  that run's unreverted time (say ten times it, 60 s at least), since a hang under a revert is red
  either way. Here that is about 560 s of the run's 956 s. The browser tier widened again because
  `internal/core/api/rtc.go` "changed since the browser map's commit, and the map cannot place it":
  the map-rewrite proposal of the 12-30 and 12-31 `make check` entries, a third time. The integration
  tier ran 9 of 14 packages and the web lint the 685 files an export's changed type reaches, which is
  what they are for. The six failures are runs on trees with work in progress, which is what the
  gate is for.

### 2026-12-31: make check-turn

- **Runs:** 8 in the day, median 126 s, 2 failed. The slowest, 153 s against a budget of 90 s
  (2026-12-30 11:41, the main checkout, passed), at a load of 9.3 to 13.8: `go-test` 141 s, `go-vet`
  81 s, `go-lint` 57 s, `check-scripts` 55 s, `go-speculative` 49 s, side by side.
- **Needed, or tossed?** Every web step trusted its last pass (nothing it reads had changed), and
  `check-generated-sql` too. The Go steps ran because the turn changed Go; the time over budget is
  the load beside it (three agents' runs), not scope. Nothing tossed; no gate change to propose.

### 2026-12-31: make check-browser

- **Runs:** 6 in the day, median 4 s, none failed. The slowest, 341 s (2026-12-30 15:47, the main
  checkout, passed), at a load of 10.1 to 4.2: `web-test-browser` 183 s (only the tests the changes
  reach), `test-e2e-reached` 158 s.
- **Needed, or tossed?** The end-to-end run took every spec in both passes because
  `web/packages/sdk/src/reconnect-waits.ts` was "in no chunk the map can narrow to": a file new in
  that batch, which no map run had seen. The same widening as this day's `make check` and
  `make check-pr` entries, a fourth time in two days; the proposal (a widening run rewrites the map at
  its end) would have saved most of the 158 s. Still the owner's to decide. The related browser tests
  ran narrowed, as they should.

### 2027-01-01: make spot

- **Runs:** 141 in the day, median 44 s, 52 failed; 19 ran on a tree an earlier run had passed
  (138 s), 14 again on one that had failed (407 s). The slowest, 193 s (2026-12-31 09:24, a D905
  agent's worktree, passed), at a load of 7.5 to 25.4: vitest over 500 files 170 s, `go test` over
  5 packages 86 s in parallel, the web lint 39 s, golangci-lint 32 s.
- **Needed, or tossed?** Needed as far as the record shows: the agent's change was to the cast code
  most of the web app imports, and 500 files is what such a change reaches (as on 12-31, 490); the
  Go packages were the commit's own. Its steps recorded no decision, so why vitest reached 500 is
  the 12-31 entry's reading, not this run's record. Tossed: the 19 runs on a passed tree, about
  138 s, the 12-30 entry's proposal (the pre-commit spot keeps a pass for the same staged tree),
  still the owner's to decide. The 14 reruns on a failed tree (407 s) are agents re-running after
  fixes elsewhere in the tree, not a verdict the gate could keep. No new proposal.

### 2027-01-01: make check-turn

- **Runs:** 16 in the day, median 142 s, 3 failed. The slowest, 261 s against a budget of 90 s
  (2026-12-31 18:20, the main checkout, passed), at a load of 12.4 to 6.5: `web-lint` 250 s,
  `web-test` 137 s (only the tests the changes reach), `go-test` 130 s and `web-format-check` 105 s,
  side by side.
- **Needed, or tossed?** The turn changed web and Go code (D905/D906 follow-ups), so the web and Go
  steps had to run; six steps trusted their last pass. `web-lint` and `web-format-check` are stamped
  on the whole `web` area and hand the rest to eslint's and prettier's own caches, so how many files
  they actually re-read is in neither the record nor the report: whether 250 s was a cold cache or
  the load is not answerable from here.
- **Proposal, for the owner:** `web-lint` and `web-format-check` record, through `gate_audit.decided`,
  how many files their cache let them skip. A report change, saving nothing until it shows a cache
  thrown away.

### 2027-01-01: make check-browser

- **Runs:** 13 in the day, median 190 s, 2 failed. The slowest, 358 s (2026-12-31 16:45, the main
  checkout, passed), at a load of 25.8 to 8.8: `web-test-browser` 184 s (only the tests the changes
  reach), `test-e2e-reached` 174 s, 32 of 41 end-to-end tests in both passes.
- **Needed, or tossed?** Needed: the batch since the last pass changed the player's menus
  (`player-menus.tsx`, `target-tracks.ts`) and the cast receiver's panels and device code (D905/D906),
  which the player's pages and the receiver load, so 32 of the 41 tests loaded or drew what changed.
  The map narrowed the run; it did not fall back to every spec, unlike the four widenings of 12-30 and
  12-31. Nothing tossed; no new proposal.

### 2027-01-01: make check-pr

- **Runs:** 9 in the day, median 427 s, 1 failed. The slowest, 1400 s against a budget of 660 s
  (2026-12-31 17:28, the main checkout, exit 2), at a load of 11.9 to 9.5: revert-red 734 s over 48
  files (24 whose own change had no verdict, 15 stale, 8 never probed, 1 kept), the browser tier
  run whole, and a second revert-red of 2 files, 359 s, after the fix.
- **Needed, or tossed?** Mostly needed: the batch was D905/D906's cast and together code, and 32 of
  48 probed files were new or never probed. Tossed: the stale web verdicts. The report now names
  which tests read what made a verdict stale (commit "feat(gate-audit): the report names which test
  reads what made a web verdict stale"), and for `picture-panel.ts` (104 s, RED_BUILD again) none of
  its 231 tests read 30 of the 40 files it was stale for (the cast receiver's among them); `ui-gallery-session.ts`
  (80 s) and `subtitle-label.ts` (77 s) were stale for the same list. A web verdict keeps the whole
  `web` tree as its reads (an npm or npx run's `dirs_read` is `["web"]`), so any web change stales
  every web verdict. The browser tier ran whole because
  `internal/core/api/testdata/protocol-oldest-surface.json` changed and the map cannot place it;
  a protocol surface can change what the browser sees, so that widening is defensible.
- **Proposal, for the owner:** a web file's revert-red verdict keeps, as its reads, the files its
  importing tests reach (`revert_red_web.importing_tests` and their imports) and the web's
  configuration, not the whole `web` tree. About 260 s of this run's stale probes would have kept
  their verdicts. A gate change; not started.
- **Built, narrowed to reds** (the owner's go, 2027-01-01; commit "feat(revert-red): a type check red
  is kept by the files that use what it reverted, and a test's literal reads by name"). The three
  stale verdicts were reds, and the record held 122 type check reds and 218 test reds kept by the
  whole tree. A type check red now keeps the reverted files, every web file importing them, what those
  import, every tsconfig, declaration file and augmentation, and the run configuration: for the web
  client's `picture-panel.ts` about 1,710 of the web's 2,561 tracked files, for the cast receiver's 458.
  A test's module that reads a file by a literal name beside it (the API's document, a fixture) no
  longer makes its reads unknown. Greens keep the whole tree: every kept web green's runs end in the
  whole suite, whose tests read sources by paths no literal names (`client-keys.test.ts` lists
  directories, `ui-gallery.test.tsx` builds its paths), so narrowing them would keep a green a
  change had made red.

### 2027-01-01: make check

- **Runs:** 37 in the day, median 213 s, 19 failed; 1 ran on a tree an earlier run had passed
  (119 s), 2 again on one that had failed (478 s). The slowest, 821 s against a budget of 90 s
  (2026-12-31 09:29, a D905 agent's worktree, exit 2), at a load of 26.4 to 10.4: `web-lint` 329 s,
  the browser steps 257 s (the browser tier failed), `web-test` 223 s (only the tests the changes
  reach), `go-test` 190 s, `web-format-check` 186 s, `go-vet` 161 s, side by side.
- **Needed, or tossed?** The generated-code checks and `web-typecheck` trusted their passes. The
  `web-lint` 329 s and `web-format-check` 186 s are most likely caches thrown away. Both keep their
  caches under the worktree's own `node_modules/.cache`, which a new worktree's `npm ci` starts empty.
  ESLint keys its cache by absolute path, so even a copied cache would miss. Every agent's first
  `make check` therefore lints and format-checks the whole web tree. The run came before the two steps
  recorded their skips (commit "feat(gates): the web lint and format check record how many files their
  caches let them skip", 01-01 02:43), so this is read from the layout, not from the record. The next
  entries will show it in numbers. The rest is load (26, with agents' runs beside it), and the 19
  failures are agents' work in progress.
- **Proposal, for the owner** (a gate change, not started): when the count shows a cold cache,
  `make check` lints and format-checks only the web files changed since the nearest pass, and the
  files their changed exports reach. `make check-pr`'s web lint already narrows this way. A worktree's
  first run would save most of about 330 s. Wait for a day of the new counts first, to confirm.
- **Built** (the owner's go, 2027-01-01; commit "feat(gates): a cold web lint or format check reads
  only what changed since its last pass"). The day's counts were not waited for: the first recorded
  runs already showed it, one eslint run skipping 5 of 2,375 files in 161 s and a warm one all of
  them in 3 s. Where a cache holds fewer than half the web's sources unchanged, eslint lints
  check-pr's narrowing from the step's last passed tree (`impact.web_lint_scope`) and prettier checks
  the changed files, all of them where one of its configurations changed. Tried on the main checkout
  with each cache set aside: the lint read 14 files in 13 s, the format check 12 in 4 s.

### 2027-01-02: make spot

- **Runs:** 98 in the day, median 28 s, 31 failed; 12 ran on a tree an earlier run had passed
  (88 s), 12 again on one that had failed (152 s). The slowest, 156 s (2027-01-01 18:55, the main
  checkout, failed), at a load of 1.7 to 17.3: vitest over 517 files 117 s, `go test` over 7
  packages 78 s in parallel, the gates' Python tests over 44 modules 29 s, the web lint 19 s.
- **Needed, or tossed?** Needed as far as the record shows: the run carried the sweep's gate work
  (scripts/ and the web files its counts touched), so the 44 Python modules and the web tests were
  what the change reached; its steps recorded no decision, so why vitest reached 517 is not in this
  run's record. Tossed: the 12 runs on a passed tree, about 88 s, the 12-30 entry's proposal (keep a
  pass for the same staged tree), still the owner's to decide. The 12 reruns on a failed tree are
  fixes elsewhere in the tree, not a verdict the gate could keep. No new proposal.

### 2027-01-02: make check-turn

- **Runs:** 21 in the day, median 115 s, 9 failed; 1 ran on a tree an earlier run had passed
  (112 s). The slowest, 270 s against a budget of 90 s (2027-01-01 14:45, the main checkout,
  passed), at a load of 8.5 to 7.2: `web-lint` 266 s, `web-test` 158 s (only the tests the changes
  reach), `go-test` 137 s, side by side.
- **Needed, or tossed?** Tossed, and now on the record: the run changed 2 web files, but eslint's
  cache skipped only 6 of 2378 and linted 2372, and prettier's held none of 2373. Both caches were
  cold, so `web-lint`'s 266 s was a whole-tree lint for a two-file change. This answers the
  2027-01-01 entry's question (cold cache, not load). Five steps trusted their last pass.
- **Proposal, for the owner:** find what empties eslint's and prettier's caches between turns (a
  cache location a sweep or a fresh worktree clears, or a key that changes with the config or the
  tool version) and keep them where the gate's other stamps live. A gate change: the owner's.
