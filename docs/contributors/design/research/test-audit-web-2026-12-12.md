> **ABOUTME:** The web half of the 2026-12-12 test audit: where vitest's, browser mode's and the end-to-end tier's time goes, the two CI failures diagnosed, and each finding with its evidence and risk.

# Web test audit, 2026-12-12 (read-only)

Worktree: .claude/worktrees/agent-a913025a3b83a5505 at "test(web): the skipped row's test presses until a card has focus, not the row's See all".
Sources: code, the recorded timings in .dev/test-timings (scripts/test_timings.py) and CI log
/yoloai/cache/ci-logs-132333664765 (the v0.8.41 tag's branch gates). Nothing was run.
"(inferred)" marks a conclusion I did not see happen.

## 1. Where the time goes

Tiers:
- **Playwright e2e (check-pr step test-browser): 414 s on CI.** It has two passes. The side-by-side pass ran 36 tests at 3 workers × 2 projects in 4.2 min. The timed pass ran 5 tests at 1 worker in 2.5 min.
- **acceptance-home** runs serially in check-pr (Makefile PR_SERIAL_STEP). The run measured took 98.8 s, 60.5 s of it in one Click. It also has a fixed 60 s downloads settle and a voice-alone segment of up to 3 min.
- **vitest browser mode:** 96 `*.browser.test.*` files. Every file runs in both chromium and firefox, with maxWorkers = floor(cores/2). No full pass is kept in the timing ring (see F5), so per-file cost is unknown.
- **vitest unit (node / happy-dom):** projects `default` (isolate: true) and `fast` (isolate: false). The largest kept pass covers 262 files. app.test.tsx is the largest file at about 22 s; its "shows the screen each address names" case alone takes 7.9 s.

Top 15 (seconds as recorded, either on CI or in the largest local pass):

| # | Test | s | Cause |
|---|------|---|-------|
| 1 | acceptance-home, voice-alone segment | up to 180 | fixed `min(3, minutes)` minutes of sampling every 1 s |
| 2 | acceptance-home, its first click on a film | 60.5 | the 30 s settle of fresh films + the title page's backed-off poll (F1) |
| 3 | acceptance-home, downloadsSettleMs | 60 | `waitForTimeout(60_000)`, a fixed wait |
| 4 | cast.spec:136 (timed, chromium) | 69 | first film on a fresh server (F1), then two films and a fixed 1 s wait |
| 5 | cast.spec:196 (chromium) | 67 | first film on its worker's server (F1) |
| 6 | subtitles.spec:25 chromium | 64 (1.1m) | F1: openFilm waits for the settle |
| 7 | subtitles.spec:25 firefox | 64 (1.1m) | F1 |
| 8 | through-discovery.spec:81 firefox | 63 (1.1m) | F1 |
| 9 | play-timing.spec:72 chromium | 62 (1.1m) | F1, for a layout check (F3) |
| 10 | play-timing.spec:72 firefox | 63 (1.1m) | F1, the same layout check twice (F3) |
| 11 | through-discovery.spec:372 firefox | long (minutes) | a guest's reconnects and reload over the discovery; legitimate |
| 12 | play-timing.spec:28 firefox (timed) | 32 | the toPass in openFilm waiting for the settle (F1) |
| 13 | together.spec voice tests (both engines) | 15+ each | `talkForMs = 15_000` fixed talk, run in both browsers (F7) |
| 14 | worker server start (×6 per side-by-side pass) | ~5–10 each (inferred) | seed, core, node, copy of the films per worker |
| 15 | app.test.tsx | 22 | one file, serial inside; the screen-per-address case is 7.9 s (F6) |

The side-by-side pass's wall clock is set by its slowest worker. Each worker's first film-playing test pays about 60 s of F1, so F1 sits on the critical path of every worker.

## 2. The two cases

### cast.spec.ts:196 fails at line 231 on CI (it passes locally by accident)

**What fails.** CI, 2026-12-12 08:35:51. Line 231 is `expect.poll(isPaused(sender), 10 s).toBe(true)` and it received `false` for the whole 10 s.

**What the test claims.** The comment at line 229 says "swaps back to the video here, paused, the person alone (D555 §5)".

**What the code does.**
- The sender stops the cast from Cast's dialog. cast-dialog.tsx:85 calls `useCastEnding(sent.castId, "stopped", onClose)`, so this counts as this tab's own Stop.
- castee-cast-end.ts:207-246 (useSwapsBackAtTheEnd) then computes `isPausedAlone = isStoppedHere ? (from?.isPaused ?? true) : true`. The receiver was playing, so the film comes back **playing**.
- That is D564 §1 / D633: "this tab's Stop brings the film back as the castee had it" (the owner, 2026-12-07). It amended D555 §5 for this tab's Stop.
- The unit test play-castee-ends.test.tsx:199 asserts exactly that: `onPlayHere(..., true)`, "taken back".

**So the e2e assertion is stale.** It passes locally only because the warm-up film is 10 s long (server.ts warmUpArguments). The film swapped back at about the receiver's position reaches its end inside the 10 s poll, and an ended video has `paused === true` (HTML spec). The test sees "paused" for the wrong reason.

**Why CI differs (inferred).** CI's receiver started later, so the position handed back was earlier. The remaining film then outlasted the 10 s poll and played, as D564 §1 says it should.

**Fix (needs the owner's word, plus a Test-Weakened trailer if the gate counts it as one).** Assert what D564 §1 says: the sender's video plays (`isPlaying`), from about where the receiver was. The test should also not use a film so short that "ended" can pass for "paused".

Test 242 (the receiver's own Stop) is right to expect paused, because there `isStoppedHere` is false. But it shares the hazard: an ended film also satisfies its paused poll, so it would pass even if the code played. The fix there is to assert `paused && !ended`.

**The same class elsewhere.** These are assertions satisfiable by a short fixture film ending:
- cast.spec:152: `isPaused(receiver)` becomes false. Not affected, because an ended film stays paused and would fail the test, not pass it.
- cast.spec:189: isPlaying after a 1 s wait on the second film (20 s). Safe today, with seconds of margin (inferred).
- together.spec:286 polls `ended`, on purpose.

Rule to adopt: never assert `paused` on a fixture shorter than the poll plus the start, or assert `paused && !ended`.

### kept-page-rows.browser.test.tsx: the Firefox flake on CI

**The test.** It sets a 960×480 viewport and mounts Home with four rows. It presses ArrowDown until focus is in the last row, then polls `checkVisibility({contentVisibilityAuto: true})` for that row's first card.

**The flake.** Focus landed on the row's "See all", and CI's fonts left the cards a few pixels below the window. content-visibility:auto then kept them skipped. Locally, 7 px of the cards showed.

**The fix.** HEAD's "presses until a card has focus" removes the dependence on font metrics for test 1.

**Test 2 remains exposed (inferred).** It asserts exact equality of `scrollHeight`, `scrollY` and the card's `getBoundingClientRect().top` before and after Play/Back, after a double-rAF `settled()`. This is correct as a claim, since D637's point is "as tall as it left it". But a skipped row's remembered height that rounds differently under other fonts fails it. The poll for NEXT_UP_ROW laid out, then exactly two frames, also assumes the rows near the view finish layout within two frames.

**The class.** These are browser-mode tests whose claim depends on exact pixels, fonts, focus landing, or rAF counts.
- Across the 96 browser files: `getBoundingClientRect` appears in 70 files (282 uses), `page.viewport(` in 70, `scrollY/scrollTop` in 15, `requestAnimationFrame` in 13 (23 uses), raw `setTimeout` in 14 (20 uses), and checkVisibility in 9.
- None branch on the engine, so every one runs in Firefox too, on CI's fonts.
- Highest risk: tests with both a fixed viewport and an exact `toBe`/`toEqual` on pixel values or scroll positions. Read the 15 scroll files and the 13 rAF files first.
- Recommendation: compare with a rounding tolerance, as test-walk.tsx's `isFocusInView` already does (`roundingPx`), and wait on a condition (expect.poll) rather than a fixed number of frames.

## 3. Findings, ranked by saving per effort

**F1. Backdate the e2e films' mtime after copying.** Saves about 3 min per check-pr/CI; one small change.
- *Evidence.*
  - web/e2e/film-cache.ts:90 calls `utimesSync(kept, now, now)`.
  - film-cache.ts:103 clones it (`COPYFILE_FICLONE`) into each worker's library, so every film looks just written.
  - The core does not settle a file until its mtime is 30 s old (internal/core/library/arrivals.go:17 `scanStableInterval`, isSettled at :41). A fresh film is left for a follow-up scan (scans_followup.go, `followUpFirstAfter = scanStableInterval`).
  - Meanwhile the title page's Play link exists only once the item has a file (title.tsx:147). Its background poller backs off from 2 s to 30 s (polling.ts:83), so the link can appear up to about 30 s after the settle.
  - Result: about 60 s for each worker's first film. That is every "1.1m" test in the CI log (subtitles:25 ×2, play-timing:72 ×2, through-discovery:81, cast:196 67 s), the timed cast:136 69 s, play-timing:28 firefox's 32 s, and acceptance-home's 60.5 s Click.
- *Change.* In film-cache.ts / server.ts makeFilm, set each copied film's mtime (and the NFO's and poster's) to now − 1 h. This is a test fixture; check scripts/gate_paths.py before editing, though web/e2e was not in it as far as I read.
- *Saving.*
  - Side-by-side pass: about 60 s of wall, on every worker's critical path.
  - Timed pass: about 60–90 s.
  - acceptance-home: about 60 s.
  - Total about 3 min per check-pr and per CI branch-gates run.
- *Risk.*
  - Low. A test that means to exercise the settle (a film found while still being written) must keep a fresh mtime; I found none in web/e2e.
  - It removes an accidental cover for slow starts, so tests then fail fast if the scan is slow. That is the right direction.

**F2. Correct cast.spec:196's stale `paused` assertion** (§2). Saves one red CI per occurrence, and it blocked v0.8.41's gate; very low effort.
- *Change.* Assert playing, per D564 §1. Make test 242's assertion `paused && !ended`.
- *Risk.* None to coverage: the unit test already pins D564 §1.
- *Note.* F1 shortens the wait before the cast, but not the film. The local pass-by-ending depends on the receiver's start, not the settle, so F2 is needed regardless.

**F3. Move play-timing.spec:72 (phone-width layout) to vitest browser mode.** Saves about 125 s of worker time per check-pr, about 60 s of wall (inferred), or about 4 s per engine after F1; low-to-medium effort.
- *Evidence.* It signs in, plays a real film on a real server only to check that the play page is no wider than a 412 px screen with a long track name. It takes 62–63 s per engine, almost all of it F1. Layout under a viewport is what browser mode does (70 files already use `page.viewport`).
- *Change.* Mount the Play page with walkServices and a track list holding the long track name at 412×915, and assert `scrollWidth <= innerWidth`.
- *Risk.* Only the real player's widths set by the video itself (inferred minor). It also frees a worker slot.

**F4. A short fixture can pass a `paused` claim by ending.** Prevents a class of false greens; low effort.
- *Evidence.* §2. warmUpFilm is 10 s, secondFilm is 20 s.
- *Change.* Either make warmUpFilm about 60 s (it is encoded once into filmCache, 640×360; small one-time cost, inferred), or add an `isPausedNotEnded` helper beside `isPlaying` in pages.ts and use it at cast.spec:231/259.
- *Risk.* None.

**F5. The timing ring loses every full pass.** Saves nothing directly, but every later audit needs it; low effort, and it is a gate script, so it is the owner's.
- *Evidence.* .dev/test-timings keeps 20 passes per suite, and spot runs (a few files each) push out the full ones. No full vitest-browser pass and no full vitest pass were present. This audit used a 262-file partial pass and CI logs.
- *Change.* Keep the last full pass per suite apart from the ring.
- *Risk.* None.

**F6. app.test.tsx (about 22 s, the largest unit file) is one worker's serial job.** Saves about 10–15 s off the unit tier's tail if it is the last file (inferred); low effort.
- *Evidence.* One file, so vitest gives it one worker. "Shows the screen each address names" loops every screen in one `it` and takes 7.9 s.
- *Change.* Use `it.each` over the addresses, and split the file in two so the pool spreads it.
- *Risk.* None to coverage.

**F7. Every browser-mode file runs in both engines, and some e2e engine-independent claims too.** Could save roughly up to a third of the browser tier, depending on the files chosen (inferred); medium effort, a convention.
- *Evidence.*
  - No browser file is limited to one engine. Several claim CSS arithmetic that one engine settles as well as two: text-box.browser.test.tsx (colour luminance), tracks-note and library-manage (spacing), follow-support (12 lines), and e2e/frame-storage.browser.test.ts.
  - The engine differences met so far are focus, content-visibility, media, the service worker, storage and fonts (idiosyncrasies.md). Those must stay in both.
  - E2E: Firefox already drops oneBrowserTag. Still in both: the together.spec voice tests (`talkForMs` 15 s fixed talk each) and play-timing:72 (F3). Subtitles:25 needs both, because textTrack modes are engine behaviour.
- *Change.* A one-engine marker (file suffix or an include list in vitest.browser.config.ts, which is the owner's gate) for pure CSS/arithmetic files.
- *Risk.* Medium. A Firefox-only CSS difference could slip through, so the owner chooses the files.

**F8. acceptance-home's fixed waits run serially in check-pr.** Saves up to about 1–3 min of wall; low effort, but they are the owner's metrics.
- *Evidence.* acceptance.spec.ts:64 `downloadsSettleMs = 60_000` is a plain `waitForTimeout`. The voice-alone segment is `min(3, minutes)` min of 1 s samples.
- *Change.*
  - Replace the downloads settle with a poll on the condition that defines "settled" (inferred to be readable; check).
  - Ask the owner whether the 3 min voice segment could be 1 min at PR time and 3 min under nightlyTag.
- *Risk.* Low for the settle. For the voice segment, a shorter run sees fewer packet faults: the owner's call.

**F9. Test-only resets in production modules (the app bent to suit tests).** No time saving.
- *Evidence.* These are marked "Test-only" in runtime code, and none is in scripts/tests_read_code.allow or tests-reaching-into-code-2026-12-07.md:
  - screen-code-load.ts:220/232 (`resetOnEachTestMount`, `resetLazyScreensOnMount`)
  - later-screens.tsx:329
  - tray-dialog-code.tsx:39
  - together-dialog-code.tsx:33
  - warm-play.ts:53
  - video-pressed-for-play.ts:106
- *Why they exist.* The app keeps per-page-load state in module scope, and a file's tests share one module graph.
- *Change.* Add them to the research doc as one more family. The by-construction fix is per-mount state supplied by the mount (a provider) instead of module singletons. It is wide, so it is the owner's call.
- *Decided (the owner, 2026-12-22: "agreed").* After the UI revamp ships, as its own batch; in code-debt.md until then.
- *Risk.* None to record; medium to rebuild.

**F10. cast.spec:187's fixed 1 s wait.** A negative check ("Escape ends nothing") needs a window. Keep it; listed only as the one fixed sleep left in cast.spec.

## 4. Proposed removals, consolidations, weakenings, tier moves

- **Correct (owner's word needed):**
  - web/e2e/cast.spec.ts test at :196, line 231: paused → playing (D564 §1).
  - web/e2e/cast.spec.ts test at :242, line 259: paused → paused and not ended.
- **Move tier:** web/e2e/play-timing.spec.ts:72 "on a phone's screen, the play page is no wider than the screen, whatever its tracks are called" → a vitest browser-mode test.
- **Split:** web/apps/web/src/app.test.tsx "shows the screen each address names" → `it.each`.
- **One engine (candidates, owner to choose):**
  - web/apps/web/src/text-box.browser.test.tsx
  - web/apps/web/src/tracks-note.browser.test.tsx
  - web/apps/web/src/library-manage.browser.test.tsx
  - web/packages/player/src/follow-support.browser.test.ts
  - web/e2e/frame-storage.browser.test.ts
  - Keep both engines: remembered.browser.test.tsx (its bug was Firefox's), sw, part-load and rtc-request-silence.
- **PR vs nightly (owner's call):** acceptance-home's 3 min voice-alone segment.
- **Remove:** none found. The D564 §1 unit test (play-castee-ends.test.tsx:199) and e2e cast:196 overlap, but the e2e also covers the third device's list (D386 §1), so it stays, corrected.

## 5. Checked and found fine

- **Playwright workers.** 3 per project, chosen by measurement: 2 workers took 156 s, 3 took 128 s, 4 took 117 s. One server per worker (browser-map.ts worker fixture), so no shared state. retries 0, and fullyParallel only for cross-release.
- **Films are encoded once.** globalSetup encodes them into filmCache and workers clone them, so the expensive prerequisite is already shared. Only its mtime is wrong (F1).
- **openFromItsList's toPass with re-navigation** and **openFilmOnItsLadder's request listener inside toPass** are condition waits, not sleeps, and are documented.
- **The browser-map recording** is inert unless ORPHEUM_BROWSER_MAP_DIR is set.
- **vitest browser workers** are pagesAtOnce = floor(cores/2) per engine; reasonable for two engines sharing the machine.
- **vitest unit** has a `fast` project (isolate: false) and fsModuleCache, so import cost is already addressed; the pool defaults are fine.
- **pressesUntil / isFocusIn / isFocusInView** (test-walk.tsx) bound their loops and use a rounding tolerance. These are the patterns to spread (§2).
- **The timed pass** isolates the 5 timingTag tests at 1 worker, so timing claims see no parallel load.
- **together.spec:286's `ended` poll** is deliberate. The voice stats in the log are diagnostics, not loosened assertions.
