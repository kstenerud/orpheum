# Standing orders (the owner's; kept current by the lead, read at every prompt)

1. **Done, and in the plan file** (navigation-and-widgets-answers-2026-10-27.md), each batch under its
   own heading: the process review and the batches from 10-27 to 11-06.
2. **Production** runs v0.8.44 (the owner, 2026-12-14), realm `karls`, at D390's names; how it is
   released and deployed is docs/contributors/lead.md §9.
   **Owed by the owner:** VQ85, 88, 91, 93, 96, 97, 102(2), 115, 120, 194, the 11-01
   batch's (VQ195–198, 200, 204, 206, 207, 215, 220, 221, 225, 226, 230, 231); VQ81's disk case; D368's loudness on
   stepping down; the plan file's "From the production deploy" open items.
   **Not ordered:** AirPlay's spike (airplay.md), which the owner schedules; exact cut times for a
   re-timed copy (the owner, 2026-11-04).
   **Queued for the owner to order later:** the rest of the plan file and inventory-2026-10-27.md.
   **Superseded (owner 2026-10-30, D385):** a receiver taking control back ends the cast and goes home; the sender plays on.
   **Closed:** the 12-11, 12-12 and 12-13 batches and D671's and D675's builds (the plan file's "The
   order of what is left"), released from v0.8.40 on. Left of them, not ordered: a paused guest's
   interval reports, the owner's to decide; VQ491, open. The lost-playback walk was skipped (the
   owner, 2026-12-11).
   **Closed (the owner, 2026-12-14):** the 12-14 batch: woven fields built as a record only (D721),
   the staging walks noted under each VQ entry, the `send_field` comparison (no setting), the
   runbook (`/yoloai/files/owner-runbook-2026-12-14.md`). `make check-pr` passed at its last code
   commit. Carried to the next batch: the list of the films the look found (the plan file's "Next
   batch: the films the look at fields found"). Deferred: VQ81's disk case; the runbook's checks,
   which wait for the owner's time. Closed unwalked: VQ90, VQ118.
3. **Now (the owner, 2026-12-19):** the UI revamp. Follow the plan
   `docs/contributors/design/plans/ui-revamp-2026-12-19.md` and its PLAYBOOK
   (`docs/contributors/design/research/ui-revamp-2026-12-19/PLAYBOOK.md`); D752–D755 are its
   decisions. Slices 0–7 are on main; left is Stage F, the impeccable passes and the look over the
   whole revamp, then the owner's inspection (go given 2026-12-21). The walks owed from the D740 batch
   (the desktop re-walk, VQ503) wait: the revamp will likely change what they test (the owner).
   **After it and its release:** D771's build, one play session per controlling device (the owner,
   2026-12-21). Then new work on the owner's word (Diagnostics, D341, D345, the queued items), and
   code-fixing batches from docs/contributors/code-debt.md when the owner schedules one.

**Batching (owner 2026-10-27):** a bug found mid-batch that seriously hurts using the app is folded into the
current batch; any other bug or request is filed under "Next batch" in the plan file (with its evidence),
not started.

Velocity is a resource (principles §25): 30 s cadence, 5 min only when the protection is worth it, one
comprehensive run per batch. Poor code is a recurring tax (§26): an improvement spotted is fixed if small
and in code being changed, else recorded in code-debt.md, never dropped. Finish what is asked before
proposing side work; propose, don't start. Small, well-located changes the lead makes itself; agents get
briefs naming files and mechanism (memory agent-step-count).

**Before a VQ item, or saying a check waits on a device or the owner:** read the table "Devices for
testing: who can drive what" in `../orpheum-ops/machines.md`, and keep it current (the owner, 2026-12-03).
