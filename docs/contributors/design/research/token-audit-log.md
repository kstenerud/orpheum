# The daily token audit: what was changed, and what was seen after

The owner, 2026-12-15: "Let's for the next while do a daily token audit, keeping a document that
lists the changes we made, and the observations that followed those changes. That way we can narrow
down towards an optimum." This is that document. An entry is one day's: what the measurement found,
what was changed because of it, and, written the day after, what the next measurement showed of
each change. A change that showed nothing is said so and taken out or kept with its reason.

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

The first period's work was uneven, 71% of it on 12-13, so its rate understates a working day's.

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

**Seen after (2026-12-16):** to be written.

## Held back, to weigh against what is seen

- A refusal of `sed -n` and `cat` in the shell, or a tool of its own for small reads (the owner,
  2026-12-15, "just spitballing"): not built; a week of counts first.
- Cheaper models for mechanical builds (the 12-14 audit's idea 7): not tried.
- Revert-red reads a comment-only change to a TypeScript or CSS file as a change no test covers
  (`scripts/revert_red_cosmetic.py` knows Go and Python alone): it failed a 15-minute check-pr on
  2026-12-15 for two comments. Proposed to the owner, a gate change.
