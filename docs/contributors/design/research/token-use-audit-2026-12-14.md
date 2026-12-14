# Where a day's tokens went, 2026-12-13 to 12-14

The owner, 2026-12-14: "We used 20% of my token budget yesterday. I want an audit of where they were
used, and ideas for how to conserve." This is that audit. Its numbers are from
`python3 scripts/token_usage.py --since 2026-12-13` and from the lead session's transcript, read by a
script, for 2026-12-13 00:00 UTC to 2026-12-14 11:00 UTC. The rules it led to are in
[`lead.md`](../../lead.md) §1.

## What was spent

- 15 sessions made 3,740 model calls, about 68M weighted tokens (one uncached input token is 1, a
  cache write 1.25, a cache read 0.1, an output token 5).
- The lead's one session was 73% of it: 2,546 calls. About 71% of the lead's cost fell on 12-13.
- 14 agents, all Opus, were 27%: between 65 and 129 calls each. Three passed their call budget
  (148 of 130, 161 of 150, 183 of 150).

The ledger's dollar figure is not a price: it holds none for the lead's model and counts it at a
placeholder rate.

## What the lead's cost is made of

| Part | Share |
| --- | --- |
| Re-reading the context at every call (cache reads) | 67% |
| Writing the context to the cache, mostly after a compaction | 16% |
| Output: what the lead writes, its scripts among it | 17% |

The context was compacted 45 times in the period. A compaction left about 85k tokens (67k to 112k),
and the context grew back to 166k, where it is compacted without being asked, in about 57 calls. So
the average call re-read about 125k, and 58% of the cost fell on calls above 120k. `lead.md` already
said "a fresh session per phase … never a day on one context"; this session ran for days.

What is loaded again after each compaction, as far as the transcript shows it (characters over four):
the listing of skills, about 10k tokens as the transcript stores it, of which the fifteen synced from the owner's account, never used here, are about 2.9k by Claude Code's own count (the owner's `/plugin` list, 2026-12-14); the files
read last, about 9k; the summary, about 6k, a long part of it the standing rules said again; the
project's instructions, about 5k; the memory index, about 3k.

## What the calls did

| Kind of call | Calls | Share of the lead's cost |
| --- | --- | --- |
| Reading code and logs, a slice at a time | 852 | 33% |
| Edits made by a script | 367 | 15% |
| A turn's end or a report | 378 | 13% |
| Staging and device walks | 293 | 11% |
| Git other than a commit | 207 | 9% |
| Gate runs | 195 | 8.5% |
| Test runs | 102 | 4.6% |
| Commits | 69 | 2.8% |

Work was taken up again 199 times because a background task finished, and 102 times because the
Stop hook's gate failed at a turn's end. Each is at least one or two calls at the full context.

## Ideas, the largest first

The savings are estimates, none measured.

1. **A lower floor after a compaction.** Every call pays for it. Unused skills switched off (the owner's `/plugin` list; about 3k), a memory index of short lines, and a summary that does not say the standing
   rules again would take about 10k off it: perhaps 8% of the lead's cost.
2. **A fresh session at a batch's end**, as `lead.md` already says, rather than compaction after
   compaction.
3. **Fewer, larger reads.** A function or a file read once, not in five slices; a wide search given
   to an Explore agent on a cheap model, which returns its conclusion alone.
4. **No turn ended into a red gate.** `make spot` before the turn's last word, and no scratch edit
   left in the tree. A hook could refuse the turn's end sooner and more cheaply; that is a gate
   change.
5. **No turn ended moments before a background task finishes.** The wake-up reads the whole context
   to learn one line.
6. **A device walk is one script that prints its verdict**, not a probe at each step.
7. **Cheaper models for mechanical work**: Sonnet for a build with a clear brief, as `lead.md` §2
   says; all 14 agents here were Opus. What it costs in quality wants a trial.
8. **The Edit tool for a single replacement.** About 30% of the lead's output was script text.
