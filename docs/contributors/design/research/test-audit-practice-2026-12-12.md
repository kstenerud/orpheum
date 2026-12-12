> **ABOUTME:** The practice half of the 2026-12-12 test audit: what large codebases' engineers and testing writers do about stages, fail-fast, flaky tests, performance assertions and release gating, with sources.

# Test-suite practice research (2026-12-12)

Method: pages opened with a fetch tool that returns a model-written extract, so quotes are as extracted, not verified against raw HTML. "[snippet]" marks a claim from a search-result snippet only (page not read). Pages read are listed in web-cache/README.md. 21 searches used.

## 1. Which tests run at which stage; cost of a late failure

- Google: presubmit runs only fast, reliable tests (mostly small); slower, less deterministic large/e2e tests move to post-submit, "where longer runtimes and some instability are more tolerable". Average wait to submit about 11 minutes; wider tests run asynchronously after. Software Engineering at Google ch.23 "Continuous Integration": https://abseil.io/resources/swe-book/html/ch23.html
- Google release candidates are cut from "green head" (code that already passed the continuous build); running the full suite on the candidate is "a sanity check, provides auditable results, and validates cherry-picks and emergency pushes". Same chapter. Takeout case: moving e2e to post-submit every two hours "cut the culprit set by about 12 times".
- Google test sizes: small = one process, no sleep/IO/blocking; medium = localhost allowed; large = multi-machine. Bazel gives timeouts by size: small 60 s, medium 300 s, large 900 s, enormous 3600 s. SWE Book ch.11 https://abseil.io/resources/swe-book/html/ch11.html ; Bazel Test Encyclopedia https://bazel.build/reference/test-encyclopedia
- Slack moved e2e gating from "median PR ran over 40 e2e suites (p95 over 60)" to: under 1% of e2e pre-merge (highest criticality), under 10% post-merge gating deploys not merges, the rest bi-hourly in batches blocking nothing. Per-PR flake fell about 50% to under 5%; p95 turnaround over 30 min to under 18 min. "Balancing safety and velocity in CI/CD at Slack": https://slack.engineering/balancing-safety-and-velocity-in-ci-cd-at-slack/
- Dropbox: a test failing more than once in a few hours post-submit is marked "noisy": ignored pre-submit but still run post-submit. Athena: https://dropbox.tech/tech/2019/05/athena-our-automated-build-health-management-system
- Shopify runs the full suite asynchronously on every deploy and auto-disables tests failing there (selection is the pre-merge tier, the full run the safety net). https://shopify.engineering/spark-joy-by-running-fewer-tests
- SQLite: a "veryquick" tier (about 305 thousand cases) before check-in, with all harnesses on multiple platforms plus a roughly 200-item checklist before each release. https://sqlite.org/testing.html
- Fowler: order stages "by speed and scope, not by test type"; feedback "within seconds, or a few minutes at most". Practical Test Pyramid https://martinfowler.com/articles/practical-test-pyramid.html . Continuous Integration: ten-minute build "perfectly within reason"; slower stage may use "the last good commit build"; "nobody has a higher priority task than fixing the build" (Beck quote); revert is usually the fastest fix. https://martinfowler.com/articles/continuousIntegration.html
- Farley/Humble commit stage: target under 5 minutes, ten at most [snippet from third-party summaries of Continuous Delivery, e.g. oreilly.com ch07 listing; book not read]. DORA: "feedback from automated tests in less than ten minutes". https://dora.dev/capabilities/test-automation/
- Cost model: no source gives a formula. Nearest are Slack's multiplication argument (99% per-suite reliability across 60 suites means about 55% of PRs hit a flaky suite) and Google's "Engineers don't wait for slow tests", so slow tests run less often (SWE Book ch.14 https://abseil.io/resources/swe-book/html/ch14.html). Late-caught cost is mostly the re-run cycle times the number of independent late failures (see 2).

## 2. Fail-fast vs run everything and report all

- Bazel's default is to run all tests to completion (`--test_keep_going` on); `--notest_keep_going` aborts at first failure; `--keep_going` continues building every target whose prerequisites passed. https://bazel.build/docs/user-manual
- Playwright offers `maxFailures` to stop a broken run ("avoid wasting resources on broken test suites"), off by default; the example enables it only on CI. https://playwright.dev/docs/test-parallel
- GitHub Actions matrix: `fail-fast` cancels in-progress and queued matrix jobs when one fails; `continue-on-error: true` leaves others unaffected. The page did not state defaults (the platform default for matrix fail-fast is true, from my own knowledge, not this page). https://docs.github.com/en/actions/writing-workflows/choosing-what-your-workflow-does/running-variations-of-jobs-in-a-workflow
- Fowler and DORA prescribe fast feedback in staged order, which is fail-fast between stages (cheap before expensive) but not within a stage. No source says "run everything after a failure" as a doctrine; it is the Bazel default and the consequence of independent parallel jobs. Disagreement: pipeline guidance wants early stop to save feedback time; the release-day pain here is the opposite problem, where independent suites hide each other's failures. The reconciliation in the sources is: cheap shared stage stops fast; independent suites run in parallel jobs without cancelling each other.
- Google TAP: failing batches are split and rerun per change (culprit finding) rather than stopping at the first failure. SWE Book ch.23.

## 3. Ordering and selection

- Meta predictive test selection: gradient-boosted model on change/test history; catches "more than 99.9 percent of all regressions" while running "just a third of all tests that transitively depend on modified code"; "double the efficiency" of test infrastructure. https://engineering.fb.com/2018/11/21/developer-tools/predictive-test-selection/
- Shopify dynamic selection (call-graph per test, logging every method call): about 60% of tests selected on average, about 25% compute saved, 99.94% failure recall over 8,360 commits, full suite requested on under 2% of PRs; about 0.06% of PRs with failing tests reached main. https://shopify.engineering/spark-joy-by-running-fewer-tests
- Shopify prioritisation study: failure rate was "only marginally better than random" for time-to-first-failure; median time to first failure was under 5 minutes for every criterion; churn and complexity were "very inappropriate". So "failed last time first" helps modestly. https://shopify.engineering/test-budget-time-constrained-ci-feedback
- Stripe selective execution: about 5% of tests run on average, median 0.5%; always run previously failing tests, tests that glob/discover files, and everything when a root-scope file changes. Tracing is dynamic (LD_PRELOAD file-open interception). https://stripe.dev/blog/selective-test-execution-at-stripe-fast-ci-for-a-50m-line-ruby-monorepo
- Launchable/CloudBees: "run 20% of the tests and achieve 90% confidence" [snippet; vendor marketing]. https://www.launchableinc.com
- Uber SubmitQueue: speculative builds ranked by probability; 2025 follow-up: 53% less CI resource use, 37% lower wait [read]. https://www.uber.com/do/en/blog/slashing-ci-costs-at-uber/ Original: "Keeping master green at scale" (EuroSys 2019) [snippet only; iOS mainline green 52% of the time before, per a review].
- Google: tests triggered by a change are selected by the downstream dependency graph; changes triggering fewer tests are scheduled sooner. SWE Book ch.23.
- Caveat on every selector: accuracy numbers are measured by the vendor on its own monorepo with a safety net (full run post-merge or on deploy). All big-company selectors keep a full run somewhere.

## 4. Flaky tests

Detection and numbers
- Google: about 0.15% flaky rate overall; "as you approach 1% flakiness, the tests begin to lose value". Flake rate by size: small 0.5%, medium 1.6%, large 14% (from commenter-quoted figures on the blog post; the post body was not read). SWE Book ch.11; https://testing.googleblog.com/2017/04/where-do-our-flaky-tests-come-from.html . Google's rerun is used "only for tests that are marked as flaky or when users specifically request it" (reply in comments to https://testing.googleblog.com/2016/05/flaky-tests-at-google-and-how-we.html). "1 in 7" and "16%" figures are second-hand [snippet].
- Meta PFS: probabilistic flakiness score; asymmetric rule "A passing test indicates the absence of corresponding regression, while a failure is merely a hint to run the test again"; reuses normal CI results, no extra runs; flaky tests lose eligibility for change-based testing; floor "well below 1 percent" for unit tests, up to about 10 percent for some e2e frameworks. https://engineering.fb.com/2020/12/10/developer-tools/probabilistic-flakiness/
- GitHub: three targeted retries (same process; same process with shifted time; different host/DB) catch about 90% of flaky failures vs about 25% before; red-from-flake commits fell from about 9% to under 0.5% (18x). https://github.blog/engineering/engineering-principles/reducing-flaky-builds-by-18x/ (read via the old blog.github.com URL)
- Uber: periodic runs on main with deliberately limited resources to surface resource-sensitive flakiness; tickets with deadlines to owning team; about 1,000 flaky of 600K in the Go monorepo. https://www.uber.com/blog/flaky-tests-overhaul
- Spotify: making a per-test speed/flakiness table visible cut flakiness from 6% to 4% in two months "with no other intervention". https://engineering.atspotify.com/2019/11/test-flakiness-methods-for-identifying-and-dealing-with-flaky-tests/
- Dropbox: failing tests retried up to ten times; flagged flaky if it flips pass to fail across hosts. https://dropbox.tech/tech/2019/05/athena-our-automated-build-health-management-system

Retries: sources disagree
- For: Gradle ("test failures due to flakiness can be reduced by 90%" with one rerun, retry plugin, quarantined tests tagged `@Flaky` and run nightly, a "flaky fix-it day" when flakes exceed about 1% of tests) https://blog.gradle.org/how-we-handle-flaky-tests-in-gradle ; GitHub; Dropbox; Meta (retry is part of the metric); Bazel (`--flaky_test_attempts`, reported as FLAKY but counted as pass; default 1, 3 for `flaky`-attribute tests, cap 10); GitLab (retry once in a separate process) https://docs.gitlab.com/development/testing_guide/unhealthy_tests/ .
- Against / cautious: Google SWE Book: rerunning "is only delaying the need to address the root cause" (acceptable at low flakiness, trades CPU for engineer time); Fowler: re-run-then-pass is the symptom, quarantine instead https://martinfowler.com/articles/nonDeterminism.html ; DORA: "don't tolerate flaky tests"; Slack's V1 (hide failures by result suppression) was rolled back because it hid root causes and let breakage in from new tests with no history.
- Playwright: retries off by default; a test that fails then passes is reported "flaky" (a third category), so retries can be enabled while still surfacing flakes. https://playwright.dev/docs/test-retries . Retries on serial-mode groups re-run the whole group.
- Middle position found in several sources (GitHub, Meta, Playwright): retry, but record and report every retried pass as a flake; never let a retry be invisible.

Quarantine
- Fowler: quarantined tests kept out of the main pipeline, fixed quickly, time-limited ("no longer than a week"); danger is tests "thrown into quarantine and forgotten".
- Slack V2: disable the test on main via an auto-approved PR plus a Jira ticket; main stability 19.82% to 96%; cost is that suppressed tests accumulate and are hard to re-enable. https://slack.engineering/handling-flaky-tests-at-scale-auto-detection-suppression
- Uber: critical tests always run; others run non-blocking FYI. Dropbox noisy tests: still run post-submit.

Root-cause classes for UI/browser tests
- GitLab's taxonomy: unreliable DOM selector, improper synchronisation, datetime-sensitive, unstable infrastructure (runner load), state leak, random input. https://docs.gitlab.com/development/testing_guide/unhealthy_tests/
- Spotify: inconsistent assertion timing, order dependence, e2e "flaky by nature". Fowler practical pyramid: e2e failures from "browser quirks, timing issues, animations, and unexpected popup dialogs". Google: absolute and relative timing. Microsoft study: asynchronous calls are the leading cause [snippet].
- Playwright best practices: web-first assertions that wait, role/text locators, isolation per test, trace viewer on first retry. https://playwright.dev/docs/best-practices . No source found specifically on browser focus flakiness in Firefox (not covered by the pages read).

What a small team can adopt: retry once, report every retried pass as "flaky" in the summary, keep a list with a deadline (Fowler's one week), make the table visible (Spotify).

## 5. Performance assertions

- SQLite measures performance by counting CPU instructions under Cachegrind on about 30,000 SQL statements from `speedtest1`: counts are "repeatable to 7 or more significant digits"; wall-clock is "scarcely repeatable beyond one significant digit". Limits: ignores I/O, one compiler/platform. https://www.sqlite.org/cpu.html
- Python Speed article: repeated runs on one VM varied about 1.5% and across VMs more ("differences of as much as 50% are common", citing another author), while Cachegrind instruction counts varied about 10 out of 2.27 billion. Tips: disable ASLR, fix hash seed, pin tool versions. https://pythonspeed.com/articles/consistent-benchmarking-in-ci
- iai-callgrind/tak experiments: instruction counts moved at most 0.035% while wall-clock medians moved about 150% [snippet]; rustls ci-bench caveat: instruction counts are a proxy and miss cache and layout effects [snippet].
- Go benchstat: run each benchmark at least 10 times (ideally 20), compare with Mann-Whitney U at alpha 0.05, interleave before/after, idle machine; do not rerun hoping for significance. https://pkg.go.dev/golang.org/x/perf/cmd/benchstat
- Google on perf tests in larger tests: machine placement looks like a regression; run both versions on the same machine and calibrate with multiple runs. SWE Book ch.14.
- Deterministic alternatives suited to a Go+SQLite server (my inference, not from a source): assert statement or row counts and the query plan (`EXPLAIN QUERY PLAN` uses an index), SQLite's own virtual-machine step count (`sqlite3_stmt_status` VM_STEP), allocation counts, rather than milliseconds. Keep any wall-clock figure as a tracked benchmark, not a gate.

## 6. CI matches local

- Bazel: a test "ought to access only those resources on which they have a declared dependency", writes only under `$TEST_TMPDIR`; remote cache sharing is safe only if builds are reproducible (PATH and tools outside the workspace are untracked). https://bazel.build/reference/test-encyclopedia ; https://bazel.build/remote/caching
- Google: hermetic presubmit sandboxes prevented about 95% of broken servers caused by bad config; Assistant's hermetic presubmit ran 14 times faster with almost no flakiness. SWE Book ch.23.
- CPU throttling for Chromium: send `Emulation.setCPUThrottlingRate` through a CDP session; one author found a rate of 4 to 6 reproduced CI slowness on an M1 Pro; Chromium only, keep out of committed config [snippet from community posts; Playwright has no official API page for it that I found].
- cgroup quota: Docker `--cpus` sets quota/period; the CFS quota is a hard ceiling per period, so throttling shows as latency spikes rather than uniform slowdown; `cpu.stat` shows throttled periods (cgroup v1 docs; v2 has a similar `cpu.stat`). Docker resource-constraints docs and kernel sched-bwc docs [snippets]. Running the suite under `--cpus` equal to the hosted runner's count (2 for a standard GitHub runner, from my knowledge) is the inference.
- Release before tag: Google cuts candidates from green head; Thoughtworks/CD book "build once, promote the same artifact" [snippet]. See 9.

## 7. Using hardware fully

- Playwright: `fullyParallel: true` shards per test, otherwise per file (uneven); worker example `process.env.CI ? 2 : undefined`; worker-scoped fixtures set up once per worker; each worker has its own browser, context. https://playwright.dev/docs/test-sharding , https://playwright.dev/docs/test-parallel . Playwright does not itself shard by recorded timings (this page does not mention it); Bazel shards by index (round-robin).
- Vitest: shards by file not test; with many cores the single Vite server is a bottleneck, so shard and cap `VITEST_MAX_WORKERS` (example: 32 CPUs, 4 shards, 7 workers each); `--no-isolate` and `pool: threads` trade isolation for speed. https://v4.vitest.dev/guide/improving-performance
- Go: `go test` caches successful package results when flags are from a cacheable set; `-count=1` disables the cache. https://pkg.go.dev/cmd/go#hdr-Testing_flags . Uber excludes flaky cases with `-skip` plus an env var so the Bazel test cache stays stable.
- Bazel action cache keyed by inputs, command line and env; stdout/stderr cached too. https://bazel.build/remote/caching . Turborepo/Nx caching: page not read (redirected); same idea [not verified here].
- Shopify's savings were capped by container, DB setup and cache pulls (fixed cost), i.e. selection alone saved about 25% compute for 60% of tests run.
- Dropbox rate-limited expensive Selenium tests to once every ten minutes; cluster shrank about 8%.

## 8. Pruning

- Fowler: push tests down; "Beware of the sunk cost fallacy and hit the delete key" for high-level tests duplicating lower-level coverage; keep e2e to a bare minimum. Practical Test Pyramid (link above).
- Spotify honeycomb: too many implementation-detail unit tests restrict "how we can change the code without also having to change the tests"; test at the service edge. https://engineering.atspotify.com/2018/01/11/testing-of-microservices . Kent C. Dodds: "Write tests. Not too many. Mostly integration." https://kentcdodds.com/blog/the-testing-trophy-and-testing-classifications . Beck's Test Desiderata: structure-insensitive, isolated, deterministic, fast [snippet; https://medium.com/@kentbeck_7670/test-desiderata-94150638a4b3].
- Mutation testing: Google study of almost 15 million mutants over six years: developers shown mutants "write more tests" and mutants are "coupled with real faults"; one mutant per line, shown in code review. https://arxiv.org/abs/2103.07189 (abstract read). This matches the project's revert-red idea (a changed file whose reversion fails no test is unguarded). Meta: mutation at scale needed filtering [snippet, arXiv 2010.13464, not read].
- Redundancy: MSR 2025 on 24,431 deleted tests: 91.4% obsolete, 7% redundant-passing; deleting 20% of redundant tests reduced coverage or mutation score [snippet]. Testler: over 24% of tests partly redundant, up to 37% time saved [snippet]. Sources caution that removing tests risks faults the rest miss, so pair with review.
- "Tests that never fail" is not found as an industry criterion; one practitioner guide says never-failed is "not evidence a test is worthless" [snippet, single author]. Use mutation or revert-red evidence instead of failure history.

## 9. Release gating

- Google: release candidates from green head, full suite on the candidate is a sanity check and audit trail; config tested alongside code. SWE Book ch.23.
- Build once, promote the same artifact so "the binaries released should be the ones that went through the whole pipeline" [snippet, Thoughtworks "build promotion"; https://www.thoughtworks.com/en-gb/insights/blog/build-promotion-go]. GitLab example: tag pipeline never rebuilds [snippet].
- Merge queue: GitHub queues test each PR on top of the base plus those ahead, using `merge_group`; "Only merge non-failing pull requests" off tolerates intermittent failures. https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue . Shopify and Uber (SubmitQueue) use the same idea to keep main green.
- Unrelated failure blocking a release: no source gives a rule. Practices seen: auto-disable on main with ticket (Slack V2, Shopify), post-merge tests that gate deploys but not merges (Slack), revert is the fastest fix (Fowler), Dropbox notifies rather than auto-reverting. Nothing found on re-running a tag job on the same commit versus relying on its earlier green; Google re-validates the candidate but on the same hermetic setup.

## 10. Other

- Beck, "test && commit || revert": revert on red keeps steps small [snippet; page 403]. https://medium.com/@kentbeck_7670/test-commit-revert-870bbd756864
- Dodds/Beck/Spotify converge: confidence per cost, not layer count.
- Datadog: early flake detection retries newly added tests, skips tests over five minutes; auto retries default up to 5 [snippet; vendor docs]. Idea usable by hand: run each new or changed test several times before accepting it (Spotify's Flakybot does the same before merge).
- Playwright: use trace on first retry, not on every test.

---

## What fits a small project (ranked)

1. Replace wall-clock performance assertions with deterministic counts (SQLite VM steps, row/statement counts, query plan uses the index); keep timing as a tracked benchmark compared with benchstat-style repeated runs. Sources: sqlite.org/cpu.html; pythonspeed.com article; benchstat.
2. Run the release candidate's full tag-level suite before tagging, on the same image and CPU limit as CI (a "dry-run tag" or the check-pr tier on that commit), and let the tag job promote what was tested. Sources: SWE Book ch.23; Thoughtworks build promotion [snippet].
3. Make the release job report all failures: independent suites as parallel jobs with fail-fast off (continue-on-error), a final job that lists every red suite; fail-fast only in a cheap first stage. Sources: Bazel `--keep_going`/`--test_keep_going`; GitHub matrix docs; Slack's 99%-per-suite arithmetic.
4. Reproduce CI's slow CPU locally: run the browser and e2e tiers with `docker --cpus` matching the runner, and CDP CPU throttling (rate 4-6) in Chromium for the focus/timing tests. Sources: Docker/kernel docs [snippet]; community CDP post [snippet].
5. Flaky policy in three parts: one retry reported as "flaky" (not silently green), a flake list with a deadline of about a week, and a nightly/non-blocking home for quarantined tests. Sources: Playwright retries; Fowler non-determinism; Gradle.
6. Fix the browser-test root causes by class, not by retry: assertions that wait (web-first), no fixed sleeps, state reset between tests, frozen clock, injected time. Sources: Playwright best practices; GitLab taxonomy; Spotify; Fowler.
7. Run new or changed tests N times before accepting them (loop on the changed test files in the pre-merge tier). Sources: Spotify Flakybot; Datadog early flake detection [snippet].
8. Keep the tier boundaries by cost: spot (seconds) and unit (about 2 min) fully deterministic; push e2e down to the browser or unit tier where it duplicates; delete high-level tests duplicated lower (36 e2e at 7 minutes is a candidate list). Sources: Fowler pyramid; Spotify honeycomb; Slack's e2e gating.
9. Use the mutation-style gate as the test-value measure (revert-red) and act on its output to find unguarded files and tests that guard nothing, rather than a "never fails" heuristic. Sources: Petrovic et al. (Google); MSR 2025 [snippet].
10. Shard and size workers deliberately: fullyParallel with per-test sharding for Playwright, cap vitest workers per core count, per-worker fixed-cost fixtures (one server per worker, database template), keep the Go test cache valid (`-count=1` only where needed). Sources: Playwright parallel/sharding docs; Vitest performance guide; Go cmd docs.

## Practices that only pay off at big-company scale (do not copy)

- ML or dynamic call-graph test selection (Meta, Shopify, Stripe, Launchable): needs hundreds of thousands of tests and a full-run safety net; at 4,700+800+36 tests the gain is small and a miss costs more than the run. Shopify still saved only about 25% compute at 60% of tests selected.
- Speculative-build merge queues (Uber SubmitQueue) and many-contributor queue tuning: one owner plus agents has no mid-air collisions worth that machinery; a lock plus a serial gate is enough.
- Probabilistic flakiness scoring with Stan or Bayesian models (Meta PFS); auto-ticketing across ownership realms (Uber); fix-it days (Gradle).
- Remote caches/execution and hermetic build systems (Bazel at Google/Stripe): migrating costs more than it saves for a Go+npm project; plain Go cache plus input-keyed task caching is enough.
- Auto-disabling or auto-reverting tests by bot (Slack V2, Google TAP rollback): useful with 100+ developers; for one owner it hides failures. Slack's own V1 was rolled back for hiding root causes.
- Time-budgeted prioritisation (Shopify test budget): its own data show failure-rate ordering barely beats random.
- Retrying ten times (Dropbox) or hidden retries: fine at fleet scale, but masks real timing bugs in a small suite.

Where sources disagree: retries (see 4); whether e2e belongs pre-merge (Google and Slack move it post-merge; Playwright docs suggest running tests on every commit and PR); whether to prune by redundancy (academic papers say yes with review; one practitioner guide says keep by default).
