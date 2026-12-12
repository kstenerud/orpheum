# Standing orders (the owner's; kept current by the lead, read at every prompt)

1. **Done 2026-10-27:** the process review (all of sets 1–3, F12, F1; F11a dropped).
2. **Done:** the 10-27 to 11-05 batches, each in the plan file
   (navigation-and-widgets-answers-2026-10-27.md) under its own heading; the 11-05 batch is deployed
   to nas.example (2026-11-04). Production runs connect-production-9cbe6f0-d35c68e1 at D390's names, realm
   `karls`. Owed by the owner: VQ85, 87, 88, 90, 91, 93, 96, 97, 102(2), 115, 118, 120, 194, the 11-01
   batch's (VQ195–201, 204–207, 215, 220, 221, 225, 226, 230, 231); VQ81's disk case; D368's loudness on
   stepping down; the plan file's "From the production deploy" open items. Deploy: `ssh prod-nas`,
   `make deploy DIR=/srv/orpheum`.
   **The 11-06 batch (owner 2026-11-04, "yes that sounds good"):** the plan file's "The 11-06 batch": playback holds up (a film's first
   seconds, a run's last chunk, Firefox on a Mac, file 5667, SWAG starts and stalls) and (the owner,
   2026-11-04) the UI audit's research only: clicks to each piece of information, where focus lands,
   the controls' layout, from experts, studies and competitors. The UI revamp is the next batch.
   AirPlay is recorded in airplay.md; the owner schedules its spike. End: one check-pr, the owner's
   go, nas.example. Exact cut times for a re-timed copy: not this batch (the owner, 2026-11-04).
   **Queued for the owner to order later:** the rest of the plan file and inventory-2026-10-27.md.
   **Superseded (owner 2026-10-30, D385):** a receiver taking control back ends the cast and goes home; the sender plays on.
   **The 12-11, 12-12 and 12-13 batches (owner 2026-12-10, "Schedule them and allocate to batches in
   whatever way makes the most sense"):** the plan file's section of that name: 12-11 watches, scanning's
   leftovers and D670's edges; then D671's build (owner 2026-12-10); 12-12 casting's and the playback session's leftovers; 12-13 the node's
   picture. Production runs v0.8.41 (the owner, 2026-12-12). The 12-11 batch and D672–D674 are on main.
   **The owner's go for the rest (2026-12-11):** D671's build with the Cast receiver research beside it,
   then D675's build, then 12-12, then 12-13 (the plan file's "The order of what is left"); one full
   check-pr and one release when all four are done, and none before.
3. **Only then:** new work (Diagnostics, D341, D345, the queued items), and code-fixing batches from
   docs/contributors/code-debt.md when the owner schedules one.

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
