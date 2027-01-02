# The daily token audit: what was changed, and what was seen after

The owner, 2026-12-15: "Let's for the next while do a daily token audit, keeping a document that
lists the changes we made, and the observations that followed those changes. That way we can narrow
down towards an optimum." This is that document. An entry is one day's: what the measurement found,
what was changed because of it, and, written the day after, what the next measurement showed of
each change. A change that showed nothing is said so and taken out or kept with its reason.

Audit: daily since 2026-12-15. The session-start hook reads this line and the last dated entry below,
and says when a day's entry is owed; when the owner ends the daily audit, the line becomes
"Audit: ended" and its date.

## How a day's entry is made

1. `python3 scripts/token_usage.py --since <the last entry's end> --top 20`: the sessions, their
   calls and weighted tokens (an uncached input token is 1, a cache write 1.25, a cache read 0.1,
   an output token 5), and each agent's calls against its budget.
2. The lead's counts at its turns' ends (`.claude/.cache/lead-calls/`, and the line the owner is
   shown), and from the lead session's transcript: the calls, the share that only read, the
   compactions, the mean context of a call.
3. Fill in "Seen after" for the entry before, then write the day's own entry. The numbers to carry
   from day to day are in the table below, so that one day reads against another.

## Day against day

A period's length differs, so the rate is what compares.

| Period (UTC) | Hours | Weighted tokens | Per hour | Lead's share | Lead's calls | Per hour | Mean context | Compactions | Calls that only read |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 12-13 00:00 to 12-14 11:00 | 35 | 68M | 1.9M | 73% | 2,546 | 73 | 125k | 45 | 33% of the lead's cost |
| 12-14 11:00 to 12-15 08:00 | 21 | 53M | 2.5M | 75% | 2,485 | 118 | 83k | 74 | 49% of the lead's calls |
| 12-15 08:00 to 12-16 05:00 | 21 | 34M | 1.6M | 31% | 681 | 32 | 78k | 13 | not counted over the period |
| 12-16 05:00 to 12-17 06:30 | 25.5 | 18M | 0.7M | 94% | 1,146 | 45 | 80k | 26 | not counted over the period |
| 12-17 06:30 to 12-18 08:00 | 25.5 | 54.5M | 2.1M | 32% | 1,522 | 60 | 78k | 24 | not counted over the period |
| 12-18 08:00 to 12-19 10:15 | 26 | 37.2M | 1.4M | 24% | 745 | 29 | not counted | 11 | not counted over the period |
| 12-19 10:15 to 12-20 01:15 | 15 | 71.3M | 4.8M | 27% | 1,594 | 106 | not counted | 28 | not counted over the period |
| 12-20 01:15 to 12-21 04:30 | 27 | 69.7M | 2.6M | 57% | 3,246 | 120 | not counted | 60 | not counted over the period |
| 12-21 04:30 to 12-22 03:30 | 23 | 81.7M | 3.6M | 36% | 2,396 | 104 | not counted | 44 | not counted over the period |
| 12-22 03:30 to 12-23 09:15 | 30 | 94.9M | 3.2M | 42% | 3,320 | 112 | not counted | 56 | not counted over the period |
| 12-23 09:15 to 12-24 07:50 | 22.5 | 36.7M | 1.6M | 59% | 1,729 | 77 | not counted | 30 | not counted over the period |
| 12-24 07:50 to 12-25 00:10 | 16.5 | 63.3M | 3.8M | 38% | 2,062 | 125 | not counted | 34 | not counted over the period |
| 12-25 00:10 to 12-26 00:05 | 24 | 72.9M | 3.0M | 56% | 3,408 | 142 | not counted | 58 | not counted over the period |
| 12-26 00:05 to 12-26 05:45 | 5.7 | 3.1M | 0.5M | 100% | 244 | 43 | not counted | 5 | not counted over the period |
| 12-26 05:45 to 12-27 07:10 | 25.5 | 41.5M | 1.6M | 40% | 1,426 | 56 | not counted | 24 | not counted over the period |
| 12-27 07:10 to 12-27 23:40 | 16.5 | 37.1M | 2.2M | 87% | 2,565 | 155 | not counted | 45 | not counted over the period |
| 12-27 23:40 to 12-28 10:00 | 10.3 | 7.2M | 0.7M | 80% | 403 | 39 | not counted | 9 | not counted over the period |
| 12-28 10:00 to 12-29 07:00 | 21 | 34.0M | 1.6M | 66% | 1,877 | 89 | not counted | 30 | not counted over the period |
| 12-29 07:00 to 12-30 00:15 | 17.25 | 59.3M | 3.4M | 23% | 1,157 | 66 | not counted | not counted | not counted over the period |
| 12-30 00:15 to 12-31 04:15 | 28 | 54.9M | 2.0M | 28% | 1,369 | 49 | not counted | 21 | not counted over the period |
| 12-31 04:15 to 01-01 02:15 | 22 | 52.2M | 2.4M | 45% | 1,884 | 86 | not counted | 34 | not counted over the period |
| 01-01 02:15 to 01-02 06:30 | 28.25 | 47.7M | 1.7M | 70% | 2,482 | 88 | not counted | 48 | not counted over the period |

