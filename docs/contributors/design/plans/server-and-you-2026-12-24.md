# Plan: Server and You, one job for each page

Where it stands: [status.md](../../status.md), row `server-and-you`.

The owner's answers to the fit report, 2026-12-24: "take your recommendations".
Recorded as D830–D839, one for each area (§5's table).

Depends on: [ui-revamp-2026-12-19.md](ui-revamp-2026-12-19.md), whose rail, Server entry and You
menu (D755) these pages hang from.

Blocks: nothing recorded.

Source: a design package the owner made with a design agent on 2026-12-24, kept in
[`design/research/server-and-you-2026-12-24/`](../research/server-and-you-2026-12-24/README.md): the
rulings (K1–K76), the inventory of what each page shows and where it goes, what needs the admin
(`problems.md`), the addresses, what is out of scope, the independent audit, the playbook and the
eight slice briefs. The mockups are in the operations repository at
`orpheum-ops/design/server-and-you-2026-12-24/` (`overview.png`, `overview-trouble.png`,
`phone-overview.png`, `libraries.png`, `people.png`, `network.png`, `network-unlinked.png`,
`updates.png`, `settings.png`, `settings-warning.png`, `settings-advanced.png`, `diagnostics.png`,
`phone-server.png`, `account.png`, `devices.png`, `this-device.png`, `phone-you.png`,
`phone-devices.png`, `posters.png`), because their invented names are refused by the media-name
gate. The rulings are the specification; D830–D839 hold where the owner changed them against the
code or an earlier decision, and win over a brief where they differ.

## 1. The owner's answers to the fit report (2026-12-24)

The fit report (`/yoloai/files/server-you-fit-report-2026-12-24.md`, outside the repository) read
the package against `main` on 2026-12-24, since the package's base commit is not in the repository.
The owner took every recommendation.

1. **The five server pieces the package does not name** go in their slices' server steps: a disk id
   and role for each folder (K13) in 6a; a backup-failure attention kind (K47) in 4; an at-home flag
   on `/me` (K43) in 3; a route answering the scrubbed details text (K61) in 6a, by making and then
   deleting a problem report as brief 6 proposes; a route for one machine (K17) in 6a.
2. **Attention kinds that change group change both ends** of `AttentionPagesBody`, with no shim
   (D85; API breaks are fine in beta): `certificateMissing` to Network, the Trakt kinds to Settings,
   and `failedFiles` to `librarySetup` if it is not there.
3. **Every decision the package overrides is amended**, the report's additions with INTEGRATE's:
   D184 §2, D277 §2–3, D278, D450 §1–2, D595 §8, D231 §12, D778 §2, D528 §1, D138, page-state.md's
   Show advanced key, and D292 §6 kept (answer 4). K51's wall is a `ConfirmDialog` with a plain main
   button, so ui.md rule 8 stands. An unread setting is never a problem (K57), so it leaves Needs
   you, and ui.md rule 13 is amended to say so.
4. **D292 §6 stands:** everyone sees the core's home address, sessions signed in by code included.
   K72 and K73 are narrowed to match (D838 §3).
5. **The settings K50 leaves out:** `inProgressAfterPercent` in Household; `backupAgeWarningHours`
   beside the backup frequency on Updates and backups; the TURN and own-relay secrets shown
   read-only under Services as "made by this server".
6. **What the code shows and the inventory does not** is kept as it is now (§3's list). On Network a
   warning goes outside Connection details (K42) and everything else inside it.
7. **Test-Weakened is approved once**, for §4's table. Each commit names the tests it changes in its
   trailer, citing this answer.
8. **The posters are the owner's, dedicated to the public domain (CC0),** with a NOTICE beside them
   where they land (§6).

Settled already: `account.test.tsx:268` says the away switch is "off by default" while serving
`adminAway: "never"`; the server follows D606. Only the test's name is stale; slice 3 renames it.

The owner's changes to the package, the same day:

- The owner's own poster pictures replace the package's drawn ones (§6).
- Slice 6 is two: 6a the server, 6b the client.
- Test-Weakened is collected once (answer 7).
- **The owner looks once, at the end**, not at each slice. Each slice still passes `make check` and
  commits.
- The decisions are one for each area (§5).

## 2. How it is built

By [PLAYBOOK.md](../research/server-and-you-2026-12-24/PLAYBOOK.md), which runs the 2026-12-19
playbook's stages and gates with `K` for `R`. Each slice starts by reading its brief against the
code and this plan; its plan gate puts to the owner what it would delete and any conflict found. The
look gate runs once, over the whole batch, before the owner's look.

**Server work goes in a worktree** and lands before the client that reads it: the at-home flag
before slice 3's client, the backup-failure kind before slice 4's, all of 6a before 6b.

**The inventory is the safety net.** A slice deletes a component only when every row it holds, and
every part §3 places, is done.

**Readable states only a device shows** are VQ items: the repository has no screenshot tests.

**Citations to chase as each slice lands.** The web client's README, ui.md's catalogue and rule 13,
`docs/users/` and the architecture map describe System, Needs attention, Settings' sections and the
Account page as built, and cite D225, D277, D450, D509, D538 and D725; each is changed with the
slice that changes the code it describes, never ahead of it.

## 3. Build order

Each slice's brief is in the research folder; what follows is what the answers change in it.

**Slice 1. Cut** ([brief](../research/server-and-you-2026-12-24/briefs/slice-1-cut.md)). As the
brief: the links across System's top, the MPTCP note (D831 §6), outside services' rates, the copy of
Update and the pointer to Network go; passing checks fold.

**Slice 2. Settings** ([brief](../research/server-and-you-2026-12-24/briefs/slice-2-settings.md)).
K50–K57 as D836 has them: the wall a `ConfirmDialog`; `inProgressAfterPercent` in Household; the
TURN and own-relay secrets read-only under Services; unread settings at Advanced settings' foot, out
of Needs you; the Show advanced key deleted and the "Ask me each time" key added (page-state.md).
Upload speed, the router port, the backup frequency and the update check stay on the short page
until slices 3 and 4 take them.

**Slice 3. Network** ([brief](../research/server-and-you-2026-12-24/briefs/slice-3-network.md)).
*Server:* the at-home flag on `/me`, so the away switch can say it is changed only from home (K43).
*Client:* both states (K40), the one sentence (K41), the warnings outside Connection details (K42),
the away switch from the account page (D834 §4), upload speed and the router port (K44), the address
at home and the house's network from System. `account.test.tsx:268`'s name is corrected.

**Slice 4. Updates and backups**
([brief](../research/server-and-you-2026-12-24/briefs/slice-4-updates-and-backups.md)). *Server:*
`lastCopyFailure` becomes an attention kind, in the `update` group until 6a. *Client:* `/update`
whole (its check switch exists already), Backups from System, `backupAgeWarningHours` beside the
frequency, "Backups stay on this server" as advice (K48).

**Slice 5. Libraries**
([brief](../research/server-and-you-2026-12-24/briefs/slice-5-libraries.md)). *Server:* only
`failedFiles`'s group, if it is not in `librarySetup` (`scansLimited` and `scansUnmatched` are);
`needs_attention_pages_test.go` changes only then. *Client:* as the brief.

**Slice 6a. Overview and Diagnostics, the server**
([brief](../research/server-and-you-2026-12-24/briefs/slice-6-overview-and-diagnostics.md), "Server
work"). The checks' sentences; the disk id and role for each folder (K13); the attention groups
become the entries' (`problems.md`), both ends; the new kinds (a new problem report, stuck work, too
slow to convert, many wrong links over the owner's threshold); the route for one machine (K17); Copy
details by making and then deleting a problem report (K61); the routes in `routes.go` and
`client-routes.json`. The plan gate asks the threshold, the checks' sentences and what Overview's
count counts.

**Slice 6b. Overview and Diagnostics, the client** (the same brief, "Build"). Overview (K10–K14),
Diagnostics' index and pages (K60–K66), the locked machine (K17); System, Needs attention's sections
and Developer's page go.

**Slice 7. People** ([brief](../research/server-and-you-2026-12-24/briefs/slice-7-people.md)). As
the brief (D833).

**Slice 8. You** ([brief](../research/server-and-you-2026-12-24/briefs/slice-8-you.md)). As the
brief, with K72 narrowed (D838 §3) and the posters of §6.

**Stage F. Final.** As the playbook, then the whole audit checklist (AGENTS.md rule 17), then the
owner's one look.

### Where the parts the inventory leaves out land

Kept as they are now (answer 6), in the slice that moves their page:

- **System's parts (slices 1, 3–6):** a disk not measured and each node's disks, This machine; a
  provider not answering, beside its key in Settings; an unread path's owner, group, mode and text
  and the unknown-node and damaged-file fixes, the library's page; held-back removals' "more" count,
  explanation and removal problem, the library's page; retiring a node's problem and busy state, the
  card's states, the readers' limit control, an unconfined node and a kernel too old, This machine;
  the certificate's "none yet", Connection details; resource use's "none", Resource use; the
  reachability check's time and failure detail, Connection details; backups' asked, none yet, the
  Make dialog and `includeKey`'s warning, Updates and backups; problem reports' reporter removed,
  the sound offset's readings and "copied", Problem reports; the videos' Rebuild, the Debug drawer;
  the encoding verdict, the card list and the guide, This machine.
- **Update's page (slice 4):** Check now and its two answers, the digest and route steps, the
  compose steps for each NAS, a newer compose file and the update's standing, all on Updates and
  backups.
- **Network's page (slice 3), which has no rows:** the problems among them, outside Connection
  details: connecting, needing an invitation, a stale or damaged document, removed, a copy refused,
  stood aside with Ask again, a key changed elsewhere, a deprecated protocol, a home port exposed,
  the relay's failed test, the house network's refusals, a guess that may be wrong, an address
  refused. The rest inside: the opening line, Connect and Link another way whole (K40), the
  name-and-password form, from anywhere, the account link, trust and fingerprint, the realm, the
  heartbeat, identity, Change key, Leave with its confirm, reach, published names, dead ends, the
  home address, port mapping, WebRTC paths, the house networks, the relay paired and its pairing,
  the house network section with its restart, the address at home set by a removed admin.
- **Needs attention and its per-page sections (slices 1, 6):** arrival on the first line and Back,
  on Overview; each page's own Needs you (Settings, keys, Jobs) stays on that page; the "more" and
  unplaced counts, said once.
- **Settings (slice 2):** search results naming their heading and "none found", on Advanced
  settings; the keys' warning, on Services; the link to Network; arrival on an advanced setting
  skips the wall (K55).
- **Jobs, Files with problems, Needs a match, Unexplained failures (slices 5, 6):** every state
  listed, kept on its page.
- **Libraries and People (slices 5, 7):** a folder inside another library's, rescan help and its
  count, none yet, "Scanning", the watch summaries; a person's away key dropped, rename with
  password, own link revoked, reset links; roles as now.
- **You (slice 8):** every Trakt state on Account; every activation state on Devices, and Home after
  a cast starts; Switch household on Account; Library order's states; This device's explanatory line
  and its link to the timing page.

## 4. Tests a slice deletes or changes (approved once, answer 7)

Each commit names the tests it deletes or changes in its `Test-Weakened:` trailer, citing answer 7
and the ruling that removes what they tested. Paths are under `web/apps/web/src/`.

| Slice | Tests |
| --- | --- |
| 1 | `system.test.tsx:573-599`, `:472`, `:602`, `:610`, `:436`; `security-update-note.test.tsx:317` |
| 2 | `settings.test.tsx:366-404`, `:438`, `:497-534`; `settings-index.test.tsx:29,62`; `settings-pages.browser.test.tsx:197`; `renamed-keys.test.ts:49-56` |
| 3 | `system.test.tsx:184`, `:541`; `account.test.tsx:111`, `:267-321`; the system-network, address-at-home and reachability tests |
| 4 | `system-backups.test.tsx`'s placement; `settings.test.tsx:366` |
| 5 | `system-waiting.test.tsx:55,86,97`; `filing-report.test.tsx:49`; `navigation-places.test.ts:210,219`; `system.test.tsx:119`; `needs_attention_pages_test.go` only if a kind moves |
| 6a, 6b | `system.test.tsx`, 24 cases; `unknown-failures.test.tsx:118,207`; `attention-lines.test.ts:59,71,80,95`; `account.test.tsx:104`; the home-imports and cast-start-sign tests that import `developer.tsx` |
| 7 | none expected; check `people-dialogs`, `people-invitations` and `admin-dialogs.browser` |
| 8 | the switch-user tests, in many files; `account.test.tsx:104,111,209,231` |

Line numbers are the fit report's, against `main` on 2026-12-24; a slice's plan names them afresh.

## 5. Decisions

| Area | D-number |
| --- | --- |
| The two lists, and what every page follows (K1–K7) | D830 |
| Overview (K10–K17) | D831 |
| Libraries (K20–K25) | D832 |
| People (K30–K33) | D833 |
| Network (K40–K44) | D834 |
| Updates and backups (K45–K48) | D835 |
| Settings (K50–K57) | D836 |
| Diagnostics (K60–K66) | D837 |
| You (K70–K76) | D838 |
| The build | D839 |

## 6. The example posters (K76, slice 8)

The owner's own pictures replace the package's drawn ones (the owner, 2026-12-24). They are in the
cache at `/yoloai/cache/design-server-you-2026-12-24/posters/fake_movies_package/`: twenty folders,
each a poster picture with an NFO file beside it.

- **Fourteen ship**, the most a row holds (`postersARowOf`): slice 8's plan gate picks them and
  their order, varying the names' length.
- **Each is resized to about 400 × 600 and kept as WebP**, in the web client beside the This device
  page (slice 8 names the folder), never fetched from the server.
- **The name and the year are separate fields**, in a locale file, so a translator may change them.
  The NFO files are an optional source for a caption; nothing else of them ships.
- **They are dedicated to the public domain (CC0),** said in a NOTICE beside them.
- **The owner has checked that no name is a real film's.** Should the media-name gate refuse one,
  its line in `scripts/media_names.allow` is the owner's to add, a gate file with `Gate-Changed:`.

The twenty, as name and year:

| Name | Year |
| --- | --- |
| Midnight Protocol | 1982 |
| Stratosphere Three | 1976 |
| The Abyssal Reach | 1998 |
| The Amber Mercenary | 1987 |
| The Clockmaker of Vienna | 1951 |
| The Cold Confines | 1996 |
| The Concrete Canyon | 1972 |
| The Crimson Horizon | 1955 |
| The Cusp of Midnight | 2001 |
| The Echo of Stone | 2019 |
| The Frequency of Ashes | 2024 |
| The Glass Labyrinth | 1961 |
| The Mercury Initiative | 2008 |
| The Protocol Suite | 1993 |
| The Recursion Protocol | 2012 |
| The Seven Keys of Tangier | 1966 |
| The Static Room | 2014 |
| The Weight of the Wind | 2017 |
| The Weightless Hour | 2023 |
| The Winter Archive | 2004 |

## 7. Progress

Kept current at every gate of the playbook; the session's own state is the lead's handoff.

### Now

- **Stage (2026-12-25):** slices 1–8 built, gated and on staging. Stage F: the playbook's Final
  run (the pages measured again, detect and critique below), the whole audit checklist
  (design/research/audit-2026-12-25.md), and VQ565 for the walks left. Next: the owner's one look.

### Decisions recorded

| Area | D-number | Proven by filled for |
| --- | --- | --- |
| The two lists | D830 | none yet |
| Overview | D831 | none yet |
| Libraries | D832 | none yet |
| People | D833 | none yet |
| Network | D834 | none yet |
| Updates and backups | D835 | none yet |
| Settings | D836 | none yet |
| Diagnostics | D837 | none yet |
| You | D838 | none yet |
| The build | D839 | not a behaviour |

### Preflight

| Check | Result |
| --- | --- |
| `npx impeccable@4.13.16 --version` | Runs (2026-12-24), its engine already in `~/.impeccable`. |
| The prompt files | Not in the cache any more: fetched again at Stage F, where detect and critique run once over the whole batch, as the 2026-12-19 revamp ran them. |
| `./staging quick` | Works from this checkout (2026-12-24). |
| The owner's gates | The plan gate for slices 1, 2 and 7 is put to the owner together, from three read-only reconciles; the look is once, at the end (§1). |

### Baseline

Taken 2026-12-24 on staging, after slices 1, 2 and 7 and before the rest, as the viewer the lead's
walks sign in as (no admin: the lead's staging account is a viewer, so the admin pages' baseline is
the playbook's 12-24 numbers: System 9,688 px and 1,976 words, Network 2,953 and 538, Account 3,093
and 436, at 500 px). Page height in px and the words in `main`; a page shorter than the 900 px window
reads 900.

| Page (viewer) | 500 wide | 1280 wide | 390 wide |
| --- | --- | --- | --- |
| Your account | 2,592 px, 272 words | 1,946, 285 | 2,712, 272 |
| This device | 1,392, 201 | 1,211, 214 | 1,512, 201 |
| Library ordering | 1,064, 88 | 982, 101 | 1,136, 88 |
| You (`/manage`) | 900, 55 | (opens Your account) | 900, 55 |
| Libraries | 1,436, 143 | 1,296, 143 | 1,652, 143 |

detect and critique are not run here: Stage F fetches their prompts again and runs them once over the
batch (Preflight).

Measured again at Stage F (2026-12-25, staging after slices 1–8, the same viewer and method), the
baseline's figures first, then now's:

| Page (viewer) | 500 wide | 1280 wide | 390 wide |
| --- | --- | --- | --- |
| Your account | 2,592, 272 → 900, 75 | 1,946, 285 → 982, 86 | 2,712, 272 → 900, 75 |
| This device | 1,392, 201 → 1,221, 221 | 1,211, 214 → 1,177, 232 | 1,512, 201 → 1,359, 221 |
| Library order | 1,064, 88 → 900, 88 | 982, 101 → 982, 99 | 1,136, 88 → 1,136, 88 |
| You (`/manage`) | 900, 55 → 900, 53 | (opens Your account) | 900, 55 → 900, 53 |
| Libraries | 1,436, 143 → 968, 94 | 1,296, 143 → 900, 94 | 1,652, 143 → 1,096, 94 |

Your account is K71's rows, Change password a row that opens its form, and adding a device went to
Devices (K72); Libraries' rows lost their paths and counts to each library's page (slice 5). The
admin pages are not measured again: the lead's staging account is a viewer, as at the baseline.

**detect** (impeccable 4.13.16, 2026-12-25), against the 12-19 revamp's baseline of side-tab 4: a
source scan of the batch's changed UI files finds nothing. On the pages drawn, it finds side-tab on
every page at 1280 px, from the rail's and the listed pages' current-row stripe, which is the design
and the baseline's; lines of prose of about 92–95 characters on Network (three paragraphs) and This
device (one); and a last line of one word on Account, You, Advanced settings and This machine at 1280
px, and on Network, Devices, Advanced settings, This machine and Updates and backups at 390 px. The
admin pages were drawn on a throwaway local core of this commit, the lead its admin; the viewer pages
on staging.

**critique** (one reviewer, the same pages and widths): 25 of 40 on Nielsen's heuristics. Fixed in
Stage F: Network's discovery paragraph sat under the address's Change button, above its own heading
("fix(web): Network says what a discovery is beneath Connect's heading, not beneath the address at
home"); a yes-or-no setting's info button wrapped alone beneath its switch ("fix(web): a yes-or-no
setting's info button stays on its switch's line"). Dismissed: a loopback address on Devices (the
throwaway core listened on loopback) and no Server tab on a phone (three tabs, by design). The rest
are proposals for the owner's look, in the report: Network's prose and jargon (VPS, Mbps); the
steppers' captions repeating their labels, and a switch not yet answered looking off; the bare
not-found page; This machine's raw paths; Overview's "No machine is connected" for converting
video, a bullet on Storage and a commit hash; Change your password beneath Playing; "The server and
0 machines"; "Settings" in the relay's text not a link; two devices alike on Devices; Back up now
far from its status. The long lines and one-word last lines are proposed as a reading measure and
`text-wrap: pretty` on prose.

### Waiting on the owner

| # | Ruling | Found | Recommendation | Answer |
| --- | --- | --- | --- | --- |
| 1.1 | K3, D432 §5 | "A title is said once" against D432 §5's "how many more are said after them" | Up to 5 titles named with no count line; above that the count line alone, "And N more" gone, D432 §5 amended | The recommendation (the owner, 2026-12-24: "Go with your recommendations") |
| 1.2 | K15 | The folder and disk lines still hold their paths; the brief limits slice 1 to findings | Slice 6 takes them, as it rewrites the lines | The recommendation (the owner, 2026-12-24: "Go with your recommendations") |
| 1.3 | Brief 1 "Done when" | Under a third of System's height is out of reach while Network, backups, reports and resource use stay on it until slices 3–6 | Slice 1: what it draws drops by two thirds; the page's third at slice 6's end | The recommendation (the owner, 2026-12-24: "Go with your recommendations") |
| 1.4 | K3 | Zeros outside the queues: "links that didn't work" at 0, a node's "0 waiting" | Hidden at zero now | The recommendation (the owner, 2026-12-24: "Go with your recommendations") |
| 2.1 | K51 | Can "Ask me each time" come back on once off? | A switch at the top of Advanced settings | The recommendation (the owner, 2026-12-24: "Go with your recommendations") |
| 2.2 | K50 | Days or hours on Advanced settings | Days on the short page only; Advanced keeps the key's own unit | The recommendation (the owner, 2026-12-24: "Go with your recommendations") |
| 2.3 | Answer 5 | `backupAgeWarningHours` before slice 4 | Stays in Advanced until slice 4 | The recommendation (the owner, 2026-12-24: "Go with your recommendations") |
| 2.4 | Answer 5, K52 | The read-only secrets, Services' provider status and "where it is used" need server fields (brief: "none"); the Trakt kinds' group moves with the row | `isMadeByServer`, `isInUse` and `providers` on `GET /secrets`; the Trakt kinds to `settings`, both ends, in slice 2 | The recommendation (the owner, 2026-12-24: "Go with your recommendations") |
| 2.5 | K52 | What a read-only secret shows | "Set" or "Not set" and "made by this server", never characters | The recommendation (the owner, 2026-12-24: "Go with your recommendations") |
| 2.6 | K51 | `ConfirmDialog`'s option starts unticked; "Ask me each time" starts on | `ConfirmDialog` gains an option ticked at first | The recommendation (the owner, 2026-12-24: "Go with your recommendations") |
| 7.1 | K30 | A main button that is not a form's submit has no style | A `button.main` class beside `button.irreversible`, the submit's look | The recommendation (the owner, 2026-12-24: "Go with your recommendations") |
| 7.2 | K1, K30 | "People" in the rail before slice 1 settles the Server list | The labels change now, the address stays `/users` | The recommendation (the owner, 2026-12-24: "Go with your recommendations") |
| 7.3 | K32 | "Reaches no library" is a sign whose words open on a press | The words shown on the row, the sign kept | The recommendation (the owner, 2026-12-24: "Go with your recommendations") |
| 3.1 | K4, D834 §5 | The address at home and the certificate are only in `GET /system`'s server body; `certificateMissing` is in the `system` group with no slice named to move it; the shell's `adminAccountOrigin` goes unused once the rail's row goes | `GET /system/address-at-home` (its PUT's twin) and the certificate on `GET /system/discovery` while a public name is set, both out of `/system`, both ends; `certificateMissing` to `network`; `adminAccountOrigin` deleted | The recommendation (the owner, 2026-12-24: "Yes") |
| 3.2 | K42, K5, D834 §3 | Five warnings the plan or brief puts inside Connection details or nowhere: dead ends, the certificate's "none yet", a restart due, the router's mapping refusals, "the last call to the discovery failed" | All five outside, a sentence and one action, the raw text under Details; inside stay the dead ends' causes, the certificate's expiry and the port form's own field refusals | The recommendation (the owner, 2026-12-24: "Yes") |
| 3.3 | K43, D834 §4 | The server counts as away a page at home come through the public name, and everyone while the home port is exposed; "change it from home" misleads both | Away, the switch is disabled with "Change this at home" and a link to the home address when one is ready; the home-port warning explains the exposed case | The recommendation (the owner, 2026-12-24: "Yes") |
| 3.4 | K40 | §3 puts "the address set by a removed admin" inside Connection details; brief 1 puts the address in every state at the top | Every way the address came to be known stays with it at the top | The recommendation (the owner, 2026-12-24: "Yes") |
| 4.1 | D835 §3, answer 5 | Only the command line's `orpheum doctor` reads `backupAgeWarningHours`; the running server never warns, so the setting beside the frequency would warn nowhere | A server problem kind `backupOld`, in the `update` group until 6a (Overview's last-backup line, K13, then has its signal) | The recommendation (the owner, 2026-12-24: "Yes") |
| 4.2 | K47 | `GET /backups` lists every file in the folder by time, the copies kept before a restore or migration among them | `lastBackupAtMs`, the newest backup the server made, on the backups answer, for the page, 4.1 and slice 6 | The recommendation (the owner, 2026-12-24: "Yes") |
| 4.3 | Brief step 3, §3 | The brief makes the keys backup its own row "Move to another machine"; §3 keeps today's Make dialog with its keys tick box | Back up now starts at once; "Move to another machine" opens today's dialog, its warning then Create backup | The recommendation (the owner, 2026-12-24: "Yes") |
| 4.4 | K45 | `cross-release.spec.ts:183` waits for the heading "How to update" on this source's client and on released ones | That check takes either heading (released clients keep the old words), with a Test-Weakened trailer under answer 7 | The recommendation (the owner, 2026-12-24: "Yes") |
| 4.5 | Plan silent | System's first read still carries the backups list System will no longer show | Dropped at both ends now; `/update` reads `/backups` itself | The recommendation (the owner, 2026-12-24: "Yes") |
| 5.1 | K23, K24, D832 §4–5 | The library's page needs each folder's waiting since, file count, first paths, offline since, unread files with owner, group and mode, and the node's uid/gid; `RootBody` has none, only `GET /system` has them; the plan names `failedFiles` as the only server work | These fields on `RootBody` for an admin at home; `waiting`, `unread`, `offline` and `filingReports` out of `/system`, both ends | The recommendation (the owner, 2026-12-24: "Yes") |
| 5.2 | K25 | Filing reports have no delete, so a To fix row "while there are any" never goes; where the list lives is unsaid | The row opens the list in a fold on Libraries; a DELETE as problem reports have | The recommendation (the owner, 2026-12-24: "Yes") |
| 5.3 | Rule 2 | `seriesReadWrongly` and `filmsWithoutSound` lead to Needs a match, which does not list them; `scansLimited` and `scansUnmatched` lead to Libraries, which says nothing of them; `rescanGaveUp` leads to the library's page, which shows nothing | A To fix row for each, naming the series and films from `GET /needs-attention`'s lists; `rescanGaveUp` on the library's page with Rescan | The recommendation (the owner, 2026-12-24: "Yes") |
| 5.4 | K22 | A Files with problems row shows "File {id}" and the full path | The file's name as the heading (`dir="auto"`), the path beneath, the id only in Copy | The recommendation (the owner, 2026-12-24: "Yes") |
| 8.1 | D838 §5, brief step 4 | The loader is Connect's and ships apart from the cores; sent straight to `/devices`, a household whose core predates slice 8 finds nothing | The loader keeps sending `/account?code=`, the new client moves it to `/devices`; the loader switches once no supported core lacks `/devices` | The recommendation (the owner, 2026-12-24: "Yes") |
| 8.2 | K73, D838 §3 | K73 hides "adding" from a code session; D838 §3 shows it the home address, which sits in the adding part | A code session sees the sentence, the home address with its QR code and what it is for, and its devices; no code entry, own link, Remove or sign-out-elsewhere | The recommendation (the owner, 2026-12-24: "Yes") |
| 8.3 | K74 | Shown only while a pad is connected or a choice is kept, the controller choice vanishes under focus when Automatic clears the kept one | Decided at arrival (connected or kept) and kept drawn until the page is left | The recommendation (the owner, 2026-12-24: "Yes") |
| 8.4 | K75 | One row at phone width undoes the 12-15 fix (VQ501, Pixel 3a: a 16-letter name folded to three lines) | One row while the name fits, the name on its own line when it does not: K75 amended, no name cut | The recommendation (the owner, 2026-12-24: "Yes") |
| 8.5 | Rule 12 | None of the 14 poster titles is in `scripts/media_names.allow` | Tests read the names from the locale file and never write them; no allow lines | The recommendation (the owner, 2026-12-24: "Yes") |
| 8.6 | Rule 11 | `DeviceList` is shared with a person's page, which slice 7 kept as it was | The same "…" for Remove, Rename and the dates in both | The recommendation (the owner, 2026-12-24: "Yes") |
| 6.1 | D834 §6 | The wrong-links threshold is the owner's; an address waits 5 s after a wrong secret, so one tries at most ~720 an hour, and nothing limits by count | A fixed 30 in an hour, not a setting; the count on Network's own read beside the discovery, not `GET /system` | The recommendation (the owner, 2026-12-24: "Yes") |
| 6.2 | K10 | The count adds every item, notices included, so standing notices (`composePinned`, `updateAvailable`, `deadEnds`, `protocolEnding`, `tooSlowToConvert`) keep "Nothing needs you" from ever showing | Count problems and the notices that end when an admin looks (failed files, a new report); the other notices shown, not counted | The recommendation (the owner, 2026-12-24: "Yes") |
| 6.3 | addresses.md | Diagnostics' parts and the one-machine route have no address; the stranger report's patterns take only fixed paths and numeric ids, so a machine's name in a path is refused and would leak | Fixed slugs under `/diagnostics/`, and `/system?node=`; every pattern added in 6a | The recommendation (the owner, 2026-12-24: "Yes") |
| 6.4 | K12 | Queue health, down destinations and node work are only on `GET /system`; `jobs-read.ts` reads only `GET /jobs` | 6a puts them on `GET /jobs`'s first read, as sections, so Activity does not lean on what is left of System | The recommendation (the owner, 2026-12-24: "Yes") |
| 6.5 | Rule 2, K15 | Database sizes, the Go version and started-at have no named home; inventory row 18 puts disks on Overview, against K15 unless by id and role; a node on the core's machine sees the same disk under two ids | Database sizes and started-at on This machine (the Go version in Copy details); Overview a figure per real disk, no path; the server joins one disk by device number | The recommendation (the owner, 2026-12-24: "Yes") |
| 6.6 | D837 §2, K14, K61 | A node takes up to 5 s; a stored report needs words and would raise the new-report notice | One server route making the shareable text without storing a report (no notice, no words); Unexplained failures' Copy report stays raw JSON | The recommendation (the owner, 2026-12-24: "Yes") |
| 5.5 | One way (rule 11) | Two confirms send the same removal: `libraries.approveRemovals` and the waiting folder's `system.waitingRemove`, with the count | Keep the waiting folder's count-aware words beside the names; delete `approveRemovals` | The recommendation (the owner, 2026-12-24: "Yes") |

### Slice plans (2026-12-24, for the owner's plan gate)

From three read-only reconciles against `main`; each slice names its tests' lines afresh as it builds.

**Slice 1.** Queues with nothing in them go, and the section when all do; passing checks fold into
"8 checks passed", each opening on its detail, the rest open and first, each with an id that
`/system?check=…` opens and focuses; the operating system one line, the full facts folded until
slice 6, a sole node's same system left out; the encoder trials fold, the verdict open; a finding's
Needs attention line is its check and its action, linking to the check. Deleted: `system-contents.tsx`,
`SystemRemoteAccess`, `UpdateSystem`, `MultipathTcpNote`, the providers' rates and their words.
Beyond §4's table, `system.test.tsx:641-666` and `cast-start-sign.test.tsx:319-406` change too (answer 7).
No server work.

**Slice 2.** Server first, in a worktree: question 2.4's fields and the Trakt kinds' move. Client: a
short Settings page (Household, the four interim settings, Services with each key's provider status
moved from System, then Advanced settings); `/settings/advanced` behind the wall (`ConfirmDialog`,
harmless, "Ask me each time"), its search, "Only those someone set", the thirteen headings as folds
(folded on a TV, opened by a search hit), arrival by `?setting=` skipping the wall, unread settings at
its foot and out of Needs you. Old `/settings/<section>?setting=` links lead to Advanced. Deleted:
the index, the section pages, Show advanced and its key, `UnreadLine`, System's outside services.
Beyond §4's table, `settings-unread.test.tsx:43` and `ui-gallery.test.tsx:280` change (answer 7).

**Slice 7.** "Users" becomes "People" (heading and rail; the address stays); the three buttons over
the page go into their sections' headings (Invite someone, the main one, then Create account; Create
role on Roles), the three sections made `Section`s; the people list stacks in a narrow container
(an opt-in on `GridList`); "Reaches no library" shown in words on a role's row. Deleted: `Makers` and
`.people__actions`. Labels change case in the tests; nothing weakened. No server work.

