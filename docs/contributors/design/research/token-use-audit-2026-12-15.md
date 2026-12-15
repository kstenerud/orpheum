# Where a day's tokens went, 2026-12-14 to 12-15

The owner, 2026-12-15: "give me a breakdown of what used up the tokens over the past day after we did
our last token audit and fixes. We ended up using up another 20% of my weekly budget." This is that
breakdown, for 2026-12-14 11:00 UTC, where [the audit before it](token-use-audit-2026-12-14.md) ends,
to 2026-12-15 08:00 UTC. Its numbers are from `python3 scripts/token_usage.py --since 2026-12-14T11:00`
and from the lead session's transcript, read by a script. What it led to is in
[`lead.md`](../../lead.md) §1.

## What was spent

- 19 sessions made 3,788 model calls, about 53M weighted tokens (one uncached input token is 1, a
  cache write 1.25, a cache read 0.1, an output token 5).
- The lead's one session was 75% of it: 2,485 calls, 37.6M.
- 13 agents were 22%. One passed its call budget (313 of 300).

## What the lead's cost is made of

| Part | Share |
| --- | --- |
| Re-reading the context at every call (cache reads) | 52% |
| Writing the context to the cache, mostly after a compaction | 25% |
| Output: what the lead writes, its shell commands among it | 22% |

The context was compacted 74 times: at about 116k, back to about 48k, every 34 calls or so. The mean
call re-read 83k, where the audit before found 125k: the lower floor it asked for is there. The
compactions themselves were about 12% of the lead's cost. So a fresh session saves little now; what
is left to cut is the number of calls.

## What the calls did

- 1,279 calls, 49%, were small reads by the shell: a `grep`, a `sed -n`, a `git diff` of one file.
- 243 calls, 12.5% of the cost, were edits made by a script, against 7 by the Edit tool.
- About 70% of what the lead wrote was the text of shell commands.
- A shell command that batched several reads had its output cut at about 2 KB three times, and each
  was read again.

| Stretch (UTC) | Calls | Share of the lead's cost | What it was |
| --- | --- | --- | --- |
| 12-14 15:11 to 17:40 | 455 | 18% | not read back for what it was |
| 12-14 19:31 to 12-15 03:23 | 910 | 38% | slices 5 to 12 of the navigation, built by the lead itself |
| 12-15 03:23 to 08:00 | 497 | 20% | the look's design cycle, its build and the round's end |

## What follows

The rules of the audit before were written on 12-14 and the same session then made half its calls
as small reads. The owner, 2026-12-15: "Anything written as a rule is no guarantee that an LLM will
follow it. The only guarantees are what we enforce mechanically. But those mechanical enforcements
have to be built with care."

1. **The lead's calls are counted** since the owner's last message, and how many only read. The lead
   is told at 150 and at each doubling after (the owner: "let's just use the backoff algorithm for
   now"; a night's work of a thousand calls is told three times), and the owner in one line at the
   end of a turn that passed 150. It never refuses. A week of counts says whether a refusal, or a
   tool of its own for small reads, is worth building.
2. **Reads go in one message of parallel Read calls**, each with its offset and limit.
3. **A plan's slices are built by agents**, the lead reading reports: the 910-call stretch was the
   lead building eight slices in its own context.
4. **A single replacement is an Edit**, as the audit before said and the lead did not do.
