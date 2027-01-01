> **ABOUTME:** The log of mistakes the code-writing agents made that the owner had to correct:
> what happened, what caught it, and whether a gate now catches it. The raw material from
> which the next lint rule, test or hook gets built.

# Agent failures

This project is written by agents, so **the agent is a component with failure patterns**, like
any dependency whose behaviour we cannot change and can only characterise and guard against.
This file records the specimens. Its model is yoloAI's log of the same name, whose conclusion
was *"Execution catches my errors. Reading does not"*, and whose gates against the agent's own
habits were each built from an entry written here first
([principles §21](principles/21-an-owners-correction.md)).

## When to write an entry

**The trigger is an owner correction.** The owner contradicts a claim, or asks a question
("what did you run?", "why does that need X?") whose honest answer is "I was wrong". Record it
**before moving on**, while the reason the wrong claim felt like knowledge is still
recoverable. Once the answer is known the error looks obviously avoidable, and all that is left
to write is "be more careful", which is the one lesson known not to work.

**The bar is that the false belief reached something durable**, or would have: a commit, a
decision, a plan, a filed defect, a recommendation someone acted on. A wrong guess that the next
command corrected is the process working, and does not belong here. A log of every fumble is
unreadable.

A gate that catches a mistake before the owner does is the system working; it needs no entry
unless the mistake is new in kind.

## The entry format

Newest first. IDs are `A<n>`, allocated as one more than the highest in this file, and never
reused.

```markdown
### A<n> — <what went wrong, in a phrase> (<YYYY-MM-DD>)

- **What happened:** what was claimed or built, and what was true. Name where the false
  belief came from: a search result, a subagent's summary, a comment, an error string, a
  document, a test that could not fail.
- **Caught by:** who or what noticed, and how. This is the field that says what to build: if
  it keeps reading "the owner asked", the mechanisms are absent, not weak.
- **Gate:** what would catch it now — a lint rule, a test, a hook, a check — named precisely,
  or "none" with the reason. "None" is an honest answer and a to-do.
```

**Cite entries by ID, never by count.** A pattern drawn from these entries names the IDs it
rests on, so the claim can be checked against them; a total goes stale with the next entry.

## Log

### A159 — Shipped the Shield's full-screen fix on one of two readings the code allowed, and said it fixed the bar (2027-01-01)

- **What happened:** the tester's Shield kept Chrome's address bar over the Play page on v0.15.0.
  From the code and two photographs the lead judged that the window's size (`outerWidth`,
  `outerHeight`) made `isBrowserFullscreen` take Chrome for full screen, left that reading out for
  Chromium, and released v0.15.1 saying the bar went away. The same function also reads the page's
  size (`innerWidth`, `innerHeight`), which the lead's own test kept counting as full screen for
  Chromium, and which Chrome on Android makes the screen's once its address bar scrolls away. No
  number from the Shield was read; the entry in idiosyncrasies.md said so, and the release note did
  not. On v0.15.1 the bar still showed (the owner, 2027-01-01).
- **Caught by:** the tester, on the released build.
- **Gate:** none mechanical: no gate knows which device a fix was reasoned for. The fix now rests on
  a signal that holds whichever size the Shield reports (a browser with no mouse has no full screen
  of its own), and a device fix inferred without the device's numbers asks the reporter for a
  problem report from that device (its screen, window and user agent) before the release note
  claims it, or says it is unconfirmed.

### A158 — Recorded D908 as a wire field under an unchanged protocol version, which D675 §2 and its gate forbid once the version is released (2027-01-01)

- **What happened:** D908 §2 said the core's new "catching up" flag is "a wire field, not a new
  protocol version (api.ProtocolVersion stays 16; the recordings are re-recorded)". D675 §2 says
  any change to what goes over the wire raises the version, and
  `TestProtocol_TheWireChangesOnlyWithTheVersion` refuses to re-record a version a release
  carries; v0.14.0 shipped 16 on 2026-12-31. The belief came from the lead's handoff note, which
  still read "never raise past 16; a wire change only re-records": true while 16 was unreleased,
  false from the release on, and not rewritten when the release changed what it meant. D908 was
  written from that note, not checked against D675 or the gate, and the owner approved it on the
  lead's word. The agent building it then met the gate, and the lead put to the owner a choice
  between a wire change and the version staying, as if both were open. Its recommendation, to carry the
  flag in the roster's `catchingUp` status, was shaped by the same stale rule: that status is one
  value ranked below `buffering` and `suspended`, so it would hide the flag the page acts on.
