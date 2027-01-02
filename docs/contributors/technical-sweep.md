> **ABOUTME:** The technical sweep (D918): the procedure run when the owner says "do a technical sweep",
> to find technical debt and bad architecture by the kinds debt-kinds.md catalogues, and the ledger of
> every sweep run and every finding still open.

# The technical sweep

The owner, 2027-01-01: "a plan that allows me to say from time to time: do a technical sweep of the
project, and then we use our built-up expertise to make sure the project has healthy foundations."
The built-up expertise is [debt-kinds.md](debt-kinds.md); this is how it is used, and where each
sweep leaves what it found.

**The reminder.** The first gate run of each UTC day in the main checkout says the sweep is owed
(`scripts/gate_audit.py`, `remind_sweep`), and the Stop hook says it at the turn's end. The owner
orders a sweep; the reminder does not. On it, tell the owner it is owed and when the ledger's last
sweep ran, once, in the turn's report.

## The procedure

Each step's output goes into the sweep's report, `design/research/sweep-<date>.md`.

1. **Re-check what is open.** Every open finding in the ledger below, and every code-debt.md row:
   is it still true, fixed, or grown? A fixed one leaves, with the commit that fixed it named by
   subject. Read the [look-alike watch list](look-alike-watch-list.md) and D229 §2 before reporting
   any duplicate.
2. **Count.** `python3 scripts/sweep_counts.py --since <the last sweep's commit>`. Each count beside
   the last sweep's: a rise is a finding; a fall, a case closed. The counts file is rewritten at the
   end (step 9).
3. **Hot spots.** The same run lists the fix and refactor commits since the last sweep, by area and
   by the kind their `Debt-Kind:` trailers name. The three areas with most fixes are read first in
   step 5; a kind with most fixes is the one whose holder (question, count or gate) most needs to
   climb.
4. **Traces.** For each flow: the Home page's load, a playback's start, a cast's start and a Watch
   Together join, trace the requests and messages in order with their bytes, on staging, from a
   cold cache (K9, K10, K22). Compare with the last sweep's trace. An idle page is watched for a
   minute for what it asks while no one acts.
5. **Readers.** One agent per layer (the core and store; the node; the web's packages; the web's
   apps), each briefed with debt-kinds.md and its layer's `doc.go`s or READMEs, reading for every
   card's **Finds it** question. Each finding says its kind, its place (file and line), whether it is
   **proven** (shown by the code or a run) or **suspected**, and whether it is **[M]**echanical (a
   count or a gate could find it) or **[I]**n judgement. Each reader also lists what it checked and
   found fine, and what it did not look at.
6. **Hindsight.** One fresh agent, not briefed with the readers' findings, reads the area with most
   churn (step 3) and answers: knowing what it does now, how would it be built from nothing, and
   where does the code depart from that? (K13, K15.)
7. **Verify.** Each finding a reader rates high is re-checked by someone who did not find it,
   against the code, not the finder's words. A finding that does not survive is dropped and its
   reader's method noted.
8. **Sort.** Each surviving finding becomes one of:
   - a small fix, made in the sweep, with its `Debt-Kind:` trailer;
   - a code-debt.md row, tagged with its kind;
   - a proposal to the owner (a decision, or a gate: a kind's climb up its ratchet).

   A new kind becomes a card in debt-kinds.md; a new case goes under its card's **Cases**. A closed
   finding names the check that fails if it returns, or why none can exist (A130).

9. **Ledger.** Add the sweep's row below, rewrite its open findings, and keep the counts:
   `python3 scripts/sweep_counts.py --write`.

The methods that found the most in the earlier audits, and so the ones kept above: reading per
layer and per principle, hindsight against a greenfield design, tracing one screen's requests,
measuring, counting with grep, and having a finding verified by someone else.

## The ledger

| Date       | Report                                                     | Base                                                                                                                          | Findings | Open |
| ---------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | -------: | ---: |
| 2027-01-01 | [sweep-2027-01-01.md](design/research/sweep-2027-01-01.md) | "build(gates): the technical sweep: a catalogue of debt kinds, its counts, a daily reminder and the Debt-Kind trailer (D918)" |       27 |   26 |

### Open findings

From the sweep of 2027-01-01, by its report's ids. Proposed to the owner: H1 and H2 (a cast's and a
seat's owners), M1 (cast policy in one place), M5 (the connection's lifetime out of the views), M6
and M7 (K28: the storage gate and the views lint to match what they guard), M8 (a gate on readers
marked to go after a release), M14 (one end for a cast). Open until a batch takes them: M2–M4,
M9–M13, L2–L11. Closed: L1, by "fix(identify): the filing report draws its files as a tree with their
facts and sidecars, within its bound (D919)".