**Slice 3.** Server first, in a worktree: `isFromHome` on `/me`'s user body for an admin, beside
`adminAway`; the admin-away setting's API words brought to D606 ("never" is no longer the default);
question 3.1's reads. Client: Network is both states (K40), the one sentence (K41), the warnings above
all (K42, question 3.2), the address at home with Change, the away switch moved from Account (K43,
question 3.3), upload speed and the router port moved from Settings' short page, then a closed
Connection details (the house-network form, reachability, the certificate's date, the discovery's
standing details, the own relay). The rail's "Go to your Orpheum account" goes; Network's own link
stays. Deleted: System's network, address-at-home and reachability parts and `CertificateFacts`,
Account's away switch and its words. Beyond §4's table: Account's away tests move to Network under
their corrected name; `settings-short.test.tsx`, `ui-gallery.test.tsx`, `app-shell.test.tsx`,
`dangerous-actions.test.ts` and `network.browser.test.tsx`'s fixtures change (answer 7). Install and
setup docs and the compose files' comments follow (no compose version bump).

**Slice 4.** Server first, in a worktree: the attention kind `backupCopyFailed`, a problem in the
`update` group until 6a, with no detail text (the reason may hold a path, K15); questions 4.1, 4.2
and 4.5. Client: `/update` becomes "Updates and backups": every update state as now, the update
check's switch, then Backups (the last one, Back up now, how often and the age warning beside it,
the three kept counts, the folder and its copies, a failed copy, the folded list), "Move to another
machine" (question 4.3), "Backups stay on this server" as advice; its Needs attention line leads to
the Backups part (K11). Deleted: `system-backups.tsx` and System's backups, the backup frequency and
update check from Settings' interim section (and the section with its heading, by whichever of 3 and 4
lands second). Beyond §4's table: `system-backups.test.tsx` moves to the update page's tests;
`admin-dialogs.browser.test.tsx`, `security-update-note.test.tsx`, `update-menu.test.tsx` and
`cross-release.spec.ts` (question 4.4) change (answer 7). The release README's backup words follow.