The first period's work was uneven, 71% of it on 12-13, so its rate understates a working day's.

## Before the daily audit

Filled in afterwards (the owner, 2026-12-15: "backfill it with things we've already done … It's
fine if the older info is incomplete") from the plan file's "Token use"
([`navigation-and-widgets-answers-2026-10-27.md`](../plans/navigation-and-widgets-answers-2026-10-27.md)),
`lead.md` §1 and the commits' subjects. No measurement was made between 2026-10-31 and 2026-12-14,
so what was seen of these changes is what the 12-14 audit happened to show, six weeks and much
other change later.

### 2026-10-26

**Found** (not measured; the owner's report): one turn took the whole 5-hour quota and 20% of the
week. Seven Opus agents ran at once for about two hours, each 160 to 600 tool calls on a context of
280k to 750k, and broken gates had them retry whole `make check` runs.

**Changed:** rules alone: at most two or three agents at once; the model picked by the job; no
polling loops; a gate blocker fixed once and the gate run once; a fresh session for a new phase.

**Seen after (2026-10-31):** not followed. The 11-01 batch ran 15 agents, all Opus, once four at a
time, each with its own full `make check`, and the lead's session ran all day on a 1M context; the
week reached 91%, 13% of it in one day.

### 2026-10-31

**Found** (measured from the transcripts of 10-26 to 10-31; one lead session, 190 agents): cache
reads were 85% of the bill, the agents 77% of it and the lead 23%. The lead's 4,888 calls re-read
a context of about 400k on average, 895k at its peak; a build agent ran 200 to 640 calls with its
context climbing to 400k to 960k. What filled an agent's context was many small shell reads
(`cat`/`sed`/`head` 38% of the carried cost, `grep` 27%), not big files.

**Changed:**

1. The environment, set by the owner: a compaction window of 200k
   (`CLAUDE_CODE_AUTO_COMPACT_WINDOW=200000`), Sonnet as the agents' default model, the claude.ai
   MCP servers off, shell output and file reads capped at 10,000.
2. The limits moved from rules to hooks ("feat(hooks): token limits held by the hooks, a usage
   ledger, and a docs-only Stop fallback" and the hook commits of that day): a launch names its
   model, a fourth agent is refused, an agent that can edit gets its own worktree, an agent is told
   to stop at 150 calls, the prompt hook says when the context passes 120k and asks for a
   compaction at the next phase boundary. `scripts/token_usage.py` became the ledger.
3. The memory moved to the repositories, `MEMORY.md` kept as pointers.
4. Rules in `lead.md` §1: fewer, fuller calls; wide sweeps to an Explore agent; a fresh session
   per phase.

**Seen after (2026-12-14, the next measurement):**

1. The agents' share fell from 77% to 27%, and an agent's calls from 200 to 640 to 65 to 129: the
   hooks' limits held. Three agents passed their budget, by 18 to 33 calls.
2. The lead's context fell from about 400k to about 125k a call: the compaction window held.
3. The Sonnet default did not show: all 14 agents of the period were Opus, each launch naming it.
4. The rules without a hook did not hold: the lead's session ran for days, and reading "a slice at
   a time" was a third of its cost. With the agents cut, the lead became 73% of the use.

### 2026-11-05

**Changed** (no measurement behind it; two of three schema rounds had stopped at a flat 150 with
work left): an agent's budget is the one its brief states (`Call budget: N`), it is warned at four
fifths, and a resumed agent is told its total ("build(hooks): give each agent the call budget its
brief states").

**Seen after (2026-12-14 and 12-15):** of 14 agents three passed their budgets, and of 13 one (313
of 300). Whether the stated budgets are sized well has not been looked at.

## 2026-12-14

**Found** ([`token-use-audit-2026-12-14.md`](token-use-audit-2026-12-14.md)): one lead session was
73% of the use; two thirds of its cost was re-reading a context of about 125k at every call.

**Changed:**

1. A lower floor after a compaction: the unused skills switched off, the memory index cut to short
   lines, a summary that does not say the standing rules again.
2. Rules in `lead.md` §1: a batch's end is a session's end; `make spot` before a turn ends; no turn
   ended moments before a background task does; a device walk is one script; a single replacement
   is an Edit; fewer, larger reads.

**Seen after (2026-12-15):**

1. The floor fell: a compaction now leaves about 48k, where it left 85k, and comes at about 116k,
   where it came at 166k. The mean context of a call fell from 125k to 83k, and re-reading from 67%
   of the lead's cost to 52%. It worked.
2. The rules were followed unevenly. The session was not ended at a batch's end. 243 edits were by
   a script and 7 by the Edit tool. Half the lead's calls were small reads by the shell. The lead
   made more calls an hour, 118 against 73, and the use an hour rose, not fell: a smaller context
   read more often.

## 2026-12-15

**Found** ([`token-use-audit-2026-12-15.md`](token-use-audit-2026-12-15.md)): the lead again three
quarters of the use; the context no longer the lever, the number of calls is. 910 calls, 38% of the
lead's cost, were the lead building eight slices of a plan itself.

**Changed:**

1. The lead's calls since the owner's last message are counted by the hooks, and how many only
   read: said to the lead at 150 and at each doubling, and to the owner at the turn's end
   ([`hooks.md`](../../hooks.md), "On cost"). It says and does not refuse.
2. Rules in `lead.md` §1: what is needed is fetched in one message of parallel Read calls; a plan's
   slices are built by agents.

3. Revert-red reads a comment reworded in a TypeScript or CSS file as cosmetic, as it did in Go and
   Python (`scripts/revert_red_cosmetic.py`): two such comments had failed a 15-minute check-pr,
   whose every re-run is the lead's calls too.
4. The session-start hook says when this log's last entry is a day old.

**Seen after (2026-12-16):** the lead's share fell from 75% to 31%, and its calls from 118 an hour
to 32: the night's plan (D723's four slices, the navigation's second pass) was built by agents, 19
of them, 69% of the use, where the day before the lead built eight slices itself. The whole rate
fell from 2.5M weighted tokens an hour to 1.6M. Two agents of the 19 went past their budgets (200
of 190, 187 of 180), each told to stop by the hook. The mean context of a lead's call stayed near
80k. Which of changes 1 and 2 did it cannot be told apart: the count was said at every turn's end,
and the rule was followed this once. Not explained: on 12-15 from 08:36 to 12:26 UTC the lead's
2.45M, one agent's 2.39M and the audit's 1.0M predicted two or three points of the week's
allowance, and nine were seen (66% to 75%).

## 2026-12-16

**Found:** the costliest sessions after the lead are the building agents at 170 to 195 calls each,
every one at a peak context of 115k or so: an agent's cost is its calls too. The hook's file counts
the lead's calls since the owner's last message only, so the share of calls that only read is not
kept over a day.

**Changed:** nothing.

**Seen after (2026-12-17):** the period's three agents were read-only research, at 14 to 39 calls
against budgets of 60, so agents were 6% of the use. The lead did the batch's last duplication
checks, the check-pr fixes, vite and the Trakt filing itself, and the whole rate fell to 0.7M an
hour. The lead's 26 compactions in 25 hours are the next cost to watch: each re-reads the summary
and the files it names.

## 2026-12-17

**Found:** a lead working alone for a day costs less than a day of building agents, as 12-16 did,
but compacts about once an hour at a mean context of 80k.

**Changed:** nothing.

**Seen after (2026-12-18):** the D740 batch's building agents came back, and the rate rose to
2.1M an hour, the agents 68% of it. The lead's compactions fell a little, to 24 in 25.5 hours.

## 2026-12-18

**Found:** 9 of 22 agents ran past the call budget their brief stated. The worst were slice 6's
(430 against 250) and slice 5's (402 against 150). The hook warns at four fifths of the budget and
says to stop past it, but a building agent carries on to finish its slice. So the budgets the lead
writes are below what a slice of D740 costs, and the overrun is not the agents' waste: each sat at
a peak context of 116k, as every agent does.

**Changed:** nothing. A slice's brief should state a budget near what slices 4 to 7 took (about
250 to 430 calls), so that the warning means something.

**Seen after (2026-12-19):** the budgets were written near what a slice costs (300 to 450 for
slices 10 to 13), and 1 agent of 21 ran past its budget (159 against 150), against 9 of 22 the day
before. The rate fell to 1.4M an hour.

## 2026-12-19

**Found:** a day of building D740's last slices, then integrating the UI revamp package, cost
37.2M weighted tokens in 26 hours, the agents 76% of it. The lead made 745 calls at a peak context
of 117k and compacted 11 times, fewer than any day measured; the integration was the lead's alone,
reading a package of fourteen files and writing four decisions and a plan.

**Changed:** nothing.

**Seen after (2026-12-20):** the rate rose to 4.8M an hour, the highest measured, from building
the UI revamp's slices: three agents at a time, without pause, for 15 hours. 5 of 23 agents ran past
their budget, against 1 of 21.

## 2026-12-20

**Found:** 71.3M weighted tokens in 15 hours, 73% of them the agents'. Two causes stand out.
- **Budgets written too low.** Three of the five overruns were budgets written below what a slice
  costs: part C took 322 against 150, and parts A and B 437 and 496 against 260. The 12-18 lesson
  (budgets of 300 to 450) was not applied to them.
- **Slices built twice.** Slice 3 and slice 6 were each built by two agents. The first agent ran to
  its end with work not committed, and a fresh one read it all again to commit and continue (about
  13M between them).

The lead made 1,594 calls and compacted 28 times, more than any day since 12-15. Much of that was
cherry-picking slices onto main and fixing what failed only on main: page-size ceilings, a timed-out
test, a hover in Firefox.

**Changed:** nothing in the gates. Briefs now state budgets of 400 and more for a slice, and tell
the agent its worktree is deleted when it ends, so it commits as it goes.

**Seen after (2026-12-21):** the budgets held. No agent of 21 ran past its budget, against 5 of 23,
and no slice was built twice. The agents' cost fell from 52M to 30M.

## 2026-12-21

**Found:** 69.7M weighted tokens in 27 hours, 2.6M an hour. The lead's share was 57%, the highest
since 12-16. Its 3,246 calls are the most measured, at 120 an hour, and it compacted 60 times. The
lead's own work was:
- closing the D766 design cycle, and fixing what the gate failed on;
- walking B7 in the sandbox's browsers;
- two check-pr runs, and the audit of their verdicts;
- building the five gate proposals, which no agent may do, as agents lack gate permission.

The lead's calls run at a context near its 117k peak, so each compaction re-reads a full window.

**Changed:** nothing for tokens. The gate proposals shorten check-pr's wall time, not its tokens.

**Seen after (2026-12-22):** the lead's share fell to 36%, as agents took the builds (D780–D782),
but the day cost more: 3.6M an hour against 2.6M. Six agents of 34 ran past their budgets, against
none of 21 the day before: by 1% to 32%, the most 527 calls on a brief of 400.

## 2026-12-22

**Found:** 81.7M weighted tokens in 23 hours, 3.6M an hour, the most since 12-19. Agents took 64%:
the D780, D781 and D782 slices and the naming audit. The lead's 2,396 calls (104 an hour) and 44
compactions went to closing the night's gate (two check-pr runs, a Firefox failure diagnosed) and
writing the naming standard (D783). Six agents ran past their budgets (see "Seen after" above).

**Changed:** nothing for tokens. The rename slices of D783 run one after another, so that the Go
wire renames are not built twice in conflicting worktrees.

**Seen after (2026-12-23):** the rate fell to 3.2M an hour, but the overruns grew: nine agents
of 41 ran past their budgets, against six of 34, the most 207 calls on a brief of 150 and 163 on
one of 110.

## 2026-12-23

**Found:** 94.9M weighted tokens in 30 hours, 3.2M an hour. Agents took 58%: the last D783 naming
slices, compat v2, and the revamp's UI slices. The lead's 3,320 calls (112 an hour) and 56
compactions went to the revamp's release: the owner's device reports fixed one by one (the cast
onward, the television's Watch Together target, the subtitle over the overlay), each with a
staging deploy, and the decisions checked built against the code before the batch closed.

**Changed:** nothing for tokens. The overruns are on briefs of 110 to 150 calls, the UI slices'
finishing work; the budget a finishing brief states is set too low for what it is given.

**Seen after (2026-12-24):** the rate halved, to 1.6M an hour, and the overruns fell to one agent
of 17 (224 calls on a brief of 150), against nine of 41.

## 2026-12-24

**Found:** 36.7M weighted tokens in 22.5 hours, 1.6M an hour, the lowest since 12-16. The lead took
59%: 1,729 calls (77 an hour) and 30 compactions, on the safety page, the eight design decisions
taken with the owner one at a time (D815 to D820), and the beta tester's casting reports (D821 and
the fixes after it). Agents took 41%, most of them read-only research for the safety page; one ran
past its budget, the guest-by-link build (D816), which had two chunk ceilings to find its way under.

**Changed:** nothing for tokens. Fewer, narrower agents and decisions settled in conversation cost
less than the build days before them; the next build days will show whether the rate holds.

**Seen after (2026-12-25):** the rate did not hold: 3.8M an hour, as the build days before
12-24, once the Server/You slices were built.

## 2026-12-25

**Found:** 63.3M weighted tokens in 16.5 hours, 3.8M an hour. Agents took 62%: the Server/You
batch's slices 1 to 6a, each a build agent of 130 to 255 calls on a brief of 150 to 260; one ran
past its budget (slice 5, Libraries, 309 tool calls on 260). The lead took 38%: 2,062 calls (125 an
hour) and 34 compactions, on merging each slice with its checks, the compose files' wording, and the
gate audit's proposals F, G and the deleted test file's narrowing, built at the owner's go.

**Changed:** nothing for tokens. A build slice's cost follows its size, and the briefs' budgets
held for all but one; the lead's compactions, one in every 60 calls, are the cost to watch, as
each merge reads a slice's diff whole.

**Seen after (2026-12-26):** the rate fell to 3.0M an hour, but the lead's share rose to 56% and
its compactions to 58, again one in every 59 calls.

## 2026-12-25 to 12-26

**Found:** 72.9M weighted tokens in 24 hours, 3.0M an hour. The lead took 56%: 3,408 calls (142 an
hour, the most yet) and 58 compactions, on merging slice 6b and the D817, D818, D820, D856, D860 and
D861 builds, then the batch's `make check-pr`: three files split under 800 lines, a stale cast
test, and four revert-red tests written for wiring the agents left untested. Agents took 44%; two
ran past their budgets, D850 (471 tool calls on 300) and D861 points 4 and 5 (260 on 250).

**Changed:** nothing for tokens. The lead's calls an hour are the cost to watch: the batch's
gate failures were found only at its `make check-pr`, after the agents had finished; a build brief
that asks for each changed file's revert-red test before the agent reports would move that work
into the agent, where it is cheaper than the lead's compacted context.

**Seen after (2026-12-26):** no agent ran, so the brief's change was not tried; the period was the
lead's alone, small work at 43 calls an hour, with a compaction in every 49 calls.

## 2026-12-26

**Found:** 3.1M weighted tokens in 5.7 hours, 0.5M an hour, the lowest rate yet. No agents: the
lead's 244 calls made the setting's new label, A150, D862 built with its browser test and VQ577,
D863's web-restore plan and the file picker's placeholder, and a staging deploy. 5 compactions.

**Changed:** nothing for tokens. A morning of the lead's small, well-located changes costs a sixth
of a build day's rate; the compactions, one in every 49 calls, are still the cost to watch.

**Seen after (2026-12-27):** agents returned for the Watch Together batch, and the rate rose to
1.6M an hour; the lead's own pace stayed small work's, 56 calls an hour, with a compaction in every
59.

## 2026-12-26 to 12-27

**Found:** 41.5M weighted tokens in 25.5 hours, 1.6M an hour. Agents took 60%: fourteen, building
D867 Watch Together's parts and the batch's smaller items; five ran past their budgets (329 tool
calls on 250, 251 on 150, 194 on 150, 165 on 150, 153 on 150), each a brief of 150 for a part that
needed more. The lead took 40%: 1,426 calls (56 an hour) and 24 compactions, on merging the parts,
D869 and D870 from the owner's staging walks, the fix for a notice lost while Play held history
entries, the staging walks themselves, and the batch's `make check-pr`, which found one revert-red
gap (the lead's own refactor) and one recurrence of F16.

**Changed:** nothing for tokens. The overruns were briefs that gave a part the default 150 calls;
a brief's budget sized to the part, as the 200 to 300 ones were, held. The batch's `make check-pr`
found nothing an agent had left, unlike 12-25's.

**Seen after (2026-12-28):** the lead built the next batch itself and the agents' share fell to
13%, with none over its budget; the lead's own pace nearly tripled, to 155 calls an hour, with a
compaction in every 57.

## 2026-12-27

**Found:** 37.1M weighted tokens in 16.5 hours, 2.2M an hour. The lead took 87%: 2,565 calls and
45 compactions, building D874 §1–§9 and D872 §6 itself, then the overnight walks of Take over and
casting on the Pixel, the desktop and the Chromecast, with the fixes they found and two
`make check-pr` runs. Thirteen agents, all read-only diagnoses and surveys, took 13%, none past its
budget (the most, 89 calls of 120).

**Changed:** nothing for tokens. A device walk is many small calls, each one script and a read of
its state, so the lead's rate of calls is high while its cost a call stays low; agents briefed for
a read-only diagnosis with a budget of 50 to 120 kept within it.

**Seen after (2026-12-28):** the lead's pace fell to 39 calls an hour, on design review and a
feature's core rather than device walks, and the rate to 0.7M an hour; agents kept within their
budgets again.

## 2026-12-28

**Found:** 7.2M weighted tokens in 10.3 hours, 0.7M an hour. The lead took 80%: 403 calls and 9
compactions, checking the Local devices design package, writing its corrections and D875, then
building its gate change and D875's §7 items 2 and 6 to 9. Four agents took 20%, none past its
budget (the most, 56 calls of 150): two read-only checks of the design package's claims, and two
building D875 parts.

**Changed:** nothing for tokens. The compactions, one in every 45 calls, are the cost to watch:
each came in a stretch of building one item across the core, the SDK and the web, where every
file read stays in the context until the item is committed.

**Seen after (2026-12-29):** the compactions went from one in 45 calls to one in 63, though the
lead's pace more than doubled, to 89 calls an hour, on device walks again; the rate rose to 1.6M an
hour with it.

## 2026-12-29

**Found:** 34.0M weighted tokens in 21 hours, 1.6M an hour. The lead took 66%: 1,877 calls and 30
compactions, on the overnight torture walks of Local devices and Watch Together on the Pixel, the
stick and the Chromecast, the fixes they found (D878, D879, the stale Local devices list), the
README screenshots, check-pr's patch-id fallback and D880. Six agents took 34%, none past its budget;
one, building D875's web side, took 22% alone, 599 tool calls of its 600.

**Changed:** nothing for tokens. The agent that used its whole budget had been given a large one
for a large build, and kept within it; a build that size is better split in two briefs, each with
its own worktree, so neither carries the other's reads.

**Seen after (2026-12-30):** not followed. The file picker's slices went to agents one slice a
brief, and seven of 24 agents passed their budgets (below).

## 2026-12-30

**Found:** 59.3M weighted tokens in 17.25 hours, 3.4M an hour, twice the day before. Agents took
77%: 24 of them, building the file picker's slices 1 to 9 through the owner's night, plus the two
independent audits. Seven passed their budgets: slice 6's first build 553 tool calls of 300, slice
5's 429 of 220, slice 2b's 307 of 250, and four by under 10%; none passed twice its first budget.
Every agent ran near the context ceiling (peak 114k to 117k). The lead took 23%, 1,157 calls, mostly
reviewing, cherry-picking and fixing what the agents' commits left for the turn's gate (a view's
effect, a stale citation, an unused export).

**Changed:** nothing in the gates. The over-runs were in the slices whose plan section spans the
node, the core and the web (5 and 6); those are the briefs to split by side next time, each side
its own agent and budget, so no agent carries another side's reads, as the 12-29 entry said and
this period did not do.

**Seen after (2026-12-31):** not followed. No brief this period spanned the node, the core and the
web together, but the restore build was still given as two large briefs and both passed.

## 2026-12-31

**Found:** 54.9M weighted tokens in 28 hours, 2.0M an hour, the lowest rate since 12-29. Agents took
72%: 28 of them, building D887, D888, the D891 restore (server and web halves), the client audit's
waves 1 to 3 (D895) and the API and remote-access audits. Seven passed their budgets: the web
restore page's 342 of 200 and a server fix's 294 of 150 most; the rest by under 50%. Every agent ran
near the context ceiling (peak 113k to 117k). The lead took 28%, 1,369 calls and 21 compactions,
mostly cherry-picking, the turn's gate, and the night's audits and report.

**Changed:** nothing in the gates. The worst over-runs were the web restore page and a Go server fix;
why they ran over was not looked into this period. Wave 4's briefs (launched at 04:00) give the large
port 400 calls and the small items 120.

**Seen after (2027-01-01):** wave 4's large port used 111 of its 400 calls. The over-runs moved to
D905: §1 to §3, one brief over the core and the web together, took 451 of 300, and §4 and §5 205 of
150; the split by side the 12-29 entry asked for was again not made.

## 2027-01-01

**Found:** 52.2M weighted tokens in 22 hours, 2.4M an hour. The lead took 45%, more than on any day
since 12-28: 1,884 calls and 34 compactions, on the owner's D905 and D906 device testing (Chromecast
language switching, boost, the overlay's buttons), the v0.14.0 release, the night's torture walks and
the nightly CI diagnosis. Agents took 55%, 22 of them; three passed their budgets (451/300, 259/250,
205/150). Every agent ran near the context ceiling (peak 112k to 117k).

**Changed:** nothing in the gates. The lead's share rose with device testing alongside the owner, which
an agent cannot do; the D905 over-run is the same brief-spanning-sides case as before.

**Seen after (2027-01-02):** no agent passed its budget, 0 of 28, the first such period since the
budgets were counted. The largest, D911's build, used 120 of 200. D920's core and web half is
again one brief over both sides (400 calls, 115 used when this was written), so the split by side
is still not made; this time it has not run over.

## 2027-01-02

**Found:** 47.7M weighted tokens in 28.25 hours (01-01 02:15 to 01-02 06:30), 1.7M an hour, the
lowest rate since 12-28. The lead took 70%: 2,482 calls, 88 an hour, and 48 compactions, the most in
a period. It spent them on D907 to D920's reviews and merges, the first technical sweep (D918) and
its report, the v0.15.2 release, the filing report (D919), and building Connect's half of D920
itself. Agents took 30%, 28 of them, all within their budgets. Every long agent ran near the context
ceiling (peak 113k to 118k); seven ran on Sonnet.

**Changed:** nothing in the gates. Nearly twice as many compactions for the same number of calls
means the lead's context filled faster. Its own work was larger files: the sweep's report, Connect's
queue and its lint round. Building Connect's half in the lead, not in an agent, was a choice: that
repository has no worktree gate of its own.

**Seen after:** to be written.

## Held back, to weigh against what is seen

- A refusal of `sed -n` and `cat` in the shell, or a tool of its own for small reads (the owner,
  2026-12-15, "just spitballing"): not built; a week of counts first.
- Cheaper models for mechanical builds (the 12-14 audit's idea 7): not tried.