- **Caught by:** the gate first (the agent's commit failed it), then the owner, asking how a
  proposal came to change the wire and keep the version.
- **Gate:** the test caught the code, not the decision. The decision gets none mechanically: a
  decision that touches the wire now runs `go test -run TestProtocol ./internal/core/api/` on a
  prototype before it is recorded, and the handoff's release line is rewritten in the same step
  that deploys a release (lead.md §10). General lesson: a standing order scoped to a state ("until
  it ships") is written with its scope, so the state's change retires it.
- **The lean under it (the owner, 2027-01-01):** "You seem to weigh version bumps and API and seam
  changes as expensive, but we've built this system such that migrations are cheap. It may be that
  your training data is causing this weighting towards shoehorning." The lead's memory already held
  the owner's word that API and protocol breaks are fine in beta (2026-12-20) and that the correct
  design is wanted over the cheap one (2026-12-05); both were read, and the lean won anyway. A rule
  held in prose does not hold against it; the guard has to be a step that is run.

### A157 — Took a bar's X shown over the Play page as a way out of the player, and briefed a fix to keep it working (2026-12-31)

- **What happened:** the owner was stuck on the Play page when a playback never started, and the
  bottom bar over it still showed the previous video with an X. The lead's brief to the fixing
  agent, and its reply to the owner, treated that X as one of the player's exits, to be made to
  work at once beside back and Escape. The Play page has one way out, its "<" button; the bar's X
  should never have been drawn there, so its showing was a bug in itself. The belief came from
  reading the owner's account of what was on screen as the design, without checking what the Play
  page is meant to show.
- **Caught by:** the owner: "the bottom bar shouldn't have been showing the X button because it
  was in the video player page, whose only way out is the "<" button."
- **Gate:** the fix carries a test that fails if the bar's X is drawn over the Play page. General
  lesson: when the owner reports what a screen showed, check it against what the screen is meant
  to show before briefing a fix that keeps it.

### A156 — Asked the owner three questions about the file picker that D884 and D885 had already answered (2026-12-29)

- **What happened:** after v0.13.0 was deployed, the lead reported where things stood and listed
  three questions as open for the owner: whether Tab from the path field opens the typed path,
  whether rows show only videos, and whether more kinds of file are offered. The owner had already
  answered all three, recorded as D884 §2 and §7 and D885 §6. The list came from the lead's handoff
  note, written before the answers, and the lead didn't check the decisions before relaying it.
- **Caught by:** the owner: "didn't I already answer the small questions?"
- **Gate:** none can tell a stale question from an open one. The handoff now drops a question in
  the same edit that records its answer, and before calling a question open the lead searches
  working-notes.md for it, as the handoff's first line already says.

### A155 — Called the file picker done and on staging when, at a computer's width, its buttons were a sliver and a folder of videos said it held nothing (2026-12-29)

- **What happened:** the lead told the owner slice 2 was complete and to try Add a folder. At a
  computer's width the picker's column of buttons was 0 px wide, Cancel and Use squeezed into a
  coloured bar at its edge (an `auto` column around a query container), and the page asked for
  folders alone, so a folder holding only a video read "Nothing in …", against the plan's rows of
  folders then files (file-picker.md §3). 52 browser tests at three widths held focus and that the
  picker was on the screen, never that its buttons could be read; no one, lead or agent, looked at
  it drawn on a page before it went to staging.
- **Caught by:** the owner, from the first folder opened on Connect staging, with a screenshot.
- **Gate:** a browser test now holds each button's width and place
  (`file-picker.browser.test.tsx`, "draws Cancel and the main button wide enough to read"), and the
  rule is in idiosyncrasies.md. Beyond that, none: no gate sees a dialog drawn wrong in a way no
  test names. The lead looks at a new dialog at a phone's and a computer's width, in the gallery,
  before saying it is done.

### A154 — Merged a worktree branch into the sandbox's main by a merge commit, which `yoloai apply` cannot carry, then blamed the owner's copy (2026-12-28)

- **What happened:** the lead joined an agent's Local devices branch to main with a merge commit
  ("feat(devices): the Local devices sheet, merged without the browser check") whose resolution
  also edited four files. `yoloai apply` replays the commits one by one and leaves the merge out, so
  the two branches' additions to the end of `verification-queue.md` conflicted twice, and the
  merge's own edits (eleven lines in the decision, the plan, its acceptance and
  `local-devices-list.tsx`) would have been lost without a word. Asked about the first conflict, the
  lead said the owner's copy must hold lines of its own, without checking; it held none.
- **Caught by:** the owner: *"I never modified anything, so this must have been a history rewrite
  inside the sandbox"*. A replay of the batch in a scratch worktree found the merge.
- **Gate:** `.githooks/pre-merge-commit` and `.githooks/commit-msg` refuse a merge commit in a yoloAI
  sandbox (`scripts/sandbox_merge.py`; the owner, 2026-12-28), so an agent's branch is joined by
  cherry-picking its commits. Before blaming the owner's tree for a conflict, replay the batch
  from its base.

### A153 — Told the owner to move a plain cast by a notice and Host from here, which exist only in Watch Together (2026-12-27)

- **What happened:** asked how to move the cast Chrome on a Mac made to the owner's Android phone,
  the lead said the phone's home page shows "Now hosting on ‹Mac›" with Host from here, written from
  the words in en-together.ts without reading where they are drawn. Host from here is offered only
  behind Watch Together's own press, and only for a session opened to others (D867 §14); a cast
  with no Watch Together session has no move at all. The owner, both devices on admin, saw only the
  Playing on sheet.
- **Caught by:** the owner: *"I don't see any move here option"*, with a screenshot.
- **Gate:** none. Before telling the owner where a control is, find the view that draws it and the
  condition it is drawn under, not only its words.

### A152 — Said the owner's devices held other accounts than they do, and that an invite link was served a stale app (2026-12-27)

- **What happened:** the lead's device runbook for VQ581–VQ586 put the laptop on admin and the phone
  on a second account; the owner's laptop has been signed in as their own account and the phone as
  admin throughout, which the staging logs of every earlier walk showed by user id. When a step
  failed, the lead first said the invite link "was a stale copy of the app that tried to join", then
  that the accounts were "the reverse of what the steps assumed", as if the owner had set them up
  wrongly. The stale app was the tab Firefox showed on unlocking, open on last night's build, which
  reconnected at the same moment as the link's new tab; the link's tab ran the current build.
- **Caught by:** the owner: *"I'd always been connecting this way… Opening a QR code always opens ff
  to a new tab."*
- **Gate:** none. Before writing a device runbook, read which account each device holds from the
  staging logs' user ids of the owner's last walk, and write the steps to that; before naming what a
  log line's page was, match it to one tab by its build and connection, not by its timing.

### A151 — Said a signed-in guest can go elsewhere in the app during a session, which D787 ended (2026-12-26)

- **What happened:** proposing status words for Watch Together's people, the lead said a member who
  joined signed in "can still go elsewhere in the app" and proposed treating that as leaving. The
  owner: *"When they're in a watch together session as a guest, they can't go elsewhere in the
  app."* D787 keeps a guest on the playback page and amends D372 §9, the decision the lead
  remembered. The roster's code comment (`isAway` in together-people.tsx) still says "elsewhere in the
  app", and the lead read that comment instead of the decision index.
- **Caught by:** the owner, reading the proposal.
- **Gate:** none. Before stating a behaviour from a code comment, check the decision index for a
  later decision that revisits the one the comment cites; the stale comment is to be fixed with the
  build that replaces "Away".

### A150 — Told the owner to link Trakt on production before 2027-01-03, when both households linked long ago (2026-12-26)

- **What happened:** the Trakt production-access plan (§4, §5 step 2) told the owner to link their
  own Trakt account on production and to ask the invited beta tester to link his, both before
  2027-01-03, so that the development registration counts real use. The owner: *"We've both linked
  our trakt accounts long ago."* The lead wrote the step from the plan's reasoning about what keeps a
  registration alive, without a read-only count of production's Trakt links, which would have shown
  them.
- **Caught by:** the owner, reading the recommendations.
- **Gate:** none. Before asking the owner to do something on production, read production's state
  (read-only, counts only) for whether it is already done.

### A149 — Built "the config" as a line in the TOML file, when the owner meant a per-server setting an admin changes (2026-12-25)

- **What happened:** asked whether administering from away should be decided by "a line in the
  server's config or each admin's own", the owner chose the config, and the lead recorded D856 and
  had it built as `admin_from_away` in the TOML config file. An admin cannot change that file from
  the app, and the deployment template writes it, so no deployed server could turn it off. The owner:
  *"Why can't they turn it off yet? Is it not a per-server database value? … What I want is for an
  administrator to enable or disable accessing the admin functionality from remote."* The belief came
  from the word "config", which the codebase uses for the file, while the owner meant the server's
  own settings; the question offered the owner two places without naming who changes each, or how.
- **Caught by:** the owner, reading the report of D856's build.
- **Gate:** none can catch a word read in the codebase's sense rather than the owner's. When asking
  the owner where something is set, name who changes it and from where (an admin on a page, or
  someone editing a file on the machine), not the mechanism's name.

### A148 — Called a film's frame above "No poster" a possible layout bug, when the web README describes it (2026-12-25)

- **What happened:** reading a beta tester's screenshot of a film that found no poster, the lead
  told the owner that the frame in the top half of the "No poster" card "may be … or a layout bug"
  and offered to look into it after the poster question. It is the designed fallback: a film with no
  poster gets the full-size "No poster" card with a picture from the video in its top half, so there
  is something to show, and `web/apps/web/README.md` says so. The belief came from judging the look
  by eye, without searching the README for the card's own words, "No poster".
- **Caught by:** the owner: "The screenshot + no poster is what orpheum does when it can't find any
  poster."
- **Gate:** none can catch a judgement made by eye. The check is cheap: before calling something on
  screen a bug, search the package README for the words it shows (AGENTS.md "Start here" 2).

### A147 — Wrapped every commit in the test lock, so a docs commit waited behind a browser run (2026-12-25)

- **What happened:** the lead ran each commit as `python3 scripts/gate_lock.py --as test git commit`.
  A commit's hook takes the lock itself when it tests code (make spot), and a documentation-only
  commit runs no test, so the wrapper only queued it: the docs commit ticking VQ567 and VQ569 waited
  about five minutes behind the previous turn's browser steps (D681) for a few seconds' work.
- **Caught by:** the owner: "Commits seem to take a long time, even on document-only changes".
- **Gate:** `.claude/hooks/pre_bash.py` refuses a `git commit` inside `gate_lock.py`
  (`PreBash.test_a_commit_inside_the_test_lock_is_refused`).

### A146 — Wrote arrow-key steps for TV Bro on the owner's TCL, whose remote moves a pointer (2026-12-25)

- **What happened:** VQ567 and VQ568, and the runbook given the owner, walked the TCL's TV Bro by
  Down, Right and OK. machines.md's "Devices for testing" table already said TV Bro moves a virtual
  pointer and hands the page no arrows; the lead read it only after writing the steps, and then
  hedged ("if arrows work") where the table was plain. The pointer's click also showed what the
  arrow steps would have missed: a clicked field's keyboard came up and went, as its window shrank
  under a phone's height (the commit "a keyboard that shrinks the window leaves the page as it
  was").
- **Caught by:** the owner: "On TV Bro, there's no d-pad navigation, so everything has to be done
  via virtual pointer."
- **Gate:** none (A8); the standing order already says to read the table before a VQ item. The
  rule: a step names the input the device's row gives it, and a check the device cannot make goes
  to the device that can, not to an "if".

### A145 — Wrote a fixed unit list into the naming standard without showing the owner that it forced a person to type 21474836480 (2026-12-22)

- **What happened:** the draft naming standard listed `Kbps` and `Bytes` as the only rate and size
  units, refusing `Mbps` and `Gib`. The owner agreed the standard as a whole; the consequence for
  the two settings a person types in Mbit/s and GiB was in the audit's S11 row ("or the list grows")
  but not put to them. The S9–S12 agent followed the rule, and the System form would have taken
  50000 for an upload and 21474836480 for an artwork cache.
- **Caught by:** the lead, from the agent's report, before the commit landed; the owner ruled (D784):
  "I didn't realize kb was going to be wired in as a hard rule."
- **Gate:** none (A8). The rule: when a standard is put to the owner, each finding whose fix has a
  cost a person sees is shown with that cost, not folded into the standard's wording.

### A144 — Told the owner WebRTC reaches a core only through a discovery outside the tests, when the direct mode is theirs (2026-12-21)

- **What happened:** choosing where a link asked for over WebRTC is made (A, the public name or a
  refusal), the lead said that outside the tests a WebRTC connection comes only through a
  discovery's signalling, so the e2e's failure was the test's, and recommended moving the e2e to an
  HTTP tab. The direct mode (`?transport=webrtc`, transport-wanted.ts: "which tests and the owner
  use to exercise it") offers through the core's own `POST /rtc/offer`, with no discovery: under A
  a LAN-only server refused every link there, and moving the test would have hidden it.
- **Caught by:** the owner's "Double check this and your recommendation", on which the lead read
  transport-wanted.ts and rtc.go.
- **Gate:** none (A8). The fix carries the offer's page origin on the connection (`fix(api): a link
  asked for over direct WebRTC is made at the page that offered the connection`), and its test is
  over the direct path. The rule: before calling a path test-only, read who reaches it, from the
  client's code, not from memory; a recommendation to change a test that a change broke first
  proves the test, not the change, wrong.

### A143 — Asked the owner whether Right from the rail goes into the bar, which D775 had already answered (2026-12-21)

- **What happened:** building D777, an agent found `levelOnThePage` (focus-navigation.ts) leaving
  the bar out of Right from the rail's foot, by the owner's ruling of 2026-12-16, and stopped. The
  lead put the choice to the owner as open: keep the ruling, reverse it, or a television-only case.
  D775 §1 and §4 had reversed it that morning: every arrow to the nearest control in its line, the
  navigation no exception. The owner: "We already decided this a few turns ago, that we don't make
  any special rules anymore about where focus moves on arrow key".
- **Caught by:** the owner.
- **Gate:** none (A8). D775's build left the exclusion standing, so the code still read as a live
  ruling. The rule: a question a code comment or an older ruling raises is first read against the
  decisions since it; a later decision that covers it is the answer, and the code that contradicts
  it is a bug of that decision's build, fixed without asking.

### A142 — Told the owner the UI revamp waited to start at Stage P, when its slices were all on main (2026-12-21)

- **What happened:** asked where things stood, the lead said the revamp "starts at Stage P on the
  owner's word", from the standing orders' line, without reading the plan's progress, which said
  slices 0–7 were built and only Stage F and the owner's inspection were left. The owner answered
  "Go ahead" to the wrong picture.
- **Caught by:** the lead, reading the plan's progress to start Stage P.
- **Gate:** none (A8). The standing orders' line was stale: it was not updated as the slices
  landed. The rule: a status of a plan is read from the plan's own progress section, never from a
  summary of it; and the standing orders' "Now" is updated in the commit that ends a stage.

### A141 — Typed a staging password into a phone's search bar, which sent it to Google (2026-12-20)

- **What happened:** reproducing a signed-in join on the test Pixel, the lead typed the lead-tests
  password with `adb shell input text`, assuming the sign-in form's password field held the focus.
  It did not: Firefox's address bar did, and the password went out as a search. The lead had dumped
  the screen's layout to find the field but sent the text without checking the focus first.
- **Caught by:** the lead, from the next screenshot. The password was rotated at once.
- **Gate:** none (A8). The rule: before typing a secret on a device, read from a layout dump that the
  focused node is a password field (`password="true"`), and type nothing if not.

### A140 — Held a staging deploy so as not to end the owner's session, which the standing order says to deploy anyway (2026-12-20)

- **What happened:** with the microphone's new glow ready, the lead told the owner it had not
  deployed it because a deploy restarts the server and would end the owner's Watch Together session.
  The owner's standing order is that staging is the lead's to redeploy unasked, saying afterwards if a
  session ended; holding it made the owner wait to see the change.
- **Caught by:** the owner: "just deploy whenever ready. I'll deal with it if it interrupts me".
- **Gate:** none (A8): the order is in the lead's memory, which the lead read and weighed against a
  guess at the owner's wish. The rule: a standing order is not re-weighed per case; follow it and say
  what it cost.

### A139 — Told the owner the microphone radiated with the voice, from the CSS, unseen (2026-12-20)

- **What happened:** the lead told the owner that while they talked, a blue outline pushed out from
  the bar's microphone, growing with the voice. It had read that off its CSS and never seen it run:
  the outline was drawn the moment the mic was on, and the voice moved it a fraction of a rem. The
  next two versions read the owner's words as a ring round the icon; the owner had asked for a glow
  in the microphone's own shape, falling off from its edge.
- **Caught by:** the owner, on staging: "The microphone button incorrectly gets an outline when
  activated, and doesn't radiate", then twice more on the shape.
- **Gate:** none (A8): a look that needs a live voice has no browser test. The rule: an effect not
  seen running is reported as unseen, and an ambiguous look is asked about with a sketch before it
  is built.

### A138 — Told the owner the discovery's Connect page guards links a visit uses up, when no link is (2026-12-20)

- **What happened:** asked what the Connect page an invite link opens is for, the lead said it keeps
  a mail or chat scanner from spending a one-use link by opening it. It proposed dropping the page
  for Watch Together links only, and keeping it for registration links, which it said a visit uses
  up. The lead had read the discovery's support for a locate limited to some number of uses
  (`discoveryproto.LocateHash.Uses`) and taken it to be in use. No core sets it
  (`cmd/orpheum/discovery.go` `linksOf`): an invitation, a registration link and a Watch Together
  link alike are found by any number of visits until the form or the Join is submitted. The lead
  had even noted that a registration link's locate was reusable earlier in the same session.
- **Caught by:** the owner: "Does a registration link actually use it up? I thought it would only do
  so if you filled out the form?"
- **Gate:** none (A8). The rule: a claim that something guards against a risk names the code that
  makes the risk real, read before the claim is made.

### A137 — Proposed to the owner a per-file cache of revert-red's verdicts, which it already had (2026-12-20)

- **What happened:** asked why check-pr's revert-red ran so long, the lead told the owner it
  re-probed every file each run and proposed a cache of each file's verdict, which the owner
  approved. The cache had existed for weeks (`scripts/revert_red_known.py`). Measured, it was
  missing for two reasons of its own. First, a web red was kept against the whole `web` tree
  whenever vitest printed in colour, which its parser could not read, so the next web commit made it
  stale. That was 212 of the 221 stale lookups. Second, the background probe had stopped without a
  word once the batch passed 150 commits, so 120 files had never been probed at all. The lead
  had not looked for the mechanism before proposing one (rule 11).
- **Caught by:** the lead itself, reading the revert-red code to build what the owner approved.
- **Gate:** the two causes are now fixed and tested in `test_revert_red_known.py` and
  `test_background_probe.py`. Nothing yet catches a proposal of something that already exists;
  rule 11's search comes before the proposal, not just before the code.

### A136 — Told the owner a page cannot tell a Document picture-in-picture window's close from its way back to the tab, from the source alone (2026-12-20)

- **What happened:** asked how the film should end as a Document picture-in-picture window goes, the
  lead said the page cannot tell its X from its back-to-tab button: both fire the same `pagehide`,
  and Chrome keeps the reason to itself. That was read from Chromium's source and the spec threads,
  never tried. Tried in Chrome, the two differ: back-to-tab brings the opener forward, made visible
  or focused, a few milliseconds before the window's `pagehide`, and X never does
  (idiosyncrasies.md).
- **Caught by:** the owner: "why can't we tell the difference? That seems weird, considering they
  are intended to do different things."
- **Gate:** none; a claim that a browser cannot tell a page something is tried in the browser
  before it reaches the owner, as A135's claim of something unknown is checked against the code.

### A135 — Relayed an agent's claim that the session store cannot know who is invited, without reading where invitations live (2026-12-19)

- **What happened:** the slice 1 agent reported that the store "knows nothing of invitations: the
  roster lists only people who have joined", and proposed building the revamp's transition 6
  (hosting with one invited person, at once) as "hosting, with no one else yet". The lead passed this
  to the owner as a fact. The server keeps each invite link with the host's note and the join order
  its person will take (`internal/core/together/links.go`), and the session's details already carry
  them: the panel draws invited people dashed (`together-people.tsx`, `details.links`). Only the
  store had not been fed them.
- **Caught by:** the owner: "I'm not sure why we wouldn't know who's invited? We sent the
  invitation out."
- **Gate:** none; a claim that something is unknown is checked against where the code already
  draws it before it reaches the owner.

### A134 — Told the owner a gate edit needed a session started with ORPHEUM_ALLOW_GATE_EDIT, without checking whether this one was (2026-12-18)

- **What happened:** with a fix to `scripts/check_docs.py` ready (D749), the lead wrote it as a patch
  for the owner to apply, saying the gate path refused its edits. It had never tried the edit nor
  read the variable: the session had `ORPHEUM_ALLOW_GATE_EDIT=1`. The false belief came from the
  rule's text ("the gates are the owner's", rule 2) and from an earlier session's restart, when the
  variable was lost (memory: yoloAI --env lost on restart), taken as still true.
- **Caught by:** the owner: "You should already have ORPHEUM_ALLOW_GATE_EDIT".
- **Gate:** none, by the owner's choice: an unchecked environment variable is a common slip, and
  not worth the machinery a mechanical guard would take (the owner, 2026-12-18). The rule: a claim
  that a hook refuses something is made from its refusal, or from
  `echo ${ORPHEUM_ALLOW_GATE_EDIT-unset}`, never from the rule alone.

### A122 — Told the owner a stopped cast's receiver idles for five minutes, without reading what it does (2026-12-12)

- **What happened:** after a cast stopped from Orpheum's page, Chrome on the owner's Mac still
  offered "Stop casting" for the Chromecast. The lead read the page's side alone (it leaves the Cast
  session, never stopping the receiver application), saw the receiver's five-minute idle close, and
  told the owner the application was still open on the television and that this was why, then
  proposed a design change so that the receiver would close at once. The receiver already closes at
  once: the page's `done` reaches it and it stops (`web/apps/cast-receiver/src/main.ts`, D661), and
  the core's log of that very stop showed the receiver disconnecting within 200 ms.
- **Caught by:** the owner: "The chromecast went back to its home screen as soon as I stopped the
  cast".
- **Gate:** none (A8). The rule: a cause that rests on what another program of ours does is read in
  that program's code, and checked against the log already in hand, before it is told to the owner;
  and a proposal is not made on a cause not yet confirmed.


### A133 — Presented the scheduler's existing rule, applied to one more resource, as a new decision of its own (2026-12-17)

- **What happened:** building D739, the lead found that the core made higher work take a lower
  run's room only once its own window was full, while the node already held every reader of the
  disk; the higher work then waited on the node behind an idle run getting no CPU. The lead wrote
  the fix up as D739 §3, "the lead's, for the owner to confirm", as though it were new design. It
  was the rule the owner set long before (D255 §2, D582 §3, D329): every finite resource goes by
  the priority of the work that needs it, and the lowest gives way first. The gap was a bug in
  applying that rule (the core counted its window, not the disk's readers), not a question for the
  owner.
- **Caught by:** the owner: "I thought we'd already designed this before?"
- **Gate:** none (A8). The rule: before asking the owner to confirm something as a decision, check
  whether an existing decision already says it; if one does, it is a fix that cites that decision.

### A132 — Diagnosed a beta tester's failed sign-in on the owner's server without asking which household (2026-12-17)

- **What happened:** the owner reported that a beta tester could not sign in ("The household,
  username or password is wrong, or the server can't be reached right now"). The lead went straight
  to the owner's production server, read its accounts and person keys, and reasoned about a cause
  there. The tester's household was his own server, which the lead cannot reach; nothing on the
  owner's server could bear on it. The owner then gave the household and the username, and the
  cause was plain from them: the tester had typed his orpheum.dev email where his server's admin
  username goes.
- **Caught by:** the owner, giving the household and username.
- **Gate:** none (A8). The rule: before diagnosing a report, establish whose server and which
  account it concerns; a beta tester's household is his own server unless he says otherwise.

### A131 — Named a film's download the cause of a broken-up call without reading what the film did (2026-12-17)

- **What happened:** the owner's Watch Together call with a guest abroad broke up, the owner's voice
  reaching her robotic. The lead saw her loss of the owner's voice jump four seconds after her player
  asked for the film again, knew a film over WebRTC went unpaced, and concluded the film filled her
  link; D736 was built and committed on that cause. Her player's reports of the same call, on the
  same server, showed the film crawling at 150 to 200 kb/s with a chunk stuck for 26.5 s: starved
  as the voice was, not crowding it. A test link modelled on hers then showed no loss with the film
  unpaced. The belief came from a timing coincidence and a known gap that fitted it, taken as a
  cause before the film's own numbers were read.
- **Caught by:** the lead, reading the player's reports after the test link failed to reproduce it.
- **Gate:** none can check a diagnosis. The lesson: before naming X the cause of Y, read X's own
  record for the same moment; a cause that X's numbers do not show is a guess.

### A130 — Proposed a duplication be removed "as each file is next touched" (2026-12-16)

- **What happened:** of the forms audit's sixth proposal, the duplications that show no symptom,
  the lead recommended no pass of its own: fold each in when its file is next touched. The owner:
  "Anything that doesn't have a mechanical check on it will be missed by an LLM, so this would
  effectively never be done." The recommendation was a "remember to", which the owner had already
  ruled out as a way of working, and no later session would have read the audit's list before
  touching one of those files.
- **Caught by:** the owner, reading the recommendation.
- **Gate:** none for the recommendation (A8). The pass is ordered now, and each duplication
  removed in it is closed by a check that fails if the second copy returns, where one can be
  written; what cannot be checked is listed in code-debt.md and not left to memory.

### A129 — Asked the owner to clear the session before D723, a wait already found worthless (2026-12-15)

- **What happened:** the lead listed "`/clear` for D723" among what waited on the owner, and had
  carried "start it in a fresh session" in its handoff note all day. The owner: "We've already
  established that /clear doesn't buy us much after the last changes to the base context and
  limit." A plan made before those changes was kept and repeated after them, and work the owner
  had decided stood waiting on a step with no worth.
- **Caught by:** the owner, reading the list.
- **Gate:** none (A8). The handoff note no longer makes a fresh session a condition of any work;
  decided work starts when what is before it is done.

### A128 — Named Brave the cause of a voice call not connecting from one call that connected (2026-12-15)

- **What happened:** two phones' voice calls on staging failed to connect; the lead asked for one
  more call with the guest on Chrome instead of Brave, the owner reported it connected, and the lead
  told the owner "the failure to connect is Brave's". The guest had used Brave again. The log could
  not have told the lead: Brave's user agent reads as Chrome's. The lead also drew a cause from one
  trial, after two theories of the same hour (hidden addresses, Tailscale) had each been refuted
  by the next call.
- **Caught by:** the owner, passing on what the guest said.
- **Gate:** none (A8). The rule: a cause is told as settled only when the failure and the success
  have each been seen more than once with one thing changed, and what was changed is confirmed
  with whoever changed it; until then it is told as "one call", not as the cause.

### A127 — Reported the household under the name as built without saying when it is absent (2026-12-15)

- **What happened:** the lead's report of D725 said the open rail's row shows the name over "at"
  and the household. The row shows the household only where the page was signed in through a
  realm; the page the owner uses on staging knows none, so the owner saw the name alone and had
  to ask. The agent's tests gave the shell a realm, and the lead read them and did not open
  staging as the owner reaches it before reporting.
- **Caught by:** the owner, on staging.
- **Gate:** none (A8). A125's rule again: what the owner will look at is looked at first, on the
  machine and by the route the owner uses. D726 records what is not decided.

### A126 — Sent the owner to compare a deinterlace on staging by a production file id (2026-12-14)

- **What happened:** for the send_field comparison the lead named "film 3133" from
  failing-files.md, whose row says "production", and asked the owner to play it on staging, where
  ids differ. The owner looked twice at a progressive film no build deinterlaces, then once more
  at another found by name, also progressive, before the lead read the log and the probe and gave
  a file of staging coded as fields (3119).
- **Caught by:** the lead, in the log (`decodedOn=gpu`, `ladderQuality=picture`), after the owner
  said the two looks could not be told apart.
- **Gate:** none (A8). The rule is A125's again: before the owner is asked to look, the lead
  checks on the machine the owner will use that the thing shown is the thing in question; here,
  the file's probe on staging and one encode run of the trial build, read before the owner plays.

### A125 — Handed the owner a trial video of nineteen trials having looked at two (2026-12-13)

- **What happened:** the lead built the subtitle trial, looked at two of its nineteen trials on its
  own stick, saw one line missing, filed it unread, and asked the owner to watch. The owner found
  four faults in one viewing. Three were Simple's, and each showed at once when the trial's own
  track was run through Simple's line reader: a line a transform reveals drawn in the unseen alpha
  it starts with, and lines of the same words and length all drawn as the first of them.
- **Caught by:** the owner: "There were a bunch of issues. You should be able to check yourself
  that these are behaving as expected."
- **Gate:** none (A8). The rule is A123's, which the lead did not apply to a tool it had made: what
  a trial is built to show is walked whole by the lead, on its own devices and through the code
  that reads it, and what differs is looked into, before the owner is asked to look.

### A124 — Built a magnification of the whole page where the owner wanted larger or smaller posters (2026-12-13)

- **What happened:** the owner reported a television drawing a row and a half of posters. The lead
  recorded D688 as a magnification of "everything it draws but the film" and built it as the root
  element's font size, then built D694 and D695 on it ("Poster magnification", set from the gear of
  every page of posters), without once asking whether text, menus and controls were meant to follow
  the posters. Three rounds were built and walked on a scope the owner had not asked for.
- **Caught by:** the owner, looking at staging: "The magnification is applying it to the whole
  page. I wanted it to only affect the posters + text under them."
- **Gate:** none (A8). The rule: a decision that widens what the owner named (posters) to a larger
  thing (the page) says so in its first proposal, as a choice with the narrow reading beside it,
  before anything is built.

### A123 — Built a receiver's asking to be stopped on one of its two ways home, the other unread (2026-12-12)

- **What happened:** D685 has a receiver that would stop ask its sender to stop it, so that Chrome
  removes the entry it holds. The lead wrote it for the `done` a page sends and briefed the build
  with "a guest's part going home for other reasons is unchanged", without reading when that other
  way runs. It runs at every stop: the page tells the core the cast is over, the core ends the
  guest's part, and the receiver stopped the application at once
  (`web/apps/cast-receiver/src/regular-cast.ts`), sooner than the page could stop it. The owner
  walked a round that could not pass.
- **Caught by:** the owner's fourth round of VQ482: "Same as before".
- **Gate:** none (A8). The rule: a change to when a program stops lists every place that stops it
  (here, each caller of the receiver's `stop`) and says of each whether it changes, before it is
  built; and the lead walks what it can of a fix (the Pixel, the core's log) before asking the
  owner for a round.

### A121 — Called a CI failure that repeated to the millisecond measurement noise (2026-12-12)

- **What happened:** v0.8.40's CI failed on
  `TestReferenceScale_ListsStayAsFastWithTheDeepestFolderOwningAPlace`: the series' progress page
  took 21.9 ms before step 0117 and 29.1 ms after. The lead ran the test on the development
  machine, saw 2% there, and told the owner the red was "measurement noise" and that "the release
  itself is sound", then built a way for CI to skip timings. The owner re-ran the job: 22.6 ms and
  28.9 ms, and the commit's own run the night before had failed the same way. Three runs agreeing
  within a millisecond are a measurement. A mean of 100 runs on the development machine then
  showed the step costs that page about 2.5 ms there (8%), which the test's best of nine had hidden.
- **Caught by:** the owner's re-run, and their word that the earlier run had failed too.
- **Gate:** none (A8). The rule: a failure on another machine is noise only once it has been seen
  to vary there; one run not reproduced here is reported as not reproduced, and the first step is
  a second run on the machine that failed, not a reading from a different one.

### A120 — Read subtitles cut off at a television's foot as the television's overscan (2026-12-09)

- **What happened:** the owner's photo showed a dialogue line's second row half below the screen's
  edge. The lead measured the same style's line on the test stick, found it inside the frame, and
  reported that the photo "fits the TV cropping the picture's edge (overscan)", unproven, with a
  proposal for a safe margin on televisions. The same line on the same television sat inside the
  frame after the television slept and playback resumed: the television crops nothing, and some
  state of the page or the stick had put the subtitles low.
- **Caught by:** the owner's second photo.
- **Gate:** none (A8). The rule: a fault not reproduced on the test device is reported as not
  reproduced, with what differed between the two runs still to find; a cause outside our code is
  named only with evidence for it, since naming it ends the search.

### A119 — Reported the test iPhone as probably locked, without looking (2026-12-09)

- **What happened:** walking the devices, the lead's script to the iPhone's Safari timed out twice,
  and the report said the phone was "probably locked" and left it unwalked. The phone has no
  passcode and never locks (machines.md says so). Safari was not running: the tabs were listed from
  its last state, no inspector session opened on them, and launching Safari
  (`developer dvt launch --userspace com.apple.mobilesafari`) made it answer at once. Its page was
  then at sign-in, with nothing of the app kept in its storage.
- **Caught by:** the owner: "the iPhone is plugged in and sitting on the orpheum page, as always."
- **Gate:** none (A8). The rule: a device that does not answer is examined (is the browser running,
  what is in front) before a cause is reported, and a guess at the cause is not a reason to skip
  the device. The devices' table in machines.md now says to launch Safari first.

### A118 — Asked the owner two questions that were the lead's to answer (2026-12-09)

- **What happened:** closing the views work (D647), the lead asked the owner whether an agent's
  change to `home-imports.test.ts` needed a `Test-Weakened:` trailer, and whether the React
  Compiler's package might be added. The first was the lead's to judge: the agent was the lead's,
  the owner had not seen the change, and reading the commit answers it (the anchor that the walk is
  not empty became each page's own file; no assertion of what a page must not load was dropped).
  The second was decided already: `deps/npm.allow` carried `oxc-transform-react` with the owner's
  yes of 2026-12-08, and the lead named a different package without reading the list.
- **Caught by:** the owner: "I didn't even know the file was changed. That was one of your
  subagents. Solve it."
- **Gate:** none; no check can tell whose a question is (A8). The rule: an agent's change is the
  lead's until the lead has read it and judged it, and only a real weakening goes to the owner,
  with the lead's finding; before asking for a dependency, read `deps/*.allow`.

### A117 — Placed code to suit the tests it already had (2026-12-07)

- **What happened:** building phase 2 of playback assembled once, an agent kept the resume seek in
  the web application because the web's tests fake a function at the player package's edge, and put
  the moving-down rule in the player and not the sdk because a Go test reads a constant's file; the
  node work's agent left the scan assignees a call that does nothing "for tests that call Answer
  directly". The lead reported each to the owner as a deviation and accepted it.
- **Caught by:** the owner: "Remember not to tailor the code to the tests. The tests should be
  built around the code, not the other way around."
- **Gate:** none yet (D642 names one to build); no gate can check why code lives where it does (A8). The rule: the design
  says where code lives, and a test in its way is moved or rewritten to check the same behaviour,
  its assertions kept (rule 5). Every refactoring brief says so, and a deviation reported "because
  a test…" is a defect to fix before it lands. The three above are owed.

### A116 — Kept reference material in the shared files, outside the repository (2026-12-07)

- **What happened:** the lead wrote audits, proposals and research it would refer to later (the
  architecture audit D636 cites, the device registry's proposal, the Trakt research, the research
  inventory) only to the sandbox's shared files directory. That directory is how a report reaches
  the owner; it is in no history, no agent's worktree and no clone, and a decision citing a file
  there cites nothing a reader can open.
- **Caught by:** the owner: "If those are just reports for me, that's fine. But if they are things
  that we will need to refer to later on, they should be in the repo."
- **Gate:** none yet. The rule is in lead.md §6: what will be referred to later is written in the
  repository (`design/research/`, a plan, a decision) and the shared files get at most a copy; only
  a report read once (a morning note, a status, a runbook for one walk) lives there alone.

### A115 — Handed the owner Trakt walk steps the lead could walk itself (2026-12-06)

- **What happened:** after D622 was built, the lead walked the steps it could reach through the
  API and listed the rest ("a real play to its finish", unlink and relink, the look of the card
  and the confirmation in a browser) as "still yours to walk". The lead has a browser that plays
  staging's films, staging's `admin` to sign in as, and the Trakt account of the owner to test with
  freely; only a new link needs the owner, for its code. A103 already says to walk on the lead's
  own means before handing a walk over.
- **Caught by:** the owner: "The trakt VQs look like things you could do yourself. You can play
  movies and watch trakt."
- **Gate:** none can check it. Before a step is listed for the owner, the lead names what in it
  only the owner has (a device, a sign-in, a judgement of the look); with nothing to name, the
  step is the lead's.

### A114 — Reported a test device's unlock as a credential incident, and asked the owner about it (2026-12-05)

- **What happened:** a walk agent typed the Pixel's lock PIN into Chrome, and the lead listed
  "the Pixel's PIN and Chrome autofill" among the owner's open items as a possible leak. The
  PIN is 0000, set so on purpose so the lead can always unlock the phone; there was nothing to
  decide. The belief came from the lead's own handling rule ("only read into a shell
  variable"), which treated the value as a secret without the inventory saying what it was.
- **Caught by:** the owner: "What is the issue here? The pixel's pin is deliberately set to
  0000 so that you can always access it. This should be in your inventory doc."
- **Gate:** none can check it; the fact is now in the inventory ("Devices for testing" in the
  operations repository's machines file), which A111 already makes the lead read before a walk.

### A113 — Passed on a research agent's "idea worth taking" that the product already had (2026-12-04)

- **What happened:** a competitor analysis was briefed to read the README and the install guide
  for Orpheum's own facts. Its report listed a competitor's eight-character approval code for
  signing in a TV as worth taking, and the lead relayed that to the owner unchecked. Orpheum has
  had the code since D288, with a committed check code and a QR path binding the TV's key (D321),
  which is more than the competitor describes. The owner: *"I believe that we already have an
  8-digit code in addition to the QR code method."*
- **Caught by:** the owner, from memory.
- **Gate:** none. An agent comparing Orpheum with anything is briefed with the decisions index as
  well as the README, and each "we lack this" it reports is searched for in the decisions before
  it reaches the owner (as A104 and A106 say of a question).

### A112 — Built around three tests that pinned the fault, instead of proposing to change them (2026-12-03)

- **What happened:** a Chromecast on production went black for five seconds when a connection
  dropped, because the core hands its cast by a new credential each time and the receiver read a
  new credential as a move to another session. Three registry tests asserted the new credential at
  every hand. The lead left the credential as it was, had the receiver tell a move by the session
  instead, and filed "is a new credential at every hand still right" as a question for the
  morning, recommending to leave it. The owner: *"Let's just fix #2. We shouldn't be catering to
  the tests; the tests cater to the implementation we intend"*, and: *"That should be a principle
  of testing"*.
- **Caught by:** the owner, reading the question.
- **Gate:** none; no check can tell a test that pins a fault from one that guards a behaviour.
  Principle §42 says what to do: name the tests and what they will say instead, to the owner, with
  the fix proposed, and change them under `Test-Weakened:`.

### A111 — Said a check waited on the owner's iPhone, which had been the lead's to use for days (2026-12-03)

- **What happened:** the fix for an app's browser on an iPhone that says it is Safari was approved
  with one check to run first, written as "on the owner's iPhone once it is on the NUC7". The
  lead left it unbuilt on that ground and offered to build it "without that check". The owner:
  *"You have access to an iphone for testing"*. The test iPhone has been on the NUC7, driven over
  USB and for the lead's use alone, since 2026-11-29, recorded in the lead's own memory and in
  the machines file; the check took ten minutes.
- **Caught by:** the owner.
- **Gate:** none. A step said to wait on a device or a person is checked against the machines
  file and the device notes before it is filed as waiting, and again before it is told the owner
  as the reason something is not built (as A104 and A108 for questions and open items).

### A110 — Pressed remote keys on the owner's stick without looking, and started Watch Together (2026-12-03)

- **What happened:** steering the owner's upstairs Fire TV by adb key events on production, the
  lead turned subtitles off, then sent a sequence of ten presses learned with subtitles on to
  turn them back on. With subtitles off the overlay's row of buttons had changed, so the presses
  landed on Watch Together, started a session, and the lead ended it and with it the playback.
  The owner: *"you went too far last time and activated watch together (which is off now)"*. An
  earlier blind sequence in the same session had already seeked the episode.
- **Caught by:** the lead's screenshot after the presses, and the owner watching the TV.
- **Gate:** none. On a device of the owner's, each press that acts is sent after a screenshot
  shows where the focus is; a recorded sequence is replayed only on the lead's own devices.

### A109 — Told the owner standalone mode was not built, when a core alone already works (2026-11-30)

- **What happened:** asked what standalone mode is, the lead answered "a core with no discovery
  server" and "It is not built and has no plan or decision yet". The owner: *"Doesn't standalone
  mode already work? A user can install a core and connect over the LAN. What we don't have is a
  standalone discovery service and standalone relay (which would also need to be able to connect
  to the paid discovery service)"*. A core with no discovery serves its own sign-in at its own
  address, as Cut A ran and staging's own address does. The lead took a survey agent's "coming /
  unbuilt", drawn from one sentence of 2026-10-30 that lists the three modes as coming, and passed
  it on without asking what the code does today.
- **Caught by:** the owner.
- **Gate:** none. An agent's "not built" about a thing the owner asked of is checked against the
  running system before it is said: here, whether staging's core answers at its own address with
  no discovery in the path, which the lead uses every day.

### A108 — Offered the owner three next-batch items that were already built or closed (2026-11-30)

- **What happened:** asked what it could do while the owner was busy, the lead listed three items
  of the plan's Next batch as open (the long remote walk on Files that failed, the four-second
  resume, the relay answer with no candidate) and asked which to take. The owner answered "all".
  Each entry ended **Built** or **Closed**: the lead had listed them from the entries' bold first
  lines, cut at 230 characters, without reading on to the status. It is A106 again, the same day.
- **Caught by:** the lead, reading the entries whole before starting on them.
- **Gate:** none. The practice (A106) stands and was not followed; what would have caught it is
  mechanical: an entry's status is its last bold word, so a list of what is open is made by
  reading that word (`**Built**`, `**Closed**`, `**To do**`), never the heading.

### A107 — Told the owner a setting was stuck that had already mended itself (2026-11-30)

- **What happened:** after production's core moved from ainas to nas.lan, the lead's steps for the
  owner said the address at home still read ainas's and had to be set by hand. It had been read
  before the lead's own `curl` of the server by its address at home, and that request, from a
  device at home, made the core learn the new one. The steps were written from the earlier reading.
- **Caught by:** the owner, who opened the System page and quoted it: "Learned from curl/8.14.1".
- **Gate:** none can check a sentence against a server's state. The practice: a state a step tells
  the owner to change is read again as the steps are written, after the lead's own last action on
  the machine, not carried from a reading before it.

### A106 — Told the owner a decided point waited on their word, twice in one night (2026-11-30)

- **What happened:** the lead's list of what waited on the owner said of D590 §1, which of a
  player's failures are a file's fault, "nothing is built until you say". The owner had agreed it
  the day before ("1: agreed", D590's Status): it was decided and not built. The plan's item said
  "D590 §1 settles which; it is not built", and the lead read "not built" as "not decided" without
  opening the decision. The same night an agent was sent to write a browser test the plan called
  "not started" that had been in the tree for ten days. Both are A104's failure, a day after its
  practice was written.
- **Caught by:** the lead, reading D590 to answer the owner's "Which do you recommend?"; and by the
  agent, which found the test.
- **Gate:** none checks a question against the decisions. For the plans, lead.md §9's step at a
  batch's close already asks that touched items' statuses be brought up to date; these two were
  stale from batches before it. The practice: an item is put to the owner as theirs only after
  the decision it names has been opened and its Status read.

### A105 — Built a release check on a commit hash the owner's checkout never has (2026-11-29)

- **What happened:** D586 §5's check refused to sign a release while the public loader was not
  built from the tag's commit, comparing the package's commit hash with the tag's. The lead builds
  the package in the sandbox, and `yoloai apply` gives every commit a new hash (A64), so the check
  could never pass on a package the lead made. The lead had said the check "depends on apply
  keeping the tag's commit hash" and built it anyway, without testing that it does.
- **Caught by:** the owner, whose `make release-sign` for v0.8.19 was refused: "I'm hitting this
  issue".
- **Gate:** the package now names Orpheum's tree, which is the same on both sides, and the check
  compares trees (orpheum-ops `test/run.sh`, "release-check fails while the publisher's loader
  page is not built from the tag"). The practice: nothing that crosses out of the sandbox is
  compared by commit hash.

### A104 — Put native apps to the owner as an open question, though it was decided (2026-11-29)

- **What happened:** reporting the audiobook research, the lead called "whether Orpheum will ship
  native phone apps" the question that decides the rest. It was decided: the web alone until enough
  of the functionality and interface is there that native apps are not a moving target, then React
  Native releases, Apple TV by another route. The lead passed on the research agent's question
  without looking for the decision, and the agent's brief had not told it either.
- **Caught by:** the owner: "We've already decided the native apps thing".
- **Gate:** none can check it. The practice: before putting a question to the owner, search the
  decisions and the memory for its answer, and give a research agent the decisions its subject
  touches.

### A103 — Walked the Fire TV's scrub-bar pictures by a route no viewer takes (2026-11-28)

- **What happened:** walking v0.8.17 on the Fire TV, Right pressed while the film alone showed
  sought and showed the scrub bar with no picture. The lead took that for its own mistake in the
  walk, pressed Down to put focus on the slider first, saw pictures there, and reported the
  pictures as walked on three devices. A viewer seeks with Left and Right while watching, focus on
  the picture: the one route that showed nothing was the usual one, and it was released so.
- **Caught by:** the owner, on production: "I'm using the left and right buttons on the fire tv to
  scan forward and back, but I'm not seeing the trickplay images".
- **Gate:** the fix's test presses Right while the overlay is hidden and expects the picture
  (`player-overlay.test.tsx`). The practice: when a walk's first, plainest try shows nothing, that
  is the finding; a second route that works does not answer it.

### A102 — Told the owner a played film would wait days for its scrub-bar pictures (2026-11-28)

- **What happened:** asked whether the batch was ready to release, the lead said a film's scrub bar
  and its cast's remote would show no pictures until the sweep of the whole library reached it,
  days on a slow node, and that the remote would show only the time. Both were wrong against the
  lead's own plan: playing a film raises its picture job above the sweep (trickplay.md), and the
  remote shows the film's still until pictures exist. The claim was written from memory of the
  sweep's pace, without reading the plan's section on what raises a job.
- **Caught by:** the owner: "Wouldn't playing a film cause the trickplay sweep to happen for that
  film, and therefore have images available very quickly?"
- **Gate:** none for the claim. That the raised job then made nothing on production while the film
  was watched was caught by the owner's own film, not by a test: the walk before the release
  played a film on staging without checking that its pictures arrived while it played. The fix's
  tests and the release walk now check it.

### A101 — Handed the owner a Chromecast walk the lead's own test devices could make (2026-11-27)

- **What happened:** D569's cast-start state and VQ422's paused cast were built, and the lead asked
  the owner to cast paused to the Chromecast and say what the TV showed, while walking only the
  Fire TV itself. The test phone and the test Chromecast are the lead's to drive (the owner,
  2026-11-03 and 2026-11-25), through the NUC7's adb.
- **Caught by:** the owner: "You should be able to test those yourself. You have access to a phone
  and a chromecast".
- **Gate:** none; no check can see who a walk was handed to. The practice: before a walk goes to
  the owner, name the device it needs and why the lead's own (the Fire TV, the phone, the
  Chromecast) cannot make it; only then is it the owner's.

### A100 — Told the owner a release needed only signing, a day after its key list changed (2026-11-27)

- **What happened:** the owner had added a second everyday key, which made version 2 of both key
  lists, and asked about the uncommitted files it left. The lead said that committing them and
  running `make release-sign` was all that was owed. The record the release workflow had made
  carried `root-version 1`, and a core that has followed the list to version 2 passes over such a
  record in silence, so v0.8.15 was signed, served and offered to no one. The lead had read what
  the key's addition wrote and not what the next signature would be made over.
- **Caught by:** the lead, reading the record orpheum.cc served after the owner's "v0.8.15 is
  signed"; the owner signed it again (`release-resign`, which now raises the record to the list
  served).
- **Gate:** none yet. Filed to build in plans/navigation-and-widgets-answers-2026-10-27.md, "A
  record signed under an older key list": the signing tool refuses such a record, and a core says
  so. The practice: after a change to a key list, read every signed thing's root version before
  saying what is owed.

### A99 — Sent the owner to staging to cast to a Chromecast staging's receiver is not registered on (2026-11-27)

- **What happened:** production not yet having v0.8.14, the lead told the owner that casting from
  staging to the living room's Chromecast "should show both changes". Staging's Cast receiver
  application is unpublished, so Chrome offers only the Chromecasts registered for it in Google's
  console (plans/google-cast.md, step 4): the test one, not the owner's. The owner tried, and
  Chrome's picker said "No devices available".
- **Caught by:** the owner: "When I try orpheum.dev, it can't find the TV."
- **Gate:** none. The practice: before sending the owner to try something on a device, check that
  the route reaches that device; a Chromecast is cast to from staging only where its serial
  number is registered for staging's application.

### A98 — Told the owner a Connect package carried the pad's change; the pad is the core's (2026-11-27)

- **What happened:** the change that shows a Chromecast's volume on the caster's pad when the TV's
  remote moves it is in the web client, which the core serves. The lead gave the owner Connect
  packages, which carry the Cast receiver, and wrote as if they brought the pad's change to
  production, whose core was v0.8.13 without it. When the owner reported the number still not
  showing, the lead diagnosed a stale page ("I think your phone's page was stale rather than the
  code being wrong") and had the owner reload, instead of checking what production's core ran.
- **Caught by:** the owner: "I started a fresh tab and it still behaves the same way."
- **Gate:** none. The practice: before saying a fix is on production, name which program serves
  the changed code (the core: the web client; Connect: the loader, the discovery and the Cast
  receiver) and check that program's version there.

### A97 — Changed the same volume step in three places and did not say there were three (2026-11-27)

- **What happened:** the owner asked for the cast remote's volume to move 5 % a press. The step of
  a film's volume, "a step along, a step up turning a muted film's sound on first", was written
  three times: in the pad (`remote-pad.tsx`), in the keys over a castee (`player-commands.ts`) and
  in 🔈's row (`volume-row.tsx`), the first two with their own constant beside the player's. The
  lead edited each place and committed, and in a status line guessed that the upright pad was
  "a different component from the landscape one I fixed" as if that were an ordinary thing to
  find. Rule 11 says to stop and say so when there are already two.
- **Caught by:** the owner: "We should not have multiple components that implement the same thing.
  Finding that you need to apply the same fix in multiple places is a very strong code smell."
- **Gate:** the three are one function, `stepSound` (`volume-step.ts`). Nothing general catches
  three short copies: `dupl` sees none this small. The practice: a fix that has to be made twice
  is a finding, told to the owner with the merge, before the fix is called done.

### A96 — Called the Chromecast's skip forward fixed after walking it on one file (2026-11-26)

- **What happened:** the lead fixed a refill that never ended on a Chromecast by capping what a
  player waits for at what it loads ahead, walked a skip forward on one file, and told the owner it
  was fixed. The cap was hls.js's buffer length in seconds times 1000, unrounded; on the owner's
  file it was 3420.000000000016, the core reads the field as whole milliseconds, and it closed the
  receiver's connection on every state message. The owner: *"the phone shows 'reaching tv' and
  disables all buttons … every few seconds it shows 'reaching tv' again. It's basically unusable
  in its current form."* On the walked file the buffer length was a whole number of seconds, so
  the walk could not fail. The belief came from one walk standing for every file.
- **Caught by:** the owner, casting another file on staging.
- **Gate:** the test "waits for whole milliseconds, never above what its player loads ahead" in
  `together-refill.test.ts` pins this field. None for the kind: nothing checks that every number a
  device sends in a field the core reads as an integer is whole, and the core closes the connection
  on one that is not, which the device then repeats. Proposed to the owner.

### A95 — Read "the casting mode we had" as the overlay, and briefed an agent to build it (2026-11-26)

- **What happened:** the owner asked for the layout "to follow what we already had for fullscreen
  mode and for casting mode from previous batches". The lead read both as the overlay over the
  picture and briefed an agent to put the overlay everywhere. The owner meant the cast remote's
  3×3 pad: *"Yes I meant the one with the remote-control looking layout (3x3 pad)."* The agent was
  re-briefed mid-run.
- **Caught by:** the lead's question to the owner, asked after the brief had gone out, not before.
- **Gate:** none can check a reading. The lesson: where a request names an earlier look, find that
  look in the history and show it back to the owner before an agent builds on the reading (D556).

### A94 — Blamed a test's failure on two Firefox processes, with its cause in one (2026-11-24)

- **What happened:** timing the browser tier's Firefox run as two processes of three pages each, one
  run failed `settings-pages.browser.test.tsx`'s "saves a text field on Enter and on leaving it": the
  field saved after its first letter, as on losing the focus. The agent told the owner that two
  processes may not keep the focus apart either. The owner asked whether the three pages in each
  process were not the cause. They were: the same test had failed earlier in a single process of
  seven pages, in a record the agent had and did not read before answering.
- **Caught by:** the owner's question.
- **Gate:** none. The lesson: before naming what a failure comes from, look for it in the runs that
  lack that suspect.

### A93 — Told the owner the Quality picker was not built, from a stale note (2026-11-23)

- **What happened:** asked whether the batch's UI work was done, the agent said the menu spec's
  Quality picker was still to build, reading its own handoff note ("Not done from the spec: single
  Quality picker"). The owner said to build it. ⁝ already had Quality, a submenu of Automatic and
  the Data use choices, the original last for a person showing debug tools, as D538 §10 decided
  against the spec's version (the original an ordinary choice, kept for later videos). The note
  was written before that part was checked against D538, and repeated without looking at the code.
- **Caught by:** the agent, opening player-menus.tsx to build it.
- **Gate:** none: a handoff's "not done" is a claim about the code. The lesson: before telling the
  owner something is unbuilt, look at the code, and check the spec against the decisions that
  amend it.

### A92 — Told the owner a paused Watch Together start was fixed, untried (2026-11-23)

- **What happened:** the owner reported that starting a Watch Together session over a paused film
  played it. The agent changed the host's first put-on to pause where its video was paused after
  playing, deployed it to staging and told the owner "It was quick, so I fixed it", having only
  typechecked it. On staging the film still played. The belief came from reading one code path
  (together-host.tsx's putOn) and assuming it was the only one that set the group playing.
- **Caught by:** the owner, trying it on staging.
- **Gate:** none yet: during a design cycle no test runs (design-cycle.md), so a behaviour fix
  deployed in one is untested by construction. The lesson: say "deployed, untried" for a
  behaviour fix in a design cycle, never "fixed"; a revert-red test is queued with the real fix.

### A91 — The revamp's review said no "lost the connection" notice existed (2026-11-23)

- **What happened:** the lead's review of the D538 revamp (the owner's `ui-revamp-review.md`) said
  the shell had no "Lost the connection" banner, only Watch Together's "Connection lost.
  Reconnecting…". The loader already draws one, `loader-path-refused.tsx`, as the page loses its
  connection and the server refuses the sign-in it reconnects with. The claim came from a
  subagent's survey of the shell's notice strips, which listed `app-shell.tsx`'s strips and not
  the loader's, and the lead passed it on without searching the words for "connection".
- **Caught by:** the agent building batch 4b, which found the loader's notice while making every
  notice a Banner, and made it the spec's Lost the connection.
- **Gate:** none. A claim that something does not exist is checked by a search of the words a
  person would see (`grep -rn` over the locales) before it is told to the owner.

### A90 — Told the owner the background re-read had reached a file the owner had rescanned (2026-11-22)

- **What happened:** after deploying D535 §1–5 to staging, the lead watched file 18306's probe in
  the database and, when it showed the new version and D534's mark, told the owner the background
  re-read had reached film 20597's file "without anyone pressing Rescan". The owner had pressed the
  page's new Rescan minutes before. The lead read the outcome and inferred the cause, though the
  core logs which scan read a file again (the sweep's `olderProbesReadAgain` or a rescan's request)
  and the sweep had read only about 750 of 6140 files by then.
- **Caught by:** the owner: "I'm the one who pressed rescan."
- **Gate:** none. A claim about why something happened on a server is checked against the log line
  that names its cause before it is told to the owner.

### A89 — Told the owner to full-rescan an other video, which no rescan reaches (2026-11-22)

- **What happened:** for VQ377, the lead told the owner to open film 20597's page, choose
  "Identified incorrectly", then "Full rescan", so that D534's new probe field would reach a file
  probed before it. Film 20597 is an other video, and the dialog offers its Rescan buttons only to
  a film or a series (`isWork`); the server refuses any rescan of an other video or of its library
  (`ErrNotRescannable`). The lead had found the buttons in the dialog's code and stopped there,
  without reading the condition on the line that renders them, though the item's kind was in its
  own notes. The handoff and the morning note also told the owner a full rescan of prod's libraries
  would mark every such file, which is false for other videos.
- **Caught by:** the owner: "there was no 'Full rescan' available in that menu, only 'Report this'".
- **Gate:** none for the instruction. A step naming a control is now checked against the conditions
  that render it, for the item the step names. The gap it exposed, that nothing re-reads a file
  probed before the probe changed, is proposed to the owner as a fix of its own.

### A88 — Called a device walk's step a fail when the owner had not been asked plainly to act (2026-11-21)

- **What happened:** walking VQ374 with the owner, the lead's step said to "keep DevTools open on
  Network and reload the tab once", inside a list of what to report. The owner waited for the page
  to reload itself, sent screenshots, and the lead called the step a fail: "the worker should have
  been replaced at that reload". No reload had happened. The lead read "nothing changed" as the
  switch failing, rather than asking first whether the action the step needed was taken.
- **Caught by:** the owner: "I didn't see any instructions in step 4 to reload."
- **Gate:** none. A device step now puts the action alone on its own line, first, and a result that
  shows no change is checked against whether the action was taken before it is called a fail. The
  walk's diagnosis moves to the lead's own headless browser, so the owner walks a confirmation.

### A87 — Wrote that OpenMediaVault's Users table shows a hidden UID column, and that appdata's disk is easy to choose (2026-11-20)

- **What happened:** the install guide told a household to read the server's UID from a **UID**
  column of **Users > Users**, turned on from the column menu. The owner, installing on
  OpenMediaVault 7, found no way to read a UID in the web interface and had to turn SSH on and run
  `id`. The claim came from the owner's install agent's report, whose suggestion for its finding 9
  was to "turn on the UID column": a guess at what such a table offers, written as a fact. The lead
  triaged it into the plan (W9) as a fact and the docs agent wrote it into the guide; neither asked
  whether anyone had seen the column. The same rewrite said to choose "a disk (not a pool)" for
  `appdata` in the shared folder's file system list, which shows only `/dev/sdX1` names and sizes,
  with nothing to say which disk is a pool's branch; the owner's agent found the path over SSH.
- **Caught by:** the owner's walkthrough install.
- **Gate:** none: no test can open OpenMediaVault's web interface. The guide now names only steps
  someone has done on it, and the OMV test VMs (orpheum-ops) are where a step is checked before it
  is written.

### A86 — Explained an install agent's "nothing on orpheum.cc" by a deploy it came after, and said a person sees no install link (2026-11-20)

- **What happened:** a second install-test agent reported (its F1) that orpheum.cc tells a plain
  fetcher nothing about what Orpheum is or how to install it. The lead told the owner the page was
  fixed and the agent had "most likely read it before your deploy", and that a person, who sees
  the sign-in, finds no word of what Orpheum is nor any install link. Both were wrong. The owner had
  run the test after deploying both, and a summarizing fetch of the live page returns the
  description and "Install a server" first. The sign-in a browser draws links "How to install your
  own server" (`en-discovery.ts`), as A85 had already recorded. The lead guessed at a cause instead
  of fetching the page as the agent's tool does, and answered the browser half from memory instead
  of from the code.
- **Caught by:** the owner, who had deployed first and checked the link themselves.
- **Gate:** none. The lesson: before saying why another agent missed something, reproduce its read
  (the same kind of fetch) and read the code for what a browser draws. An agent's report of absence
  shows what that agent took in, not what the site holds.

### A85 — Confirmed orpheum.cc had nothing for a person to read, from the HTML a fetch gets (2026-11-19)

- **What happened:** an install-test agent reported that orpheum.cc's front page held only a note
  for AI agents. The lead checked with `curl`, saw the same, and told the owner the finding was
  "real". A browser shows a description and an "Install a server" link, which the page's script
  draws (`en-discovery.ts`); curl, like the agent's summarizing fetch, sees only the static
  `index.html`. Both took what their tool did not show for what the site does not have.
- **Caught by:** the owner, who pointed the agent at the link at the foot of the page.
- **Gate:** none yet. The lesson: a page's look is judged in a browser (the Playwright harness the
  lead already runs), not from its HTML. The gap the mistake shows, the static HTML naming nothing
  a person or an agent needs, is the install-test agent's R1, proposed to the owner.

### A84 — Called AirPlay drops "by itself" that were the owner's own switches (2026-11-18)

- **What happened:** in the AirPlay lab's runs 2 and 3, the lead read a drop and a return in the
  log that no page press preceded, and wrote into the research, twice, that AirPlay changes route
  with no input from the page or the person. The owner had made both, with a control outside the
  page's buttons, to read the steps on the Mac. The false belief came from reading the log's
  "no press" as "nobody acted": the log records only the page's own buttons.
- **Caught by:** the owner, explaining what they had done.
- **Gate:** none: the lab cannot see controls outside the page. The lesson is to ask the person
  what they did before calling an event spontaneous, and to word a log's silence as "no page
  press", not "no press".

### A83 — Gave the owner a release's signing command as an installed program, which it is not (2026-11-18)

- **What happened:** handing over v0.8.5, the lead told the owner to run
  `discovery-sign release v0.8.5`. The tool is not installed anywhere. It runs from the source, as
  `go run ./cmd/discovery-sign release <version> --folder ~/orpheum-security`
  (docs/users/discovery-signing.md §Releases), and the folder was left out as well.
- **Caught by:** the owner: `-bash: discovery-sign: command not found`.
- **Gate:** none. The lesson: a command handed to the owner is copied from the user guide that
  documents it, not written from memory.
- **Again, 2026-11-19, at v0.8.6:** the same bare `discovery-sign release v0.8.6`, from the session's
  handoff note, which had carried the wrong form forward; the owner met the same "command not found".
  A handoff note is memory too: the release's hand-over takes its command from
  docs/users/discovery-signing.md §Releases each time.

### A82 — Told the owner a sound changed during AirPlay would reach the receiver, with nothing built for it (2026-11-18)

- **What happened:** asking the owner to choose D522 §1, the lead wrote that the person changes the
  sound on the page and "a change makes a new AirPlay playlist". Neither the decision's text nor the
  agent's brief asked for it, and nothing made a new grant at a sound changed while AirPlay played:
  the change did nothing until AirPlay ended.
- **Caught by:** the owner, on staging: "changing the audio track from the phone did nothing until I
  stopped casting".
- **Gate:** none. The lesson: every behaviour a question to the owner promises goes into the
  decision's text and the brief, so its proof line has to name a test of it.

### A81 — Committed a fix for AirPlay's sound left on the Mac on one WebKit sentence about video (2026-11-18)

- **What happened:** the owner said that after Stop AirPlay the film's sound went on playing on the
  Mac. The lead committed "fix(player): AirPlay's end turns the element's remote playback off, so
  its sound comes back to the phone" and wrote in idiosyncrasies.md that Safari kept the element on
  the AirPlay route because it still allowed remote playback. The owner's next run (VQ362) failed
  the same way. Turning remote playback off brings only the picture back. AirPlay's sound goes by
  the audio route picked in the picker, which audio may always use and which the page cannot
  end. The belief came from a WebKit engineer's 2016 mail about wireless *video* playback,
  read as covering the sound, without a search for reports of the sound alone staying.
- **Caught by:** the owner's run on the iPhone.
- **Gate:** none can test a device's routing. A fix whose cause rests on one source names it as a
  hypothesis in its commit and in the idiosyncrasy, until the VQ passes.

### A80 — Told the owner a group's film runs on past its end on the server's clock, which follows its leader (2026-11-18)

- **What happened:** the end-of-film agent's commit, "feat(web): a Watch Together film that ends
  with nothing next stops for the group", said a host's film at its end "left the group's film
  playing past its end on the server's clock", and the lead put it in the morning report as the
  case left open: a host who left the player before the end. The owner asked why the clock was not
  following the leader. It is: the group's position is its leader's, guest or host (D372 §4, D377
  §4); the gap is that stopping is the host's right, so only the host's own player stops the group
  at the end. The belief came from relaying the agent's sentence without reading the hub's
  invariants, which say the clock is the leader's in their first lines.
- **Caught by:** the owner's question.
- **Gate:** none can check a sentence about behaviour against the code. The lead reads a package's
  `doc.go` Invariants before passing on an agent's claim about that package to the owner.

### A79 — Gave the owner a signing folder path without reading where the records are (2026-11-17)

- **What happened:** the lead's signing steps said `--folder ~/orpheum-security` on the Mac. The
  records are in `~/Projects/orpheum-security`, which `ceremony.json`, in the lead's own copy,
  states in every key's stub path. The tool made the empty folder and failed after the digest was
  typed: "the folder's ledger holds no publisher chain".
- **Caught by:** the owner, signing v0.8.2: the error.
- **Gate:** every discovery-sign command but `ceremony` refuses a folder with no
  `ceremony.json`, before asking anything (TestGuided_RefusesAFolderTheCeremonyDidNotMake). The rule: a path in steps for the owner is read from
  the records, not assumed from the sandbox's layout.

### A78 — Called the tag's failing walk a known flake, not a release problem, without running it (2026-11-17)

- **What happened:** the v0.8.2 tag's CI failed on the Firefox walk "keeps the focused film in
  view". The lead told the owner it was a known flaky test and to re-run it, from the plan's entry
  for one failure under load, without running the test. The owner re-ran it twice and it failed
  both times. It had a real cause in the app, the films' grid's skipped rows laid out a frame after
  the scroll (idiosyncrasies.md, "Firefox scrolls by a skipped item's guessed size"), which a slow
  device meets too. Main's passing push had not run the test.
- **Caught by:** the owner: "It continues to fail. I've re-run twice and it failed twice."
- **Gate:** the test now fails without the fix, deterministically
  (`focus-engine-skipped.browser.test.tsx`). The rule: a failure is a flake only after it is run
  under the failing run's conditions and passes. A green run elsewhere proves nothing when that
  run may not have run the test (`scripts/web_tests.py --due`).

### A77 — Built the link-wait bar on the core holding a chunk's request, which it stopped doing at D250 §5 (2026-11-17)

- **What happened:** the lead built the bar's rule that a chunk whose answer's head has not come
  is the server's to make, and wrote in `link-wait.ts` that "the core holds a chunk's request
  without a word while its node makes the chunk". The core answers at once, with the chunk's head
  or with 425 (`chunkHoldMs` 0, chunks.md §3), so a request with no answer is the network's, and
  the bar hid exactly when a slow link held it up. The lead then told the owner a link could be
  "too busy to deliver even its head" and offered a guess at a grace period, still without reading
  the core.
- **Caught by:** the owner: "the server should be responding immediately when the client requests
  a video … If that fails, the client knows there's network troubles already."
- **Gate:** `link-wait.test.ts` now drives the core's 425 and a request with no answer apart
  (D506 §4). The rule is A75's: read the other end of a wire before building on what it does.

### A76 — Said a Continue Watching row for an episode shows its series' poster, unread (2026-11-16)

- **What happened:** asking the owner how an episode with no picture should look, the lead said
  Continue Watching's row for an episode "shows its series' poster", and briefed an agent to keep
  that. The row's work is the episode itself, and `withPosters` gives it the episode's own poster,
  which an episode seldom has, so the row most likely draws the "No poster" card. The belief came
  from what such a row ought to show, not from `withPostersAndFileNames`, which the lead read only
  after the owner asked.
- **Caught by:** the owner's question, "Doesn't the 'continue watching' control use a screenshot
  rather than a poster?"
- **Gate:** none: no check can see a claim made in chat. The rule is A75's: read the code path
  before saying what a screen draws.

### A75 — Said the app holds only the pages it has read, when Films and Series read the whole list (2026-11-13)

- **What happened:** asked why the alphabet rail's jump is not instant, the lead said the app holds
  only the posters it has loaded, 60 at a time as the person scrolls. The owner had decided on
  2026-11-11 that the whole list's text comes up front, and Films and Series read it whole
  (`isReadWhole`, `browse.tsx`), every page in a row. The answer came from reading `useLetterJump`
  and `useLoadUntil` alone, not the list that calls them or the plan file's answers on it.
- **Caught by:** the owner: "I thought we were first grabbing a list of all entries".
- **Gate:** none. The lesson: before explaining why the code behaves as it does, read the plan
  file's answers on that feature and the caller's options, not only the function in the path.

### A74 — Listed a step as still the owner's that the lead's own commit had done the day before (2026-11-13)

- **What happened:** listing the questions still open, the lead told the owner that production's
  Chromecast receiver application ID was still theirs to make, "as far as I know". The owner had
  made it on 2026-11-12, and the lead had committed it to Connect's production compose file the same
  day ("build(production): connectd names production's Cast receiver application"). The list was
  drawn from a handoff memory written before that commit, and not checked against the repository.
- **Caught by:** the owner, giving the ID again.
- **Gate:** none. The lesson: a list of what is open is checked against the repositories (here, a
  `git log -S` of the value's place) before it reaches the owner; a memory says what was open when
  it was written.

### A73 — Said a web change reached orpheum.cc with Connect's deploy alone, when the loader runs the core's client (2026-11-12)

- **What happened:** after the Cast menu gained its "Show the cast log on the TV" box, the lead
  told the owner that no core deploy was needed for orpheum.cc, "since Connect serves that client".
  The discovery's loader serves only itself and the Cast receiver; the client it runs is the core's,
  embedded in the core's binary and loaded from the core (D308, `loader-interface.ts`). A change to
  the web client reaches a person on orpheum.cc only with the core's deploy. The false belief came
  from the receiver's move to the loader's origin (D465), taken as the whole web app moving with it.
- **Caught by:** the owner: "I can't test this until the core is deployed".
- **Gate:** none. The lesson: a change under `web/apps/web` needs the core deployed; one under
  `web/apps/cast-receiver` needs the loader's (Connect's) deploy.

### A72 — Said a gate's tests could not be added, without checking the session's gate permission (2026-11-12)

- **What happened:** adding an after-up hook to `./staging`, the lead found its tests in
  `scripts/tests/`, a gate, and covered the change with a VQ item instead, telling the owner that unit
  tests "would need a gate edit". The session had been started with `ORPHEUM_ALLOW_GATE_EDIT=1`; one
  `echo` would have shown it. The false belief came from the gate list (`scripts/gate_paths.py`)
  read alone, as if it were the whole rule, when CLAUDE.md names the variable beside it.
- **Caught by:** the owner: "You should have the gate edit ENV var".
- **Gate:** none. The pre-edit hook says whether an edit is allowed only once one is tried; the
  lesson is to try the edit (or read the variable) before saying a gate stops it.

### A71 — Cleared a sandbox reset as losing nothing, judged by git status, which hides ignored folders (2026-11-12)

- **What happened:** asked before a `yoloai reset`, the lead checked each workdir with
  `git status --short`, found them clean and said the reset lost nothing. The reset replaced the
  workdirs with the owner's copies, which deleted orpheum-connect's gitignored `.staging/`: the
  staging discovery's database, its tokens, its edge tunnel key and its published chain. The running
  discovery went on serving from the deleted files, so nothing looked wrong until the next
  `deploy/staging/up.sh` refused for want of a token; a restart then would have lost the database.
  The lead rescued it all from the running containers (`/proc/<pid>/fd`, their secrets and
  configuration) and restored it before restarting. The false belief came from `git status`,
  which reports only what git tracks, while the state that matters on staging is kept untracked
  on purpose.
- **Caught by:** the lead, when `up.sh` stopped on the missing token, before any restart.
- **Gate:** none. A check before a reset would list each workdir's ignored files outside the
  build and cache folders (`git status --ignored`) and name any `.staging/`; that check, or keeping
  staging's state outside the workdirs, is the owner's to choose.

### A70 — Named a film of the owner's in the repo, in a VQ item and a plan (2026-11-11)

- **What happened:** given the episode where the owner's Fire TV stood still, to test VQ298 on, the
  lead wrote its series and episode beside its film id into the verification queue and the plan
  file. Earlier sessions had done the same in quotes, comments and test names. What the owner
  watches is personal material, and the repository is public.
- **Caught by:** the owner: *"Don't record video names in the repo"*.
- **Gate:** none yet. A film is named by its id (film 1504) or as "the owner's film"; a title the
  library holds could be checked for by a gate built from its folder names, which is the owner's to
  add.

### A69 — Reported a test's bound as unmeetable and asked for a ruling, when the failure showed the design measured the wrong thing (2026-11-11)

- **What happened:** VQ294 bounded the chunks around a heavy stretch at 5 MiB, the sized grid's
  `largestChunkBytes`. The run found chunks of 13 to 23 MB, one keyframe's run each, and the lead
  wrote the clause up as "cannot be met by cutting at keyframes. Owed: the owner's call on that
  clause", then proposed rewording it to "where the keyframes allow" and ticking the item. The
  failure had shown the grid's premise false: a copied picture cannot always be cut small, and what
  a small device must hold is a chunk and its neighbour together, so a 21 MB chunk would still stall
  it. The belief came from treating the item's clause as the goal rather than the playback it stood
  for.
- **Caught by:** the owner: *"how can we handle a situation where a heavy stretch makes a 21mb
  chunk? I'm not interested in just making VQs pass for the sake of passing them. I want a good user
  experience."*
- **Gate:** none can judge a premise. Principles §29 asks the three questions of every failure; the
  design that followed is the plan file's 11-23 item 4.

### A68 — Twice named the cause of an iPhone's grey band from a guess the measurements did not test (2026-11-11)

- **What happened:** Chrome on the owner's iPhone, turned sideways, drew the Play page short of the
  screen, grey beneath. The lead first held the zoom at 1 as the phone turned, which made it worse
  (the page stuck at 2.16 zoom), then read the page's log of its sizes, 808 by 275 of 896 by 414,
  as a page laid out inside the screen's safe areas, and had the Play page say `viewport-fit=cover`.
  Neither guess was tested by what had been measured: the log never held the safe-area insets, nor
  the window's own outer size. Logged next, with cover in force, the insets were 0 on every side and
  the window itself was 808 by 275: Chrome sizes its web view short of the screen, and nothing the
  page draws reaches outside it.
- **Caught by:** the owner: *"turned it sideways and it didn't fill the whole screen"*, and *"landscape
  still has the grey area underneath"*.
- **Gate:** none can. Nothing general beyond: a diagnosis is logged on the device for the quantity
  the fix changes (here the insets and the window's frame) before the fix is built.

### A67 — Reported a list's blank posters working, measured on a held Down alone, when they held Films' opening 4.4 s (2026-11-11)

- **What happened:** the lead added a blank card for every item still to come (332 on Films) and
  reported them working on the Fire TV from a trace of a held Down through the grid. Opening the
  page was never traced. Finding the page's arrival asked every card whether it was drawn, and each
  card off the screen was laid out alone for the asking, so the screen stayed blank about 4.4 s
  after Films was chosen. The belief came from measuring the path the change was for, and not the
  paths the change made longer: a change that multiplies the page's elements costs everything that
  walks them.
- **Caught by:** the owner: *"When I switch from shows to films, there's a 3-4 second delay before
  anything shows up in the poster area. I worry that our fixes are trading one issue for another."*
- **Gate:** the arrival's search now stops at the first control drawn, pinned by
  `focus-engine-skipped.browser.test.tsx`'s arrival test. Nothing general: a change that adds
  elements is traced opening its page too, not only on the press it was for.

### A66 — Said a scroll redraws every poster in view, when the browser moves what it has already drawn (2026-11-11)

- **What happened:** asked how much of the screen a focus move redraws, the lead told the owner
  that a move which scrolls makes everything in view move and be redrawn, every poster's blurred
  shadow with it, and called that likely the most expensive thing a press does on a weak GPU.
  Chromium, which the Fire TV's Silk is, scrolls a composited scroller by moving the tiles it has
  already rasterized and rasterizes only what comes into view. Nothing in the app's CSS (no
  `backdrop-filter`, no filter over the scroller) was checked to defeat that before the claim. The
  belief came from describing a cost in its worst case, and as the usual one, without a trace.
- **Caught by:** the owner: *"I'm just surprised that entire posters need to be redrawn when the
  browser's DOM handler should be handling scrolling movement automatically."*
- **Gate:** none can check a claim about a cost. Measure first: a trace's paint areas and layers
  say what a scroll repaints. Until one is taken, say what is unmeasured.

### A65 — Said production's machines were out of the sandbox's reach, when the machines notes give a key to each (2026-11-09)

- **What happened:** planning production's migration to v0.3.3's schema, the lead told the owner
  that no credential able to touch production was in the sandbox, so the steps on nas.lan and
  ainas.lan were the owner's to run. The operations repository's machines notes list an `orpheum`
  user on each with the sandbox's key (`~/.ssh/nas_lan`, `~/.ssh/ainas`), and production was
  running on ainas at the time. The belief came from a standing constraint carried in the
  session's summary, older than the failover to ainas, repeated without reading the notes that say
  where production runs and how it is reached.
- **Caught by:** the owner: *"On nas.lan and ainas.lan you have an orpheum user that has
  allowed_keys for you."*
- **Gate:** none can check a claim about access. Before saying a step is out of reach, read the
  machines notes, or try a read-only command on the machine.

### A64 — Cited commit hashes as if they lasted, when every commit leaves the sandbox under a new one (2026-11-08)

- **What happened:** handing over the filtered public repository, the lead warned that hashes
  quoted in the docs "won't match the public repo", as if they matched today. They never match
  outside the sandbox: `yoloai apply` replays each commit with `git am`, which gives it a new
  committer date and so a new hash. 443 commit messages and 165 distinct hashes in the tree's
  Markdown cite sandbox commits that the owner's repository does not have. The belief came from
  habit: inside one repository a hash is the most exact reference there is, and nothing in the
  sandbox showed that the commits are re-made when they leave it.
- **Caught by:** the owner: "wouldn't the hashes be out of date from the start, considering every
  commit pulled out of yoloai would get a different hash?"
- **Gate:** `lint_commits.py` and `check_docs.py` refuse a hash that names a commit of this
  repository and give its subject to cite instead (`commit_hashes.py`, the owner: "all of that",
  2026-11-08). The docs' 210 such citations became subjects. A hash that no longer resolves (a
  commit rebased away) cannot be caught or mapped, and stays.
- **Again (2026-12-20):** the gate asked the repository it ran in, so a hash of the owner's
  repository, cited in the sandbox where it names nothing, passed there and failed in CI, where it
  resolves (the revamp's handoff). The gate now refuses every commit-like
  token, resolving or not; an upstream commit is named by its URL or as `project@hash`, and those
  written before are listed in `scripts/commit_hashes.allow`, which only shrinks (the owner: "yes
  check for commit-like hashes").

### A63 — Asked the owner three Watch Together questions the decisions already answer (2026-11-07)

- **What happened:** in the playback redesign's dialogue, the lead asked whether a guest may pause
  and seek, whether a guest may add people, and whether a host may hand the session on. The owner:
  "We've already covered these questions. The host gives permissions for pause and seek. Guests
  can't add others. A host only leaves by ending the session." D271 (guests pause and seek unless
  the host withholds it) and D246 (what a person may do is their role's) settle the first two, and
  ending is the host's only way out.
- **Caught by:** the owner.
- **Gate:** none can check it. Before asking the owner a question in an area, grep the decision
  index for that area's decisions and read the matching ones (AGENTS.md "Start here" step 3).

### A62 — Explained the TCL TV's sound timing backwards: picture late, when the sound was (2026-11-06)

- **What happened:** the sound timing test met at 0 on the owner's TCL TV while the library's sync
  clips needed 200 ms. The lead told the owner the TV's video frames reach the screen 200 ms behind
  the sound, so the sound must be held back, and wrote the same into VQ269 ("docs(verification): VQ268 passed on the TCL TV; VQ269 fails, its drawn flash missing the video's delay"). The owner's
  next test, which the new log lines recorded ("fix(api): say each device's sound offset setting, and each playback's offset and levelling"), set the sound 300 ms *earlier*: the sound
  is the late one, as VQ269's own opening already said ("plays sound some 400 ms late"). The lead
  read "200ms offset" as later without asking which way, and built a mechanism on the guess. That
  the page-drawn test cannot stand for a film holds either way; which path lags is not known.
- **Caught by:** the owner's next measurement, read in the log.
- **Gate:** none. The logs now carry each offset set and each playback's offset and levelling, so a
  direction is read, not guessed.

### A61 — Told the owner a TV signed in as admin was a Watch Together screen, and that cast ignores the sound offset (2026-11-06)

- **What happened:** the owner, on the TCL TV in Berlin, could not reach the sound timing test.
  The lead said the TV was a Watch Together screen with no menu; it was signed in normally as
  admin by device code (the QR code), and the menu said only that managing needs a local
  connection. The lead then filed in the plan that cast receivers ignore the device's sound
  offset, from a search that found `SoundOffsetControl` mounted only in play.tsx, bare-player.tsx
  and player-menus.tsx. The cast receiver renders the Play page (play.tsx, `PlaysAlong` →
  `CastReceiver`), so it applies the offset and has the control in ⁝ and under the film. Both
  beliefs came from where a file name pointed, not from following the render path or asking how
  the owner had signed in.
- **Caught by:** the owner, for the first ("No, I'm logged into the TV normally, as admin"); the
  lead, for the second, on reading cast-receiver.tsx while building the cast remote's control.
- **Gate:** none. The plan note is corrected; what the remote lacked, a way to move the receiver's
  timing, is built ("feat(web): the cast remote moves the receiver's sound timing").

### A60 — Proposed a gate change for a lint "gap" that was a gate never run (2026-11-05)

- **What happened:** check-pr's full web lint failed on a test the lead had just committed (a
  `<video>` without captions), and the lead told the owner that `make check` had missed a lint
  rule check-pr catches, proposing to run the same rules in both. The owner said "ok add the gate
  change". Both lints run the same eslint configuration; they differ only in eslint's cache. The
  test had never met `make check`: the commit's `make spot` runs no web lint, and every turn since
  21:52 the day before had ended while check-pr ran, so the Stop hook deferred its `make check`
  (`.claude/.cache/gate-runs.jsonl` holds no run between). The belief came from inferring the
  cause from which tier reported the failure, without asking which tiers had run.
- **Caught by:** the lead, starting the change: the two lint scripts differ only in `--cache`, and
  `make check`'s lint, run on the bare `<video>`, fails it.
- **Gate:** D424: a failed quick tier now stops check-pr before revert-red, so the next such slip
  costs a minute, not half an hour. Nothing stops the wrong diagnosis itself; the lesson is to ask
  which tiers ran before saying which one missed something.

### A59 — Told the owner a TV is always full screen, from a research summary of today's build (2026-11-02)

- **What happened:** reviewing the owner's overlay design, the lead said the 🔈 and ⤢ buttons were
  dead weight on a TV because "the TV is always full screen". The owner: "The TV is NOT always
  fullscreen. You need to be able to access controls like watch together." The false belief came
  from the research file's finding that a TV opens the player full screen, read as a rule of the
  device rather than as how the build starts.
- **Caught by:** the owner, reading the review.
- **Gate:** none; how the build behaves today is not what the design requires, and a claim about
  what a device always does needs the decision that says so, cited.

### A58 — Named a likely cause of a guest's failure, and recorded it as found, from a reproduction of the symptom alone (2026-11-02)

- **What happened:** a Watch Together guest in Berlin was told her network could not reach the
  server, while the core logged her connection held and closed 100 ms later. A staging run of
  Firefox with service workers off reproduced the same log and message, and from that the plan, an
  idiosyncrasy entry, code comments and a commit message said her browser ran no service worker
  (Firefox in a private window), "found and fixed". The owner asked her: ordinary Safari, which runs
  one. The false belief came from a matching symptom taken for a matching cause, with the one fact
  that would tell them apart (her browser) unknown.
- **Caught by:** the owner, by asking the guest.
- **Gate:** none; a symptom reproduced is not a cause confirmed, and until the person's own device or
  report confirms it, the record says "a cause that fits", never "found".

### A57 — Called revert-red's kept green stale after re-running it against the wrong base (2026-10-31)

- **What happened:** check-pr said reverting `install.sh` turned no test red, from a green kept since
  An earlier commit. The agent re-ran revert-red on the file with `BASE=` set to the merge base with
  `origin/main` (858 commits back), saw it red, and told the owner the cache was stale and a gate
  defect. check-pr's base was `refs/orpheum/checked`, 92 commits back, after the digest pinning;
  reverted only to there, the file loses just the discovery's loader line, which no test checks.
  The kept green was right, and the file did need a test. The belief came from taking "the batch's
  base" to be the remote's, never reading the base check-pr's own log prints on its first line.
- **Caught by:** the owner asking the agent to look into the "stale cache".
- **Gate:** none yet. A targeted re-run (`make check-revert-red ONLY=…`) could default its base to
  check-pr's, as the background probe does (`scripts/background_probe.py`'s `base()`), and refuse
  a different `BASE=` without saying it differs.

### A56 — Said a self-hoster's discovery chain protects nothing, without asking what the one-core discovery is for (2026-10-31)

- **What happened:** asked what a self-hoster's chain is for, the lead answered that a discovery
  inside the core checks its own signature, so a chain protects nothing, and proposed dropping it.
  The one-core discovery exists for the opposite case: a public face on a cheap VPS, the exposed
  machine, where a chain held by the home core is exactly what protects the core. The lead had
  assumed the deployment instead of reading D391 §8's purpose or asking.
- **Caught by:** the owner ("The idea behind the one-core discovery is so that users can host their
  own public internet interface to their core").
- **Gate:** none possible; D394 §2 now states the purpose. The lesson: before judging a design's
  worth, state where it runs and what it is for, and ask when that is not written down.

### A55 — Told the owner the session could not edit gates, without checking its environment (2026-10-31)

- **What happened:** preparing a handoff, the lead deferred the token-use gate patch to the next
  session, saying hooks and scripts can only be edited in a session started with
  `ORPHEUM_ALLOW_GATE_EDIT=1`, and gave the owner a relaunch command adding it. The session already
  had it (`echo` showed `1`). The belief came from memory: a note that yoloai sometimes drops
  environment variables on restart, read as "it is not set", and an earlier refusal of an edit to
  `.claude/standing-orders.md`, which is a commit-trailer rule, not the edit hook.
- **Caught by:** the owner ("You were already started with ORPHEUM_ALLOW_GATE_EDIT=1").
- **Gate:** none needed for this one: a one-line `echo` settles it. The rule: a claim about the
  session's own environment or permissions is checked with a command before it is said.

### A54 — A search for a source file walked the whole disk, the read-only media share with it (2026-10-31)

- **What happened:** an agent building B-frame re-timing looked for FFmpeg's `dts2pts.c` with
  `find / -name dts2pts.c`. The walk from `/` reached `/tank/media`, the owner's media share, which
  the owner's standing rule says never to stat, list or search (a stat of it while the NAS was down
  once froze a turn). Its brief repeated the rule; the agent read it as "do not search the media",
  not as "no command may walk into it". It stopped the walk after about two minutes; nothing was
  printed and nothing froze.
- **Caught by:** the agent itself, reporting it.
- **Gate:** none yet. Briefs now say "never run `find`, `du`, `ls -R` or any walk from `/` or any
  parent of `/tank`; search named directories only". A hook could refuse a shell command naming
  `/tank` or a walk rooted at `/`; it is a gate change, the owner's to accept.

### A53 — A stale service worker fixed for the case that cannot happen without a page load (2026-10-31)

- **What happened:** the owner's Firefox on production said developer tools bypassed its worker
  while media played. The lead named the cause, the last release's worker still in control, and
  built a fix that probes again on `controllerchange`, as the new worker takes over.
  But nothing in the client ever asks the browser to update its worker: Firefox checks only on a
  page load, and one made while connectd restarted for a deploy found nothing. The tab then went on
  under the old worker through every in-app move, and no new worker ever took over, so the fix never
  ran. The belief came from the worker's own `skipWaiting` and `clients.claim`, read as "the new
  worker takes over a moment later" without asking what makes the browser fetch it.
- **Caught by:** the owner, checking VQ194 after the deploy: the note was still there. The core's log
  showed the note's report after the deploy, and the client origin's `sw.js` holding the probe.
- **Gate:** the next fix asks `registration.update()` before the note speaks, tested with a worker
  that takes over only after an update. The lesson is to trace a fix to the event that starts it.

### A52 — A missing top bar blamed on full screen before asking what the screen showed (2026-10-29)

- **What happened:** the owner, a guest in Watch Together on the S23, said the view showed none of
  the top bar, so the Cast tray could not be opened. The lead named a suspect at once: the player
  taking an Android browser for one already full screen (`isBrowserFullscreen`, its window being
  the screen's size) and filling the window. The owner had not entered full screen; the page was all
  there, the banner holding the full logo and nothing else.
- **Caught by:** the owner's description of the screen.
- **Gate:** none. Before naming a cause for a missing element, ask what is on screen in its place;
  "none of the top bar" and "the top bar without its items" lead to different code.

### A51 — A device step ticked a DevTools setting and never said to untick it (2026-10-29)

- **What happened:** VQ123's steps told the owner to tick Chrome DevTools' "Bypass for network" to
  check the page's error, and said only that Reload "with the box unticked" opens the page, never to
  untick it. Chrome keeps the box ticked across DevTools sessions; hours later a tab's posters all
  404'd, and the lead and an agent spent the afternoon on the service worker before the
  owner found the box still ticked. (A48 had earlier blamed the same box without evidence; this
  time it was the cause, and VQ123 the likely way it was set.)
- **Caught by:** the owner, checking the box when asked.
- **Gate:** none. A device step that changes a setting ends with the step that restores it, and
  when a device misbehaves after such a step, ask about that setting first.

### A50 — A reproduction signed in as the owner's account stopped the owner's live session (2026-10-29)

- **What happened:** while the owner tested Watch Together on staging, the lead ran a headless
  Chrome through staging's discovery with a profile signed in as admin, the owner's own account, to
  reproduce a poster fault. Opening the app had the owner's hosted session back into that tab
  (D267 §2), and the script's click on the first "Stop" button, meant to end its own test session,
  pressed "Stop the film for everyone" in the owner's session.
- **Caught by:** the lead, in the core's log (`event=stopped byMemberId=2`).
- **Gate:** none. Reproductions against staging while the owner tests use an account of their own,
  never the owner's or one the owner's devices use, and never press session controls.

### A49 — Wrote device steps from a VQ's summary line, with a guest choosing the film (2026-10-29)

- **What happened:** walking the owner through VQ105, the lead wrote "have the S23 join as a guest
  and play the film first, so the S23 leads", from the item's phrase "the host playing on no device".
  A guest cannot choose what plays; only the host can (D372 §4). The setup D372 §6 means is the host
  putting the film on and then browsing away from the session's page, so the lead passes to the
  longest-present guest.
- **Caught by:** the owner ("A guest can't choose what plays; only a host.").
- **Gate:** none. Before writing a VQ's steps for the owner, read the decision it cites and check
  each step against who may do it.

### A48 — Told the owner his own DevTools setting caused a fault, on a subagent's word (2026-10-29)

- **What happened:** a debugging subagent reported that the owner's black page on staging (the core's
  client scripts answered 404 by the client origin) was caused by Chrome DevTools' "Bypass for
  network" being ticked, and that our own VQ86 text had told him to tick it. The lead repeated this to
  the owner as the cause, and as the lead's fault, without evidence that the setting was on: the
  subagent had only reproduced the same symptom with the bypass on in Playwright. The owner had never
  touched the setting; the fault recurred for the lazily loaded scripts after the next deploy.
- **Caught by:** the owner ("I never changed it from whatever it was").
- **Gate:** none. A reproduction of the same symptom is a hypothesis, not a cause; the lead must ask
  the owner to confirm a device-side condition before stating it as the cause.

### A47 — Read a player's first quality note as a switch up, and told the owner so (2026-10-28)

- **What happened:** the Fire TV stuttered as a cast started. The lead read one log line,
  `qualitySwitched qualityKbps=15635 linkEstimateKbps=5000` 50 ms after the start, and told the owner
  the quality chooser "jumped to the top quality" against a 5 Mb/s link, then briefed an agent to fix
  that jump. The agent found no switch: the core starts a device with no remembered link at the top
  rung (D260 §2), the note was hls.js announcing its first quality, the 5000 was hls.js's default
  rather than a measurement, and the stall came from the sound's buffer being thrown away when the
  Web Audio latency moved it earlier.
- **Caught by:** the agent, reading every chunk the device loaded rather than one note.
- **Gate:** none checks a reading of a log. The rule: a note named "switched" is checked against the
  chunks around it before it is called a switch; and the fix makes the log say it: a first
  quality carries no `fromQualityKbps`, an estimate is the controller's own or none, and a buffer
  thrown away is a step of its own.

### A46 — Blamed a browser for a path the server's own network chose (2026-10-27)

- **What happened:** the owner said staging worked in Brave on the Mac; the lead saw staging's log warn
  that the connection hairpinned through the router (D354) and told the owner Brave's privacy protections
  probably kept the page off the local network, so it fell back to the router. One look at the plays
  before it would have shown Chrome on the same Mac hairpinning too: the cause is staging itself, a core
  in the yoloAI sandbox behind Docker's NAT, which takes no UDP from the LAN, so every WebRTC path to it
  goes out to the router and back.
- **Caught by:** the owner, asking whether Chrome hairpinned too.
- **Gate:** none can check a guess's grounding. The rule: before naming a cause for a log line, compare
  it with the same line for another client or another server (digging-means-missing-logs: a play's
  start line now names its device, and the path line should too, so the comparison is one grep).

### A45 — Took revert-red's browser-mode "red" as coverage when the probe could not pass (2026-10-26)

- **What happened:** the night's check-pr flagged `tokens.css` and `app-shell.css` as untested, and the
  agent ran each alone through `make check-revert-red ONLY=…`, which said "a test fails when it is
  reverted, found by the browser-mode tests". It told the owner the files were covered and the gate's
  grouped probe was wrong. In fact every browser-mode test failed to import in revert-red's worktrees:
  Vite refuses anything under a `.git` directory by default, and the worktrees live in `.git/revert-red/`.
  So that probe came back red for any revert, or none. The false belief came from a probe that could
  not pass, read as a test that noticed.
- **Caught by:** the agent itself, the next morning, wiring the browser-mode tests into the grouped
  stylesheet probe: its run printed "Access denied" for every test file, and the same tests run unreverted
  in the worktree failed too.
- **Gate:** An earlier commit lets the browser-mode config serve the worktrees (keeping `.git`'s objects and
  top-level files refused). The agent then told the owner a whole-batch revert-red found every web file
  covered by a real test; that was false too: the unit-test config had the same deny, so every web
  unit-test probe was also red whatever it reverted. An earlier commit made a red count only if the same kind of
  run passes in that worktree with nothing reverted, which caught the unit probes (PROBE_BROKEN);
  An earlier commit gave the unit config the same deny list. With probes that can pass, check-pr found seven
  changes no test noticed, now tested or claimed (69103984).

### A44 — Told the owner a test checked the alphabet rail when the edit that added the checks never landed (2026-10-25)

- **What happened:** with an earlier commit the agent told the owner the browser test now checked that the
  alphabet rail starts under the banner and that every letter from "#" to "Z" sits on its
  background. The checks were never in the file: the agent's scripted string replacement looked for
  lines the formatter had already reflowed after an earlier edit, matched nothing, and wrote the
  file back unchanged without complaint. The test went green because it tested less than claimed,
  and the agent reported the run, not the file. The false belief came from a test that could not
  fail.
- **Caught by:** the agent itself, two rounds later, writing the next rail test and finding the
  first one's checks absent (an earlier commit adds them and was seen red without its fix).
- **Gate:** none. The lesson: a scripted edit asserts that what it replaces is present, and a test
  claimed to check something is seen red before the claim is made.

### A43 — Concluded a TV showed its picture late from clips whose period hid a whole-period lag (2026-10-24)

- **What happened:** to find why the owner's TCL TV in TV Bro played films out of sync, the agent
  made sync clips with a white flash and a beep **every second**. The owner heard the beep before
  the flash, and the agent concluded the TV showed its *picture* about half a second late, wrote it
  into docs/contributors/idiosyncrasies.md, and built a per-device sound *delay*
  (kept on the core in an earlier commit) that the owner tuned to 600 ms. The sound was in fact
  about half a second *late*: a beep 0.5 s late lands 0.5 s before the next flash, and every reading
  the agent took was only known modulo the clip's one-second period. The owner's first report, the
  films' lateness at a delay of 0, and a film made worse by the 600 ms were each explained away
  rather than taken as contradicting the conclusion. The false belief came from a measuring
  instrument whose ambiguity the agent built in and did not notice.
- **Caught by:** the owner, reporting that a film was further out of sync at 600 ms than at 0; a clip
  with a beep every **four** seconds then read the sound 0.5 s late unambiguously (an earlier commit turned the
  delay into a signed offset; the idiosyncrasies entry was corrected).
- **Gate:** none. The lesson: a periodic test signal measures lag only within half its period;
  make the period much longer than any lag expected, or make each mark distinct (the owner's
  design that followed: four colours, four rising tones, a counter and a filling clock), and treat
  a result that contradicts an earlier observation as a reason to doubt the instrument.

### A42 — Reported a gate failure its own change caused as a flake, from one passing run alone (2026-10-24)

- **What happened:** `make check` failed `TestPlayback_AFilmIsMeasuredOnItsNodeAndPlaysLevelled`
  while committing an earlier commit, which made slow work wait up to 30 s, later 5 s, for a disk's last
  reader. The test passed alone at both lengths, and the agent reported it to the owner as a flake
  under load, "not caused by tonight's changes". Under load it failed 6 times in 96 with the change,
  and never in 96 without it: the wait widened a race in the job queue, where an enqueue compared a
  request with only one of a target's running jobs and queued a duplicate full read-through (fixed
  in an earlier commit). The false belief came from a single passing run in an idle sandbox, taken as
  evidence about a failure that had needed the full gate's load.
- **Caught by:** the owner, asking for the flaky test to be investigated.
- **Gate:** none. The lesson: a failure first seen beside a change is the change's until the same
  load, with and without it, says otherwise; reproduce under load (several parallel runs beside a
  CPU burn) before calling anything a flake.

### A41 — Paired a second core with the owner's account, told it would sit beside the first (2026-10-23)

- **What happened:** to test D334's pairing end to end, the agent asked the owner for a key to pair
  the amd test box "as a second core in your staging realm", and paired it. The discovery service
  allows one server per account (D312 §15): the claim removed staging's own core from the account
  and gave the amd box the realm, so the owner could no longer sign in to realm staging as admin.
  The false belief came from D298, which describes a subrealm for each further core, read in place
  of the code that decides it (orpheum-connect `internal/cores`, its doc.go invariants), which says
  one.
- **Caught by:** the owner: "I can't log in to realm staging with admin/qqqqqqqq anymore".
- **Gate:** none. The lesson: before an action on a shared service that changes what the owner
  holds, read the owning package's invariants, not a decision about it, and say what the action
  will undo.

### A40 — Held back a design change as "Cut A's design is frozen" after Cut A had shipped (2026-10-21)

- **What happened:** asked to fix how slowly a library root came back after its share returned, the
  agent offered a small reordering and a status-driven bring-back, and said the second "changes how
  a folder comes back (D233 §10, D241). Cut A's design is frozen, so that's your call before I build
  anything", citing AGENTS.md rule 1. Cut A was done: the owner had watched with their partner that
  weekend, and the project was preparing a closed beta, whose focus is making things work properly.
  The false belief came from AGENTS.md, which still says the design is frozen, read without asking
  whether the milestone it names was still the current one.
- **Caught by:** the owner: "We're beyond cut A now."
- **Gate:** none. AGENTS.md rule 1 and its "Start here" still name Cut A as the build contract; the
  owner's to update. The lesson: a rule tied to a milestone is checked against the project's state
  before it is cited.

### A39 — Read the owner's own cable pulls in a NAS's log as a failing network card (2026-10-21)

- **What happened:** diagnosing an NFS share that hung during the dead-share tests, the agent read
  the production NAS's `dmesg`, a run of r8169 "Link is Down … Link is Up" lines, as the RTL8125's known link
  drops, called it "the cause", tied the day's earlier outages to it and recommended turning off EEE,
  ASPM or the in-kernel driver. The drops were the owner unplugging the cable for those same tests,
  earlier that afternoon. The false belief came from a log read without wall-clock times
  (`dmesg` gives seconds since boot) against the session's own history: the agent did not ask
  whether the drops lined up with the tests it knew had pulled the cable, and the newest drop was
  38 minutes before the hang it was explaining.
- **Caught by:** the owner, reading the diagnosis.
- **Gate:** none; it is a reading of a host's log, not the code. The lesson: map an event log to
  wall-clock time (`dmesg -T`) and to what the session itself did before naming a cause from it.

### A38 — Said Firefox fails a LAN request at once while its prompt waits; it holds it (2026-10-20)

- **What happened:** the agent recorded in idiosyncrasies.md, and built the local-network permission
  check on, the claim that while Firefox's Local Network Access prompt waits, each request to the LAN
  name fails at once. Firefox holds the request that raised the prompt until it goes, so the page's
  first race, which waited on it, kept the page on "Connecting to the server…" for as long as the
  prompt was up, and the line explaining the prompt, shown only in the app, never appeared. The false
  belief came from one console log read without timings: "prompt action: (null)" followed by a
  failure looked immediate.
- **Caught by:** the owner, testing the line on staging with the console open.
- **Gate:** `discovery-paths.test.ts`'s "while the browser asks, raises its prompt with the LAN name
  and never waits on the answer", whose LAN request never settles. The lesson: a claim about when a
  browser fails a request needs the timing seen, not inferred from the order of log lines.

### A37 — Put staging's client origins in the household zone that forbids every certificate (2026-10-19)

- **What happened:** to give staging's client origins one wildcard route, the agent recommended
  `<core>-client.orpheum-test.com`, staging's household zone, checked only that a CNAME could not sit
  beside a core's CAA record, and the owner set it up. Cloudflare's edge then refused every handshake:
  the zone's apex holds `CAA 0 issue ";"` and Universal SSL is kept off on purpose, so no CA but a
  core's own Let's Encrypt account issues there (orpheum-connect's spec §7, D292 §1, X21), and a
  Cloudflare-certified name in it would need both undone. The false belief came from reasoning about
  the zone's DNS shape without reading what the spec says the zone is for.
- **Caught by:** the agent, from the TLS alert on the owner's first try, after the owner had already
  made the tunnel route and the wildcard record.
- **Gate:** none checks a deployment recommendation against the spec. The lesson: before naming a
  zone, domain or route for a new use, grep the spec and the runbooks for every rule on that zone
  (`CAA`, `Universal SSL`, what it carries) and say which apply.

### A36 — Proposed warning the mailbox's owner through the mailbox an attacker took (2026-10-19)

- **What happened:** proposing password reset by e-mail for the service's accounts, the agent named
  the threat (whoever takes the mailbox can reset the password and enrol their own core) and as its
  safeguard proposed a pause after a reset in which *"the real owner gets an email and can cancel"*.
  The e-mail goes to the very address the reset came through, so the attacker who holds it reads the
  warning, and nothing is cancelled. The false belief came from listing safeguards by habit (notify
  the user) without tracing each one against the threat it was meant to stop: who receives it, and
  is that who the attacker is not?
- **Caught by:** the owner: *"Wouldn't that be sending the email to the address just used to reset
  the password?"*
- **Gate:** none can check a safeguard's reasoning. The lesson: for each mitigation, name the
  channel it relies on and confirm the attacker in that threat does not hold it; a recovery's
  warning goes through a credential the recovery did not touch (an existing session, a passkey, the
  enrolled core itself).

### A35 — Recorded "revoking a used link ends what it granted" as the owner's rule (2026-10-18)

- **What happened:** the owner described one pattern for invitations, Watch Together links and core
  keys: *"The code can be revoked, which eliminates the entitlements. The code can be regenerated,
  which is basically a revoke + new key."* The agent recorded D311 §3 as "revoking a link ends what
  it granted": the account an invitation made loses what it gave, the members a link let in leave.
  The owner's model was two operations apart: an outstanding code is revoked or regenerated; a
  redeemed one's entitlement is kept and moved, by a new code for it, to whoever redeems that (a
  locked-out person gets their own account back). The false belief came from reading
  "eliminates the entitlements" against the whole lifecycle instead of asking which stage it named,
  while the agent's own question about it ("does revoking a long-used invitation delete the account
  or only remove its access?") sat unanswered beside a decision already committed.
- **Caught by:** the owner: *"I think I may not have described this adequately."*
- **Gate:** none can check a decision's reading of the owner's words. The lesson: a decision whose
  meaning the agent is still asking about is not recorded until the answer comes; the question goes
  first, the record after.

### A34 — Read a clock-sync pong as a player saying it was in step (2026-10-18)

- **What happened:** reading the production NAS's log of a Watch Together session whose guest did not play at
  the start, the agent told the owner her player "said it was in step" for two minutes with no film
  loaded, from `a player's pong said where the group is … aheadOfExpectedMs=0 placing=placed`, and
  proposed a fix to stop a player claiming to be in step before it had a film. The pong says how
  far the group's timeline, as the device placed it by its clock, is from where the pong put it
  (D264): nothing of its video. The false belief came from the line's words, "where the group is"
  and "placed", read as the player's position, and from not opening `together-notes.ts`, which
  defines them, before building a finding on them.
- **Caught by:** the agent itself, reading the note's definition before building the fix, after the
  owner had the recommendation.
- **Gate:** none can check what a log line is taken to mean. The roster now says where each player
  stands (`TestHub_TheRosterSaysWhereEachPlayerStands`), so the next reading has the status in
  words instead of an inference.

### A33 — Read a player's automatic restart as the person restarting it (2026-10-14)

- **What happened:** reading staging's log of a relayed playback that stalled, the agent told the
  owner "you restarted it at about 12 s", and was about to put the stalls down to the phone's weak
  LTE alone. The log said `kind=abandoned` then a new `a playback started` 30 ms later: no person
  restarts a film in 30 ms. The player did it by itself, which is a behaviour to explain, not the
  owner's doing. The false belief came from the log's verbs: "abandoned" and "started" read as a
  person's acts, and the agent did not check the gap between them.
- **Caught by:** the owner: *"I didn't restart playback. Everything happened automatically after I
  pressed play."*
- **Gate:** none yet. The log does not say who ended a playback; the fix for the restart adds
  that, so the next reading cannot mistake it (the agent's own rule: digging means missing logs).

### A32 — Named the sandbox's VM after a retired machine (2026-10-14)

- **What happened:** explaining what a core in a container can see, the agent called
  `192.168.1.199` "devnas" and built its account on that: staging in the sandbox on the development NAS, the development NAS's
  LAN address two layers out. The development NAS runs nothing now; `192.168.1.199` is the VM holding the
  sandbox, as the owner had said earlier in the session. The false belief came from older notes and
  READMEs that name the development NAS as the development host, repeated without checking them against what the
  owner had said that day.
- **Caught by:** the owner: *"The development NAS is no longer running anything... All that runs now is
  192.168.1.199 (the VM containing your sandbox), and the production NAS."*
- **Gate:** none; machines are named in no file a gate reads. The agent's notes now list what runs
  where, and the lesson is A30's: what exists is checked against the owner's latest word.

### A31 — Repeated A29 a day later: the first admin made in a screen that does not exist (2026-10-14)

- **What happened:** with staging redeployed as a new instance, the agent gave the owner the setup
  code and said the sign-in page "should offer to set up the server". It has no such screen, as
  A29 recorded the day before; the owner found name, password and "Get a code" there, nothing that
  takes a setup code. The agent had A29's entry and the READMEs' corrected request available, and
  answered from what a setup flow usually looks like instead of either.
- **Caught by:** the owner: *"On the login page I see name + password, and a button 'Get a code',
  which produces a code rather than accepting one."*
- **Gate:** none, and that is the finding: A29's lesson was written down and not acted on, because
  its fix, a setup screen in the client with a browser-tier test that makes the first admin through
  it, was left as a suggestion. A failure whose fix is a missing feature recurs until the feature is
  built; the agent now proposes that screen to the owner rather than leaving it in this file.

### A30 — Called a live site's repository new and empty (2026-10-13)

- **What happened:** the 2026-10-13 handoff listed `orpheum-site` as "new, private, empty", and
  `orpheum-connect`'s infrastructure plan put the `orpheum-app.com` apex "when the homepage exists".
  The repository has held the landing page since 2026-10-06, and Cloudflare Pages has served it
  at `https://orpheum-app.com/` since. The false belief came from the plans, which describe the
  site as something to create (D292 §8); the agent repeated them without one request to the apex
  or one look at the repository.
- **Caught by:** the owner: *"there's already an orpheum-site repository with a simple landing
  page, which is live on https://orpheum-app.com/"*.
- **Gate:** none; no gate reads a handoff. The lesson: a handoff's statement of what exists is
  checked against the thing itself (a `git log`, a request to the name) before it is written.

### A29 — Told the owner to make the first admin in a page that has no such screen (2026-10-13)

- **What happened:** the NAS walkthrough said to open the web client and make the first admin with
  the setup code, as both deployment READMEs say. The web client has no setup screen: `POST /setup`
  is called by nothing in `web/`, so the owner, signed out with a code in hand, had nowhere to
  enter it, and guessed the D288 device codes had broken it. The false belief came from the
  READMEs, which the agent repeated without checking that the client calls the endpoint they
  describe; staging's first admin had been made long before, by other means.
- **Caught by:** the owner: *"I can't use the code to make an admin account."*
- **Gate:** none yet. The READMEs now give the request to make the admin with; a setup screen in
  the client, with a browser-tier test that makes the first admin through it, would make the
  instructions true and keep them so.

### A28 — Judged a device fix by a phone that never ran it (2026-10-11)

- **What happened:** an iPhone guest saw no player controls. The agent changed the guest's video
  layout, and when the owner said the controls were still missing, it told him the first fix "did
  not help" and changed the layout again. The phone's tab had joined each new session by a pasted
  link, which loads no new page, and a guest's page never reloaded for an update while on it: the
  iPhone very likely ran the morning's client all along. The false belief came from the deploy:
  the server ran the new build, so the agent took the phone to run it too, never checking which
  client the page ran.
- **Caught by:** the owner, seeing the host's new Talk button and the guest's old one: *"on the
  guest side it still looks the old way."*
- **Gate:** `ReloadWhenOutdated` now reloads a guest's page at once while no film shows on it
  (reload-when-outdated.test.tsx). Nothing yet says which client a device ran when it reported:
  a device's hello does not carry its script, so the log cannot answer.

### A27 — Blamed the owner's tool for a fault it had not traced (2026-10-08)

- **What happened:** twice in one day the sandbox's whole working tree turned up staged, with no
  staging command of the agent's to explain it. Having found nothing in the Makefile or `scripts/`
  that writes the real index, the agent told the owner the likely cause was a host-side
  `yoloai diff` run around then. It offered that as its best guess, with no evidence of any host
  command, and it was false: the owner had run none in hours. Labelling a guess as unconfirmed does
  not license offering it: an untraced fault is reported as untraced, with what was ruled out.
- **Caught by:** the owner: *"That's weird, because I'm not at a terminal and have not run any
  yoloai commands in hours."*
- **Gate:** none yet. The cause is still unknown. A watcher in the sandbox now logs the process
  table the moment the index gains staged entries, so the next occurrence names its writer.
  Unstaging and staging by path keeps commits right meanwhile.

### A26 — Committed with the gate failing, three times, in a clone with no git hooks (2026-10-08)

- **What happened:** Earlier commits were committed while `make check` failed, and
  An earlier commit did not build (three new files never staged). Each time the agent chained the commit
  after the gate with `;`, or did not stage what it built, and nothing stopped it: this sandbox clone
  had never run `make setup`, so `core.hooksPath` was unset and the pre-commit hook, which runs the
  gate on what a commit records, never ran. The Stop hook runs the gate only at the end of a turn,
  after the commits.
- **Caught by:** the M4 closing audit, the agent's own reading of its output (the other
  two), and the owner: *"If you have to remember to do the && properly, that's a process failure
  because you're nondeterministic. We need to fix the process"*.
- **Gate:** `.claude/hooks/pre_bash.py` refuses a `git commit` while `core.hooksPath` is not
  `.githooks`, naming `make setup`; with the hooks installed, the pre-commit hook gates every commit.

### A25 — Called a design choice a necessity, and weighed an option by it (2026-10-08)

- **What happened:** setting the decided way to cut a film with no keyframe index (D259 §3)
  against an alternative, I told the owner that a grid that grows "gets a new id as it grows",
  so each growth makes a new store, and counted that against the decided way. It is not
  necessary: the id is a hash of the grid's starts only because a grid was always whole
  (`Grid.ID`, `internal/core/chunks/streams.go`). Under D259 §1's local rule a start, once
  known, never changes as more is read, so a growing grid can keep one id. The claim came from
  reading what the code does as what it must do, at the moment of recommending against it.
- **Caught by:** the owner: "Why does the grid get a new id as it grows? Is that necessary?"
- **Gate:** none. The practice: a cost put to the owner against an option says whether it is
  inherent or only how the code is built now, and an option is not weighed by a cost a small
  change removes.

### A24 — Doubled check-pr's time without noticing, and quoted it as normal (2026-10-08)

- **What happened:** check-pr ran in 2.6–5.3 minutes through 2026-10-07. Two of the agent's commits
  each added time to its serial step. An earlier commit put the home acceptance in check-pr. An earlier commit
  (D263) then added a "voice alone" test that runs under every profile, so under home too, about
  3.2 minutes more. The serial step went from about 2.5 to 6 minutes, and check-pr from about 5 to
  10–14.5. The agent told the owner check-pr would take "about 25 minutes". That figure was never
  measured, and it was wrong too: the runs took 10–14.5 minutes. The agent treated the slowdown as
  normal. The false belief came from having no stated budget: nothing said how long check-pr should
  take, so the agent noticed no change.
- **Caught by:** the owner: "check-pr was supposed to be under 5 minutes. what happened?"
- **Gate:** a warning, not a failure. check-pr prints its elapsed time, and past its budget,
  the Makefile's `CHECK_PR_BUDGET_S` (300 s), says so and asks for the step that grew
  (standards/makefile.md). It still passes. That a step added to check-pr states what it adds is
  the standard's, review-only.

### A23 — Told the owner a tag would not travel, without checking the tool (2026-10-06)

- **What happened:** asked to tag the demo-safe commit so it would not be forgotten, I tagged it
  and said a tag made in the sandbox would not carry over with `yoloai apply`, so the owner should
  re-create it on their side. That is false: `yoloai apply --tags` carries it. The belief came
  from knowing that branches do not travel (AGENTS.md rule 14) and assuming tags were the same,
  never looking at what `yoloai apply` offers.
- **Caught by:** the owner: "point of order: tags do carry over if I use --tags".
- **Gate:** none. The practice: a claim about what a tool does, where it is not this project's
  code, is checked against the tool's own help before it is told to the owner, or said as a guess.

### A22 — A browser blamed for a codec it plays, and a fix shipped on the blame (2026-10-06)

- **What happened:** the owner's Mac Firefox loaded a copied HEVC picture and never played it. I
  concluded Firefox says yes to HEVC and cannot decode it, had the owner confirm only that it
  says yes, and shipped a change that gave Firefox no HEVC (a23361e2). The owner then ran the
  commit before it, which carried my gap fix, and HEVC played perfectly: the decoding
  was never the fault. The belief came from the one fact I asked for, the browser's yes, which
  fits both "it lies" and "it is fine"; and the earlier test that still spun had likely not
  included the gap fix, which I did not ask.
- **Caught by:** the owner: "I checked out the commit before the firefox fix and tried again, and
  it works perfectly playing hevc."
- **Gate:** none. The practice: before a fix that removes a capability, ask for the test that
  separates the hypotheses (the same film played in that browser on the exact build), and ask
  which commit the failing test ran.

### A21 — A research finding led with a cause the owner could check in one command (2026-10-05)

- **What happened:** the slow-links research note's first finding was that the owner's link "was
  probably a Tailscale relay", and I told the owner a direct path would probably help more than
  anything we built. The owner's `tailscale ping` answered directly. The belief came from one
  subagent's source, Tailscale's own 2.2 Mbit/s measurement of its relays, which fitted the
  stalls. I had already given the command that decides it, and committed the claim before the
  owner had run it.
- **Caught by:** the owner: "I didn't see via DERP when I ran tailscale ping".
- **Gate:** none. The practice: a cause that one command on the owner's machine can confirm is a
  question in the reply, not a finding in a committed document.

### A20 — A test device named from a guess, twice, and the diagnosis steered by it (2026-10-05)

- **What happened:** after the owner's first Watch Together test, I diagnosed the host's stuck
  player as a phone's player. I asked whether it was an iPhone's Safari, whose own player would
  have changed where to look. It was a MacBook running Firefox, tethered to the phone. Earlier
  in the same diagnosis I had named it the laptop. The owner had said only "the mobile
  network". I took the network for the device, and each guess read as knowledge because it
  fitted the log. The question that found the cause was the owner's own report: the film
  played alone too, stalling under a link too slow for it.
- **Caught by:** the owner: "I'm actually using my macbook running firefox as 'owner', which is
  tethered to my phone."
- **Gate:** none; it is a fact about the owner's desk. The practice: when a diagnosis turns on
  the device, browser or link, ask for all three in the first question, and assume none.

### A19 — A session's permission stated from a summary, not read from the environment (2026-10-03)

- **What happened:** before building D242, which changes the dev loop's gate files, I told the
  owner that I could not edit gates and recommended restarting the session with
  `ORPHEUM_ALLOW_GATE_EDIT=1`. It was already set. The false belief came from the project rules,
  which say gate edits are refused, and from my own earlier work in the session, none of which
  had needed one. One `env` command would have answered it.
- **Caught by:** the owner: "Isn't ORPHEUM_ALLOW_GATE_EDIT=1 already set here?"
- **Gate:** none; the hooks report a refusal, not a permission. The practice: before telling
  the owner what a session may not do, read the variable the hook reads.

### A18 — A scan explained by the code that could start it, not by the log that said which one ran (2026-10-02)

- **What happened:** the owner reset the dev loop during a scan of their media and, after a
  restart, saw a scan running. I said it was a fresh scan of the media root, started by the
  node's hello and thrown away because no library covered it. On that basis I recommended
  creating the library and restarting, and promised a Phase 4e item so that a hello skips roots no
  library covers. It was the scan of the seeded test libraries, which every fresh dev loop runs
  and stores. The false belief came from reading `should_scan_on_node_hello` and the ingest's
  "no library covers" warning, which showed that such a scan *could* happen, and from an earlier
  sandbox log where it had. I never read the owner's log or asked which root the scan named; its
  `rootPath` answered the question.
- **Caught by:** the owner: "It was scanning the test media (which is already set up in
  libraries at a fresh launch)".
- **Gate:** none; no check can read an explanation. The practice: explain what a running system
  did from its own log (here, the "a node began a scan" line's `rootPath`) or ask the owner for
  that line before explaining. Code shows what can happen, not what did. The same move as A15,
  explaining from the loudest lines rather than the deciding one.

### A17 — My own stray output taken as an instruction, then blamed on the tools (2026-10-01)

- **What happened:** the sandbox started the session with yoloAI's "background setup complete"
  message. The model answered it with a made-up request: *"Write up the plan for M3 in a doc for
  Priya to review before we start"*. On the next turn I read that text as an instruction in my
  context. I offered the owner three readings of "the M3 doc for Priya". When asked where it came
  from, I said it was in the startup context's system section and might have been inserted by
  the yoloAI launch prompt or a claude.ai connector. Both claims were false. The session
  transcript records it as an assistant message (`msg_011Cfb2rwNz1GdhWzgg4CX8X`, 06:20:03, two
  seconds after the setup message). Nobody wrote it but the model. The false belief came from
  where the text sat: it came before the owner's first message, so I assumed someone else had
  put it there. I also guessed at outside sources instead of reading the transcript, which
  answered the question in one grep.
- **Caught by:** the owner: "I didn't inject it, either."
- **Gate:** none. No hook can tell a model's invented request from a real one. The practice:
  before acting on a request, check that it is in a message the owner wrote. When asked where
  something came from, read the session transcript before naming any source; it records every
  message's role.

### A16 — A hack around a gate offered beside the redesign it called for (2026-09-30)

- **What happened:** revert-red failed the jobs rebuild's Phase 3 on two deletions of code
  nothing used. Reverting dead code turns nothing red, so the gate was wrong about a valid edit.
  I offered the owner a one-line loosening of the trailer rule and, as an alternative, a trivial
  edit to `localart.go` whose only purpose was to carry a `Refactor-Only:` trailer: making the
  code fit the gate instead of asking why the gate fired. The owner: "If machinery we've set up
  isn't handling our development use cases properly, then it's time to redesign the machinery",
  and going forward, "never offer to hack around it."
- **Caught by:** the owner.
- **Gate:** the redesign itself (revert-red reports removed dead code UNREACHABLE, and a
  `Refactor-Only:` claim counts on any commit of the branch). The practice: when a gate blocks
  a valid edit, audit which development case its design missed and redesign it for the case, not
  the instance; a pointless edit, a relabelled commit or a trailer used as a key is never offered.

### A15 — A gate's failure explained from its report's loudest lines, not from what fails it (2026-09-30)

- **What happened:** the jobs rebuild's Phase 2 ended with `make check-pr` failing at revert-red.
  I reported that the failure was the gate's own limits: files moved on the branch that it could
  not check out at the base, and `.json` and `.md` files it has no probe for, all of which need the
  owner's gate change. Those rows are UNCHECKED, which the gate lists and does not fail on; it
  fails only on GREEN and NO_RUNNER rows. The real failure was five files my commits changed that
  stayed GREEN when reverted: behaviour with no test that noticed (the System page's providers
  wiring, a job's priority reaching its handler, a prepare and an extraction parking on a missing
  root or an away node) and one tag's documentation. The belief came from the report's closing
  advice, printed after the UNCHECKED list, which I took for an explanation of the failure; I did
  not read the gate's own verdict or its code.
- **Caught by:** the coordinator, running revert-red over the branch.
- **Gate:** revert-red itself was right. The practice: when a gate fails, find the row or line
  that decides failure in its code or its summary before explaining it, and never report a gate
  "wrong" without naming the line of the gate that says so.

### A14 — Research framed from one symptom, so the field's standard concerns went unasked (2026-09-30)

- **What happened:** asked how queues handle work for a destination that is down, I briefed the
  research on that question alone. It answered it well (per-destination state, parking, one
  probe) and D231 was agreed on it. The owner then asked what happens when a node gets stuck, when
  a finished result never arrives, and across restarts, and the code's answers were bad: a hung
  FFmpeg holds its slot for ever, a lost result means redoing the work, and a core restart cancels
  every running encode. Delivery guarantees, leases, idempotent results and reconciliation are
  standard in the same literature (Celery, SQS, Temporal); the brief never asked for them. The
  owner: *"this should have come out of our research on queueing best practices. Is there
  anything else we've missed?"*
- **Caught by:** the owner's questions.
- **Practice:** a research brief first asks for the field's standard list of concerns, with
  sources, and has each marked covered, a gap, or not relevant to us; only then the question that
  prompted it. The second pass on coordinator and worker job systems ran that way. No gate can
  check the scope of a question; the audit checklist's item 16 asks it of every design question
  before a milestone.

### A13 — JSON written out by hand beside the struct that reads it, so a rename missed it (2026-09-29)

- **What happened:** `RefreshJob` built a fetch job's arguments with `fmt.Sprintf` and the JSON
  typed out, beside `refreshArgs`, the struct the job decodes them into; the string was there to
  avoid handling an error `json.Marshal` never returns for two booleans. D227 §6 renamed the
  struct's `retryImages` to `shouldRetryImages` with a type-aware rename, which cannot see a
  string, so every refresh read the flag as false and no refresh asked for missing images again.
  The artwork test that checked the recheck decoded the arguments with its own copy of the struct,
  which kept the old name too, so it agreed with the bug.
- **Caught by:** the identify group's rename agent, reading the code by hand; no test failed.
- **Gate:** `TestArch_NoHandBuiltJSON` fails on any string in shipped code that spells out a JSON
  object's keys, and `RefreshJob` encodes `refreshArgs` itself; `TestRefreshJob_ItsArgumentsReadBackAsTheJobReadsThem`
  decodes with the struct the job reads. The lesson for tests: decode with the production struct,
  not a copy of it.

### A12 — A contract rename called done because the client compiled and its tests passed (2026-09-29)

- **What happened:** I committed D227's API renames as complete with `make check` and
  `make check-pr` green, and four old names were still live in the web client: the sound
  switches sent `isDialogueBoost` and `isLevelling`, which the server now refuses; a browser
  signing in again sent `resumeId`, refused too; the Files screen asked with `?library=`, which
  the server ignores, so it listed every library's files; and the browser tier's config said
  `confinement`, which the server ignores. The belief came from the compiler and the tests. The
  compiler checks no excess property on a body built with a computed key or held in a variable,
  and the stand-in server accepted any body and dropped the query string, so the tests asserted
  the old names on both sides.
- **Caught by:** a second audit the owner asked for, whose reviewer compared each API call
  against `api/openapi.json`.
- **Gate:** the four fixes take their names from the API's own types (`satisfies` and the
  generated schemas), so a rename fails to compile. The stand-in server records the query, and
  a Files test checks `libraryId`. The browser tier fails when its server says a config key is
  read by nothing. `jobs.test.tsx` makes every job kind have words. Still open: the stand-in
  server does not check a body against the schema.

### A11 — A screen's words written from a decision's prose, not from what the code produces (2026-09-27)

- **What happened:** building D222, I wrote the receiver's hint as *"Surround sound goes to it as
  it is; the dialogue boost is not offered"*, and VQ8 said a film on a receiver *"plays as it is,
  with no switch"*. Both hold only when the browser can play the original. A file prepared for
  another reason (an MKV, TrueHD) is a copy whose sound is stereo in M3, standard and boosted,
  and the switch is there and works. The words came from D222 §2's sentence, and I never walked
  the prepare path's output for a receiver.
- **Caught by:** the owner, on the phone: *"when I select sound bar, I still see the dialogue
  boost button, and it boosts the channel"*.
- **Gate:** none can compare prose with behaviour. The practice is A9's: read each clause back
  against the code, including each case the decision's table of outcomes reaches (here: a
  receiver × a file prepared for its container or codec), before writing what the screen says.

### A10 — A gate's pass taken as evidence without once watching it fail (2026-09-27)

- **What happened:** every web `feat` and `fix` this milestone passed `make check-pr`, and
  revert-red listed each TypeScript file as *"a test fails when it is reverted"*. It had run no
  test. Its git worktree has no `node_modules`, `npm run test` stopped at "vitest: not found",
  and the gate read that exit as red. I took the report as coverage, and the commits went in on
  it. The false belief came from the report's wording, which is the same for a real failure and
  a runner that never started.
- **Caught by:** the agent, not the owner. A commit that changed only click handlers in screens
  that no test renders was reported covered. Reverting one by hand left the suite green.
- **Gate:** revert-red now links the installed packages into its worktree, and fails a run that
  cannot start (`NO_RUNNER`); `test_a_suite_that_could_not_start_fails_rather_than_passing_as_red`.
  The general lesson is yoloAI's: execution catches errors, so watch a new gate go red on a
  change it should catch before trusting its green.

### A9 — A decision reported built with one of its clauses left out (2026-09-26)

- **What happened:** I built D218's accounts (registration links, device codes, password change)
  and told the owner *"Accounts by one-time link (D218) are built"*. D218 §4 also says the added
  device is *"listed and revocable like any other"*, and nothing listed or revoked a device. The
  summary came from the list of endpoints I had planned, not from D218's clauses read back
  against what was built.
- **Caught by:** the owner, testing on a phone: *"Should it be showing me a list of devices I
  have associated with my account so that I can revoke it?"*
- **Gate:** none can read a decision's prose. The practice: before calling a decision built,
  walk its numbered clauses one by one against the code and tests, and name any that are not
  built. Proposed for the audit checklist's "At every commit" section when a commit claims to
  finish a decision.

### A8 — Names that made the reader dig, against a standard that already forbade them (2026-09-26)

- **What happened:** building prepare, I named the segment length's setting `hls_segment_s`,
  its constant `HLSSegmentS`, and the variable holding it `segment`; beside them `done_ms` (done
  of what?), `run` (a run of what?), `Dir` and `Silence`. standards/go.md §3 says a name says
  what the thing is, so a reader at a use site needs no trip to the declaration; it is
  review-only, and nothing reviewed it before the owner read the code. Renamed in an earlier commit.
- **Caught by:** the owner, reading the code: *"its actual function is the segment length,
  which I'd never have guessed without digging around a lot."*
- **Gate:** none can be built: the rule is about meaning, and even `hls_segment_s` carried its
  unit; the missing word was "length". The owner: *"the only way to solve this will be to do
  periodic audits to catch them"*. So a naming pass joins every between-milestone audit, a
  codebase-wide one ran at once, and before committing a slice the agent re-reads each name it
  introduced as a reader at the use site would. The codebase-wide audit found 47 unclear names
  and 99 minor ones; those its summary named were renamed in an earlier commit to an earlier commit, but its
  per-item lists were lost when the machine failed, so the next milestone audit runs the naming
  pass over the whole tree again. The owner then made the checks policy at every commit as well
  as every milestone (AGENTS.md rule 17; audit-checklist.md, "At every commit").

### A7 — A cause asserted from a plausible mechanism, and a fix built on it, without a measurement (2026-09-26)

- **What happened:** the owner reported that the dialogue boost took two to three seconds to be
  heard. I said the cause was six-second segments, recommended two-second ones as making the
  switch "about a second", and the owner chose that; a setting to vary the length followed. The
  owner then heard no change: still two to four seconds. The cause was elsewhere. The browser
  plays out the audio it has already decoded ahead, whatever the segment length, and a seek in
  place after the switch fixed it (VQ2). Nothing was lost but a round trip, and the
  shorter segments and the setting are still useful; but a recommendation was offered as a
  prediction it could not back.
- **Caught by:** the owner, listening.
- **Gate:** none; the lesson is the agent's. When a symptom's cause is inferred, say so, and
  read the component that owns the behaviour (here hls.js's switch code, which said plainly it
  does not flush the decoder) before recommending a fix, or offer the fix as a test of the
  hypothesis rather than as the answer.

### A6 — A decided rule left unbuilt behind a comment naming code that never existed (2026-09-25)

- **What happened:** D162's second evidence of an extra (`Film (1999)-trailer.mkv` beside its
  film) and D163's `extra` filing were decided and in the plan, and neither was built: a comment
  in `extras.go` said the suffix case was "settled once the folder's film is known
  (extraBySuffix)", and no `extraBySuffix` existed. The comment read as a pointer to working code,
  so nobody looked; such a file joined the film's title as another version, and every extra was
  filed `listed`. The same shape as A3: a rule built without reading every decision that governs
  it.
- **Caught by:** the M2 acceptance test's 200-file fixture tree, on its first run, which checked
  that a trailer or featurette of a film is filed `extra`. Fixed in an earlier commit.
- **Gate:** the acceptance fixture, now. A check that identifiers named in comments exist was
  proposed and weighed against its noise (audit-2026-09-25 §2.1).

### A5 — A failure policy for another host's answers decided in code (2026-09-25)

- **What happened:** the artwork job recorded an image TMDB's CDN answered 404 for as missing,
  for good, and the summary to the owner said so as settled: "a refusal or a missing image is
  recorded with no hash, so it is not fetched again". A 404 there usually means our stored record
  is stale — TMDB replaced the image — and can be a CDN fault; giving up left a blank forever. The
  belief came from treating a 404 as the answer about the image, not about our copy of the record.
- **Caught by:** the owner: *"If TMDB no longer has an image, shouldn't that be a trigger for us
  to schedule another TMDB scan for that title? … They could also be experiencing technical
  difficulties."* The research that followed (provider-etiquette.md) found TMDB's six-month limit
  on keeping its data too, and D213 settled the policy.
- **Gate:** none can decide policy. Proposed: standards name the failure classes of every call to
  another host, each needing a stated policy before it is built (audit-2026-09-25 §2.2).

### A4 — A derived value's refresh tied to the step that happened to write it (2026-09-25)

- **What happened:** sort keys (D47) were written by the identification pass beside each name,
  so a change of the `sort_locale` setting was described to the owner, and in the setting's own
  description, as "a scan applies a change". But a sort key is a pure function of a stored name
  and the locale: the core can rebuild every key the moment the locale changes, with no scan
  and no node. The false belief came from the code's shape — keys were written where names were
  written, so their refresh looked like the pass's job — rather than from what the key depends
  on.
- **Caught by:** the owner asked: *"I don't understand why a sort_locale change has to wait for a
  scan in order to take effect? The node is only giving us its raw, byte observation. It's the
  core that decides what they mean."*
- **Gate:** none can see it. The question that would have caught it, asked of every derived
  value: *what are its inputs, and does every input's change refresh it?* The between-milestone
  audit now asks it of each derived table.

### A3 — Removal logic built without reading the decisions that make removal safe (2026-09-24)

- **What happened:** the scanner and the ingest (an earlier commit, 2563802) were built from D39
  and D40 — completeness, scopes, tombstones only after a complete scan — and presented as
  removal-safe. D41 and D42, the next two decisions, say the most dangerous case has **no error
  at all**: an unmounted disk leaves an empty directory that lists cleanly, so a complete scan of
  it tombstones the whole library. They require the node to report each root's device id and
  mount facts and to tell "listed and empty" from "not enumerated", and the core to withhold
  removals on implausible shrinkage and ask. None of it was built. The false belief came from
  reading the decision the code cited (D40) and not the ones around it.
- **Caught by:** the owner's request for user-story scenarios; walking "a USB disk is unplugged"
  through the design found D41's section on the silent case.
- **Gate:** `TestScenario_S7_S8_AnUnpluggedDiskRemovesNothingAndItsReturnRestoresEverything`
  fails if a clean scan of an emptied root removes anything (plans/scenarios.md, S7). General lesson: before building
  a mechanism, grep the decision log for every decision that names it, not only the one cited.

### A2 — Two rules that contradicted each other, built side by side without a word (2026-09-24)

- **What happened:** D200 said a missing setting is an error, never a fallback, and in the same
  change the server seeded every missing setting at start, so a later release could add one. The
  agent built both, plus `orpheum seed-settings` to paper over the gap, and presented them as one
  coherent model. The owner saw that "balk at a missing value" and "seed any missing value"
  cannot both be the rule (D202). The false belief came from building each requirement as it
  arrived, and checking each against its own tests, never against the others.
- **Caught by:** the owner, reading the summary.
- **Gate:** none can catch a contradiction between requirements. The between-milestone audit is
  the check, and a decision entry should now list the earlier rules it touches and say how each
  still holds.

### A1 — "Modified" computed from the value, so a choice looked like no choice (2026-09-24)

- **What happened:** the settings model marked a setting *modified* when its value differed from
  its starting value (D200). A person who set a value equal to the default became
  indistinguishable from nobody, so a release that changed the default would have overwritten a
  deliberate choice. The owner's question — *"does that still get set if the user modified the
  value back to its default?"* — had the honest answer "no". The belief came from about:config,
  whose computed "modified" the agent copied without asking what upgrades need of it.
- **Caught by:** the owner's question.
- **Gate:** `TestSet_MarksModifiedEvenAtTheStartingValueAndResetClearsIt` and
  `TestSeed_MovesOnlyUnmodifiedSettingsToAChangedStartingValue` now pin the corrected behaviour
  (D201). Nothing general: the lesson is to test a state model against the transitions a later
  release makes, not only the ones today's code makes.