**Slice 5.** Server first: `failedFiles` moves from `system` to `librarySetup` (today it is in
`system`; `unknownFailures` stays there), with a test; questions 5.1 and 5.2. Client: each folder's
holds, unread files and offline lines move onto the library's page under the folder; the Libraries
list becomes rows of name, count and watch, the paths and filing counts moving to the library's page;
a To fix block (question 5.3); Needs a match and Files with problems leave the rail and sit beneath
Libraries with its crumb; the Libraries mark counts `titlesToCheck` and `librarySetup`; Needs a match's
filter shows only when both kinds have items (K21); Files with problems' rows headed by the file's name
(K22, question 5.4), renamed from "Files that failed". Deleted: `system-waiting.tsx`, System's
`WhatWaits`, `OfflineStorage` and filing reports, `approveRemovals` (question 5.5). Beyond §4's table:
`dangerous-actions.test.ts`, `identify.test.tsx`, `library-pages.test.tsx`, `libraries.test.tsx`,
`failed-files.test.tsx` and `confirmed-actions.test.tsx` change (answer 7).

**Slice 8.** Server: `/devices` added to the stranger report's routes and `client-routes.json`. Client:
You's rows become Server (an admin on a phone), Account, Devices, This device, Library order, UI gallery
(a developer who does not administer), Report a problem, About (a phone), Sign out last, as a dangerous
row opening the existing sign-out confirm, never an arrival. Account keeps who you are, the household,
Switch household, Change password as a row opening its form, Play the next episode and Trakt. A new
Devices page holds Activate a device (its check-code warning, scan handling and going home after a cast
kept), the home address and own link each saying what it is for, and your devices with Remove, Rename
and the dates in a row's "…" (question 8.6); `/account?code&key` moves to `/devices` by a query-aware
move (question 8.1), a code session limited (question 8.2). This device in K74's order, the sound timing
link beside the audio delay, the controller choice conditional (question 8.3); Library order on one row
(question 8.4). The posters of §6 as an inert row under Poster size, sharing `PosterCard`'s face
(question 8.5). Deleted: Switch user (its three files, route, row and renders), Account's moved
sections, `thisDevice.elsewhere`. Beyond §4's table: every Switch user test reference, the `/account?code=`
tests, `this-device.test.tsx` and `your-libraries.browser.test.tsx` (answer 7). The inventory's UI
gallery row moves from slice 6 to slice 8 (K1 puts it in You's list).

**Slice 6a.** Server, no shim (D831 §3): the attention pages regroup to Libraries (titles to check and
library setup), Network, Settings, Update (`backupOld` and `backupCopyFailed` final there) and
Diagnostics in place of System; the count follows question 6.2. New kinds per problems.md:
`problemReportNew` (reports gain a seen state), `workStuck` (no paths), `tooSlowToConvert`, `wrongLinks`
(question 6.1). Each check's finding gains a sentence; the actions naming "the System page" and the one
holding a device path are reworded (K15). Disks carry an id and a role (D831 §4), from the node's
devices by the longest mount, no protocol change (question 6.5). A one-machine route (D831 §7); Copy
details' route (question 6.6); System's sections lose the unread `UnusedSettings`, and resource use
and problem reports move to Diagnostics' read; Activity's parts onto `GET /jobs` (question 6.4); the new
addresses in the stranger report's patterns (question 6.3).

**Slice 6b.** Client: Overview at `/overview`, one flat list (K11) from Needs attention, up to five
titles and no "And N more" (D831 §8), its count on the entry and the rail; every line's place moves
(findings to Checks, a down destination to Activity, machines and a full disk to This machine, unknown
failures to Unexplained failures); the lines printing a path or raw text rewritten (K15). Diagnostics:
an index, Checks (`?check=` moves here), Activity (Jobs with queue health, down destinations and node
work), Problem reports, Unexplained failures, Resource use as a chart (K66), Debug tools (Developer and
the system videos), the admin's UI gallery. This machine at `/system`: the node facts and parts
(confinement, the unconfined leave K17, the card K64, readers, stuck work, not connected, retire, the
folded trials, the host's one line, database sizes). Deleted: System's page body, `developer.tsx`, Needs
attention's sections. The old addresses lead to the new ones. Beyond §4's table: tests that every kind
has a place, that no Overview line prints a path or raw text, that old addresses move, and "Nothing
needs you".

### Slices

| Slice | State |
| --- | --- |
| 1 Cut | on main, gated, on staging (2026-12-24) |
| 2 Settings | on main, gated, on staging (2026-12-24) |
| 3 Network | on main, gated (2026-12-24); device checks VQ559 |
| 4 Updates and backups | on main, gated (2026-12-24); device checks VQ560 |
| 5 Libraries | on main, gated (2026-12-24); device checks VQ561 |
| 6a Overview and Diagnostics, server | on main (2026-12-25) but for question 6.4 (System's sections and Activity's parts on `GET /jobs`), moved to 6b's start |
| 6b Overview and Diagnostics, client | on main (2026-12-25), 6.4's server work with it; device checks VQ564. Not yet: a test that "Nothing needs you" fits 390×844. Stage F's inventory check (2026-12-25) added Activity's heading, crumb and failures first, `/system`'s note of where the address went, the links that failed in Connection details and the operating system in Copy details; `/developer` leads to Debug tools, beneath Diagnostics, not to its index |
| 7 People | on main, gated, on staging (2026-12-24) |
| 8 You | on main (2026-12-24); gated with the fixes check-pr found (2026-12-25) |

### Slice reports

None yet.
