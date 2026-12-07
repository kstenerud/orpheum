> **ABOUTME:** Initial designs, written overnight on 2026-12-02 for the owner's approval, of
> everything open that had no design: the Mac server's launchd job, where the Swift tests run,
> the cast receiver's stall reports, four Connect logging items and six Orpheum logging items.

# Proposals for approval (2026-12-02)

- **State against the code (2026-12-07):** parts are built since: E1, E2, E3 a to d, E4, E5 and E6 of the log proposals (E3 d on 2026-12-07). Proposal B is not. The Status below is from before.
- **Status:** PROPOSED. Nothing here is built. Each part ends with what the owner is asked, and
  a recommendation. A part the owner approves becomes a decision and a step
  in its own plan file; this file then says where it went.

The parts, with the answer each wants:

| Part | Asked | Recommended | Size |
| --- | --- | --- | --- |
| A. The Mac server's job | agent of the person, or daemon run as the person | agent in the Background session if the Mac-in-hand test passes, else daemon | M |
| B. The Swift tests | a Mac runner in CI, or the M4 by hand | the M4 through one make target that fails without a Mac, at a release only | S |
| C. The cast receiver's stalls | report them, and act on the lower quality offered | report now; act only once a report shows a receiver stalling | S, then M |
| D. Connect's log | five fields keep or drop; a reference on refused pages; console refusals; passkey routes | per the table in D | S each |
| E. Orpheum's log, six items | per item | build 5 and 6, then 2, then 1a, then 1b with 4, then 3 | S to L |

## A. The Mac server's launchd job

**What is known** ([mac-app.md](mac-app.md) step 2, the M4's runs of 2026-12-01). VideoToolbox
needs no session at the screen. A job of the non-admin person loads with nobody signed in when
its plist says `LimitLoadToSessionType` `Background`, and encodes there. The Mac sleeps at the
login window unless the job holds a power assertion. Not known: whether `SMAppService.agent`
registers a plist of that session type, and whether such a job starts after a restart before
anyone signs in (the person's launchd domain exists then only if something made it).

**The choices.**

1. *Agent of the person, Background session.* No admin, ever. Serves with nobody signed in
   only if the two unknowns come out right.
2. *Daemon, `UserName` the person* (`SMAppService.daemon`). Starts at boot whatever the
   unknowns say. Costs one approval by an admin in System Settings at install, and the app's
   upgrade then swaps a bundle a system job runs from, which step 7's test must show a
   non-admin can do.
3. *Agent in the signed-in session (Aqua), as every other Mac server app does.* Serves only
   while its person is signed in; the guide suggests automatic login for a Mac kept as a
   server. Nothing new to prove.

**Recommended:** decide by one test with the Mac in hand, in this order. Register choice 1
with `SMAppService`; restart the Mac; do not sign in; ask the server for its health from another
machine. If it answers, choice 1 is the design: no admin and it serves from boot. If the
registration is refused or nothing answers until sign-in, take choice 2, since a server that
stops at a restart until somebody walks to it fails the reason for a server. Choice 3 stays the
fallback if the daemon's upgrade swap proves unworkable in step 7. The test is two steps for the
owner, about ten minutes; its runbook goes in the morning note once the bundle for it is built
(an ad hoc signed one, step 2's own).

**Whichever is chosen, the job (not the menu-bar app) holds the power assertion** while
something plays or scans, since the job is what runs with nobody signed in. Step 5 names the app
today; that line changes.

**Asked:** approve the test as the decider; or choose 1, 2 or 3 outright.

## B. Where the Swift tests run

No gate has a Mac. D190 forbids a quiet skip, so `make check` cannot leave the Swift tests out
without saying so.

1. *A hosted Mac runner in CI.* Every push runs them. GitHub's are free for a public
   repository; they add minutes to every run and a second platform's flakiness to the gate.
2. *The M4 by hand, through `make check-mac`:* ssh to the M4 as the non-admin user, copy
   `mac/`, `swift build`, `swift test`. It fails, never skips, where the M4 is unreachable.
   `make check-pr` runs it only when the batch touches `mac/`; `make release-tag` always.
3. *Both:* CI for every push, the M4 for what a hosted runner cannot do (launchd, the menu bar,
   VideoToolbox).

**Recommended:** 2 now, 3 when the Mac app first ships to a tester. The Swift code changes
rarely and only in Mac batches; the tests that matter most (the job, the encoder) cannot run on
a hosted runner anyway; and nothing of this project polls GitHub. The M4 must then be on for a
release, which the release's checklist says.

**Asked:** approve 2. An unreachable M4 then fails the run; it is put on no
`ORPHEUM_TEST_UNCONTROLLED` list.

## C. The cast receiver's stall reports

**What is there now.** The web app watches its video for stalls (`watchStalls`,
`web/packages/player/src/stalls.ts`) and puts them in its playback report; the core logs them,
diagnoses them, and answers the first with a lower quality to move to
([D247](../../decisions/working-notes.md) §2, [D253](../../decisions/working-notes.md) §1). The
receiver sends playback reports through the same reporter
(`web/apps/cast-receiver/src/play-reports.ts`, which already passes a report's `stalls`
through) but watches for none, on its own playback and as a Watch Together guest alike. So a
Chromecast that stalls every minute says nothing, and is never offered a lower quality. No
decision asks a receiver for either.

**Proposed, in two steps.**

1. *Report.* The receiver watches its video with the same `watchStalls` and adds each stall
   to its report, own playback and guest part alike. The core's lines and diagnosis then cover
   a receiver as they cover a browser, with `client` saying which. No change to what anyone
   sees. Small: one watcher, the reporter's existing field, tests with the fake video. The
   guest half waits on part E's item 2 (a guest receiver's reports are refused today).
2. *Act.* The receiver moves to the lower quality the core answers with, by the code the Play
   page uses (`ladder-playback.ts`), and the remote shows the quality it plays at. Medium, and
   only a device can confirm it: a `VQ` item on the Chromecast.

**Recommended:** build step 1 now, step 2 only when a report shows a receiver stalling in real
use. It is the order chosen for the Fire TV's freezes (log first, read a real one, then change
behaviour), and a Chromecast on the home's own network has not been seen to stall.

**Asked:** approve step 1; say whether step 2 waits for evidence.

**Approved as recommended** (the owner, 2026-12-04): report now, act later. **Step 1 built** for
the receiver's own playback (`feat(cast-receiver): the receiver reports its stalls as the Play
page does`): `reportPlaying` watches its video with `watchStalls` and records each stall at once,
none once its player has failed, as the Play page. The guest part still reports nothing, waiting
on part E's item 2; step 2 waits for a report of a receiver stalling in real use.

## D. Connect's log

**Built 2026-12-04** (Connect: `feat(logs): the log keeps no candidate address, notice subject or
mail subject`; `feat(panel): a refused request names its reference; the console and passkeys are
logged`), not deployed. Where the code differed from what follows: a refusal's JSON to a core or
a client carries no `reference` field (the reference is the first eight characters of the
`X-Request-ID` every answer already has); there is no console log view; the probe's kinds are path
kinds; where `osUser` and the relay's source address are logged was not found, so both stand.

Four leftovers from the logging work of 2026-12-01, all in `orpheum-connect`.

**D1. Five fields that may be personal data**, as the logging work of 2026-12-01 listed them
(each line is found again in the code as its change is built). What is proposed for each:

| Field | On which line | Proposed | Why |
| --- | --- | --- | --- |
| `osUser`, the operating-system account an operator's command ran as | an operator's change | **keep** | it is the operator's own, on the operator's machine, and is the audit trail's point |
| a core's IP prefix | a core's lines | **keep**, as the prefix it already is | abuse and reachability are diagnosed by network; a prefix names no household |
| the probe's candidate addresses | the reachability probe | **move to DEBUG**; INFO keeps their count and kinds (host, reflexive, relayed) | whole addresses of a home, including its private ones |
| the relay's source address | a refused relay announcement | **keep** | a refusal is of a stranger, and the address is the evidence |
| a notice's `subject` | a mail notice sent or not | **drop for `noticeKind`**, a closed list | a subject is prose that may come to carry a name; the kind says the same to a reader |

**D2. A reference on a page that refuses a request.** Every request already has an id on its
log lines. The pages that refuse (sign-in failed, link expired, too many tries, an error) show
it as their last line, small:

> Reference: 7F3K-92QD. Quote it if you ask for help.

Eight characters from the request's id, grouped in fours, in a font that tells 0 from O. The
JSON routes carry it as `reference` beside the problem's code. An operator finds the request by
it in the console's log view. Small; the wording is the owner's.

**D3. The operator console's refusals.** A refused console request (no session, an expired
one, a stale form token, a second factor failed, an origin not the console's) logs one WARN
line: its event `consoleRefused`, a closed `reason`, the operator's id where a session named
one, the request's id, never the name typed. Nothing changes in what is refused; the
line is what is missing.

**D4. The passkey routes** log nothing of their own today (`internal/core/auth/passkeys.go`
and `internal/webauthn` hold no log call). Registration and sign-in each log their begin and finish: an
event each, the account's id once known, a closed `outcome` (ok, expired, unknownCredential,
badSignature, counterWentBack), the authenticator's kind (platform or roaming), never a
credential's id or a public key. A counter that went back is a WARN: it is the sign of a cloned
key.

**Recommended:** all four as written. **Asked:** the keep-or-drop column of D1, and D2's
sentence.

## E. Orpheum's log: six items

The design below is as its reader-only agent wrote it against the code, with each item's
questions and recommendations; the order of building is at its end.

Two rules from go.md §10 decide most of this:
- "Paths and names are never at INFO ... the one exception is a root's path at a node's hello."
  I read "at INFO" as "at INFO or above". Many WARN lines carry a root path today too.
- "A thing's ids are their own keys, named <thing>Id ... on every line of the thing's life."

A protocol note. Items 1 and 4 both change the node protocol (version 87, internal/nodeproto/hello.go:30).
I propose one bump, to 88, that carries both.


### E1. Root paths off the INFO lines

#### What is there now
- The node knows its roots by path only. The hello sends `RootPaths []string` (internal/nodeproto/hello.go, field at the hello's line 25-26 of the struct). Commands name a root by `RootPath` (internal/nodeproto/listing.go:35, :88; bytes.go:17; watch.go:15, :40; report.go:183). `HelloReply.WatchFolders` is `[]string` of paths (hello.go:174).
- The core has no id for a root either. `library_root` is keyed `(library_id, node_id, root_path)`, WITHOUT ROWID (internal/store/migrations/0086_baseline.sql:534-539). `root_scan`, `root_state`, `root_mount` are keyed by `(node_id, root_path)` (0086_baseline.sql:541-569). The cache's `scan` row is unique on `(node_id, root_path)` (internal/store/cache/schema.sql:87-120).
- A "root" in a log line is either a node's configured root or a library folder inside one (D359). `BytesFileOf` names a file by "the deepest live library folder" (internal/core/library/playable.go:152-164).
- The nodeHello INFO line logs `rootPaths` (internal/core/nodes/enrol.go:61-66). This is the allowed exception.
- Other INFO or WARN lines that carry `rootPath`, found by search (each call site seen in the search output, not every one read whole):
  - Core: internal/core/library/scans_records.go:51 (nodeListedRoot), :153, :195, :217 (nodeScanFinished); scans.go:437 (scanRestarted), :529 (scanListingSent); places.go:110, :148, :172, :189; complete.go:49, :59; libraryfolders.go:178; internal/core/nodes/facts.go:243, :274, :289; internal/core/api/playback.go:655.
  - Node: internal/node/byteserver/byteserver.go:245-251 (fileOpenRefused); internal/node/agent/listing.go:58, :64, :86, :92, :99, :119, :127; agent_status.go:39; subtitle.go:68; internal/node/watch/inotify_linux.go:156, :182, :195, :207; watcher.go:153, :252; cmd/orpheum/node.go:530 (mediaRootOpenFailed, ERROR, at the node's start).
- Found in passing: internal/core/api/playback.go:592-596 (directReadPlaceMissed) logs a file's `path` at INFO. That breaks the same rule, and is fixed with this item.

#### Proposal
Recommended: one id per (node, folder path), kept by the core, handed to the node.

1. Core, migration 0106 (the next number; the last is 0105_admin_away_allowed.sql): a class O table
   `node_folder (id INTEGER PRIMARY KEY AUTOINCREMENT, node_id INTEGER NOT NULL REFERENCES node(id), path TEXT NOT NULL, UNIQUE (node_id, path)) STRICT`.
   A row is made the first time the core meets the pair: a root in a hello, a library folder added. A row is never deleted or reused, so an id read in an old log still means one folder.
   One table serves configured roots and library folders alike, since both are a path on a node.
2. Core log lines: every INFO-or-above line above logs `rootId` in place of `rootPath`. Where a reader needs the path, a DEBUG line beside it says the id and the path, as scanListingScope already does (scans.go:532-534). directReadPlaceMissed moves its `path` to a DEBUG line.
   This half needs no protocol change and can ship first.
3. Node protocol (to 88): `HelloReply` and `Commands` gain `Folders []FolderName` with `{id, path}` for the node's configured roots and every library folder on it, sent as `WatchFolders` is sent today (whole, when it changes; nil from an older core leaves the node's last). The wire's `rootPath` fields stay: the node still opens and the core still acts by path (D107). Only the node's logging changes: it looks the path up in its last map and logs `rootId`; the path goes to DEBUG.
4. The problem report gets a short section, "Folders": id and path, one row each, the path tagged in the shareable form as every path is (D524 "How"). A reader then joins `rootId` in any line to a folder without the path ever being on an INFO line.

What a log reader then sees: `rootId=12` on scan, listing, watch and refusal lines; the path on the nodeHello line and on DEBUG lines alone.

Option B, not recommended: the node numbers its roots by their place in its config file. No migration, but the number moves when the config is edited, and a library folder inside a root gets no number at all.
Option C, not recommended: log a hash of the path. A common path is easy to guess from its hash, so it hides little.

#### Cost
L overall: 1a (core table and core lines) is M, needs a migration, no protocol bump, no API change. 1b (node lines) is M and bumps the node protocol to 88. No API schema change. Personal data: removes paths from INFO and WARN; adds none; the new report section is scrubbed like every path.

#### Questions for the owner
- The node's mediaRootOpenFailed (ERROR) is said at start, before the node has any id. Keep its path? Recommended: yes, and widen go.md's exception to "a root's path at a node's hello, and a root the node cannot open at its start": the person must know which mount to fix, and the problem report scrubs it.
- Is the rule "never at INFO" meant as "INFO and above"? Recommended: yes, and say so in go.md §10.

**Built (2026-12-04, 1a, step 0109 rather than 0106).** `node_folder` gives each folder on a node
an id (`nodes.FolderID`), seeded from the roots there were, with a trigger giving each library
folder added its own; the core's lines listed above at INFO and above name `rootId` in place of
`rootPath`, each path moved to a DEBUG line (`folderIs` says an id's path wherever one is first
named); the nodeHello line keeps its paths, the allowed exception, and adds `rootIds`; a downloaded
report and `orpheum bugreport` list the folders in a "Folders" section. go.md §10 now says "INFO or
above" and allows mediaRootOpenFailed's path (the owner, 2026-12-04). Found in passing and mended
the same way: the system library's folder, a file moved to its copy's place, a repoint's from and to
folders, and a new library's folder left out beneath another (`folderNested`, said once the library
is made, by `withinRootId` and its own `rootId` where the core has met it). A path an admin typed that
no configured root holds has no id: `folderOutsideRoots` stays at WARN naming the node, its path at
DEBUG (the proposal was silent).

**Built (2026-12-04, 1b, node protocol 89 rather than 88, which E4 took).** The hello's reply and
each poll's answer carry `folders`, the core's ids of the node's folders from `node_folder`; the
node keeps the last in one index (`internal/node/folderid`) the agent, the watcher and the byte
server share. Their listing, examining, watch, subtitle-wait and refused-open lines name `rootId`
in place of the root's path, the path beside its id once on a DEBUG `folderIs` line. A folder the
core has not named yet is `rootId=0` (the proposal was silent). Not mended: an `err` value can still
carry a path, and the byte server's `foldersListRefused` keeps its path at WARN.


### E2. A cast receiver's failures while it is a Watch Together guest (D590 §3)

- **Built** (2026-12-04, parts 1 to 3): `POST /client-problems` takes a membership too, declared
  as the playback reports are (`capabilityMember` with the session and membership schemes, checked
  by `pageReporterOf`) rather than by a new capability, so one declaration serves both; its line is
  `session=togetherGuest` with `sessionId` and `memberId`, and a guest's `decode` is not kept
  against the file, its `cannotMake` is. The receiver's guest part reports its player's failure
  (with `playbackId`) and a failed start by the membership; a guest by link's page sends by the
  membership it keeps and as a stranger only holding none. Part 4, held lines after a failed trade
  sent as a stranger's, is not built (optional).

#### What is there now
- D590 §3 (working-notes.md:33403-33404): "A Watch Together guest reports by the grant it holds, as a signed-in page does." D590 §4: "The cast receiver sends its errors to the server itself."
- The receiver takes a Watch Together guest's part when the grant's trade answers a membership credential (web/apps/cast-receiver/src/guest.ts:122-127). Its api then sends that credential as its bearer (guest.ts:115 `getToken: () => traded?.token`, with `traded.token` the membership credential at :124).
- In that case nothing is sent to the core:
  - `takeGuestsPart` never calls `reportFailuresThrough` (guest.ts:205-249); only `takePersonsDevice` does (guest.ts:187).
  - failure-reports.ts says so on purpose: "A Watch Together guest's membership is never given, as the core refuses it the route (D590 §3)" (web/apps/cast-receiver/src/failure-reports.ts:46-50). That reading is the opposite of D590 §3's last sentence.
  - The guest's player failure goes to the screen's note alone: `onFailed: (failure) => { note(...) }` (guest-part.ts:211-213). A failed start likewise (guest-part.ts:196-198). Neither calls `reportFailure`.
  - Lines met while no session exists are held, at most 10 (failure-reports.ts:18-42), and are only sent if a later cast gets a person's session.
- The core: `POST /client-problems` is `capabilitySignedInOrGuest` (internal/core/api/client_problems.go:84-90), which takes the session scheme alone (internal/core/api/access.go:96-106). A membership credential is not a session, so `Authenticate` fails and the request is refused (internal/core/api/server.go:490-502).
- Related, same gap: the web page of a guest by link has no session token, so its failures go to the stranger route (web/apps/web/src/failure-reports.ts:47-55), not "as a signed-in page does".

#### Proposal
1. Core: `POST /client-problems` also takes the membership scheme (`schemeMembership`, as `capabilityMember` does, access.go:99-100). A new capability, "signedInOrGuestOrMember", keeps the route's declaration honest for the arch test.
   For a membership credential the handler finds the member by `Together.MemberOf(credential)` (used today at internal/core/api/together.go:615) and logs the same `pageFailed` line with `session=togetherGuest`, `sessionId`, `memberId`, and no `userId`/`deviceId`. The text and trace rules are the signed-in route's (D590 §3 last paragraph). A credential that names no member is refused as today.
2. Receiver: `takeGuestsPart` calls `reportFailuresThrough(api)` and lets go of it as the part ends. `GuestPart`'s `onFailed` and its failed start call `reportFailure` with `code`, `whatFailed`, `fileId` and `playbackId`, as device.ts:475-480 does. `Decision` (guest-part.ts:68) gains `playbackId`. The comment at failure-reports.ts:46-50 is corrected.
3. Web page of a guest by link: its sink sends with the membership credential when it holds one, and as a stranger only when it holds nothing. Same route change; small.
4. A trade that fails gives no credential at all. Those held lines go to the core's stranger route (`/client-problems/stranger`) through the receiver's reach. Optional; it closes the last silent case.

What a reader then sees: `pageFailed session=togetherGuest sessionId=.. memberId=.. code=decode fileId=.. playbackId=..` for a television in a session.

#### Cost
M. API schema changes (the route's security list gains a scheme). No node protocol. No migration. Personal data: a guest's display name is not logged; ids only.

#### Questions for the owner
- Does a guest's player failure count against a file (D590 §1, `player_failure`)? The decode rule needs a device id, and a guest has only the hub's. Recommended: count `cannotMake` (the server's fault, any device) and not `decode` from a guest.
- A limit per member, beside the page's own bound (reportsSentMost, web/packages/sdk/src/problem.ts)? Recommended: none now; a membership is already bounded to one session and the page's bound holds.


### E3. More in a problem report: the discovery's and relay's logs, the device table, the device's clock and skew, the house's time zone

#### What is there now
- The builder is `internal/core/problemreport` (keeper.go `Make`, :140-200). It gathers the core's recent log, the core's lines from before its restart (keeper.go:233-254), each live node's recent log (keeper.go:258-275), the playback, the page's failures, failed files and strangers' reports. The gathered shape is `gatheredReport` (gathered.go:14-31).
- The device sends facts (web/apps/web/src/problem-report.tsx:48-60), the device's own time zone among them (:54). It sends no clock reading. The core records only its own `MadeAt` (keeper.go:181).
- The house's zone exists: `settings.Service.Zone` (internal/core/settings/settings.go:435-438), the timeZone setting or the machine's (D246 §7). The report does not carry it (no zone in problemreport's non-test files; searched).
- The household's own discovery and relay (D603 §6, D604) are separate processes, `orpheum discovery` and `orpheum relay`, on a VPS. Each logs to standard error through `slogx.New` with no recent log (cmd/orpheum/own_discovery.go:96, cmd/orpheum/relay.go:208). The core cannot read either log.
- The `device` table: id, user, name, platform, added, last signed in, removed (0086_baseline.sql:41-49). The report names device names as known values to tag (problemreport/doc.go:16-19), but holds no table of devices.

#### Proposal
Four parts, each separable.

a. Device clock and skew (S). `POST /problem-reports` gains `deviceNowMs` (the device's `Date.now()` as it sends). The core keeps it and `receivedAtMs`, and the report says "device clock: <time>, ahead/behind the core by N ms (includes the request's travel)". Lines from the device then line up with the core's.
b. House time zone (S). The report's header says the core's zone name, whether it is the admin's setting or the machine's, and its UTC offset at `MadeAt`. No API change: the keeper reads `Zone` itself.
c. Device table (S to M). A section "Devices": for each device id the report's lines name, plus the reporter's: id, platform, added, last signed in, removed or not, and the name (tagged in the shareable form, as names are now). Capped at 50 rows, saying how many it left out. Core-only.
d. Discovery and relay logs (L).
   - Each of `orpheum discovery` and `orpheum relay` keeps a Recent, as the core and node do (slogx `NewKeeping`, and D609's two files in its state directory).
   - Each answers one new route, its recent lines, to its paired core alone: the relay by the household secret it already shares with the core (ownrelay pairs and tests each minute, internal/core/ownrelay/doc.go); the discovery by the credential the core already holds with it (which one is unverified; to read in household-discovery.md before building).
   - The keeper asks both beside the nodes, within `NodeAnswerWithin` (5 s, keeper.go:31), and names either absent with why, as a node is.
   - The hosted Connect and the paid relay are never asked: they serve many households, and D524 §1 keeps a report away from the service.

#### Cost
- a: S, API schema change (one optional field). b: S, none. c: S to M, none.
- d: L. No node protocol bump. Changes the discovery's and relay's own routes (discoveryproto or the relay's pairing protocol, unverified which carries it). No migration.
- Personal data: the relay's log holds client addresses (D604 §4). Fields are pseudonymised by default and addresses in free text scrubbed (D524 "How"), so the shareable form holds tags. The zone is coarse, and the device's own zone is already in the report.

#### Questions for the owner
- "The device table": the household's account devices (my reading), or a node's disk devices (`devices` on the nodeHello line)? Recommended: account devices, those the report names.
- Ask the discovery and relay for their logs only when they are the household's own? Recommended: yes, never the hosted ones.
- Keep the house's zone in the shareable form? Recommended: yes; it is needed to read times, and the device's is there already.
- Build d after a, b and c? Recommended: yes; a to c are small and core-only.
- Asked 2026-12-07, from building d: nothing on the core said outright that its discovery is the
  household's own; `discovery.Status.IsOwnDiscovery` inferred it (enrolled and claimed, its issuer
  not the suggested one, and no realm, account or account site), which an operator's single
  discovery serving several households with no realm would pass. **Answered (the owner,
  2026-12-07): the discovery says so of itself, D638.** Its status answer carries
  `isHouseholdsOwnDiscovery`, which `orpheum discovery` alone says; the core asks only a claimed
  discovery whose last status answer said it, and the inference is gone. A discovery that says
  nothing, the hosted one and any older one, is never asked.

**Built (2026-12-04, a and b).** A report has a "Clocks" section in both forms: the core's zone, the
admin's setting or the machine's own, and its UTC offset when the report was made
(`problemreport.Parts.Zone`, read from the settings by the assembly), and the device's clock as the
web app's report sent it (`deviceNowMs`), ahead of or behind the core's by the milliseconds between
it and the report's `MadeAt`, the request's travel included. The core's `MadeAt` stands for
`receivedAtMs`: the keeper takes it as the request arrives.

**Built (2026-12-04, c).** A downloaded report has a "Devices" section: the reporter's account device
(kept as `deviceId` in the gathering from now on) and each device its lines name by `deviceId` or a
key ending in `DeviceId` (`toDeviceId`, `partnerDeviceId`, `memberDeviceId` and the rest), the newest
line's first, at most 50, saying how many more. A row is the id, the name (tagged in the shareable
form), the platform (scrubbed), when added, last signed in and removed, read as the report is
rendered, as the Folders section is (the proposal was silent on when). An id the database does not
hold is not listed. A report made on the command line (`orpheum bugreport`) has no section: it
reads the core's log after its database is closed.

**Built (2026-12-07, d).** `orpheum relay` and `orpheum discovery` keep a recent log as the core
does, and each tells it to its own core alone: the relay to the core it paired, by the household
secret; the discovery to the core it claimed, and only when the core's status says the discovery
is the household's own (`Status.IsOwnDiscovery`; since D638, the discovery saying so of itself). The keeper asks both beside the nodes, all at
once, each within `NodeAnswerWithin` on the keeper's clock, and keeps their lines, and those from
before each last started, as sections "own relay" and "own discovery", made safe by the path
every component's lines take. Each that gave none is named absent with why: no own relay is
paired (a paid relay is never asked), the core is enrolled with no discovery, its discovery is a
hosted service (never asked), no answer within 5 s, or what failed, said with no host, address or
URL. The command that serves hands both to the keeper after they open
(`assembly.Services.AskOwnServices`); a report made on the command line names neither.


### E4. The node's lines from before its restart; the node cannot name the file on a refused open

- **Built** (2026-12-04, a and b in one bump, node protocol 88; 5000 lines a node, as for the
  core): `nodeproto.RecentLog` carries `earlier`, `earlierUnread`, `earlierFailure`
  (`RecentLogEarlierMost`), and the report lists "node <name>, before it last started" before the
  node's own; `BytesFile.FileID` travels as the query `fileId` (`library.Located.FileID`), and
  `fileOpenRefused` names it.

#### What is there now
- D609 §6 left this open: "a node's lines from before its restart are in its files and not yet in a report made in the app" (working-notes.md, D609 §6).
- The node writes the files: it opens its log with the instance's recent-log folder (cmd/orpheum/node.go:67 calls `leveledLogger`, which passes `config.Instance.recentLogFolder()`, cmd/orpheum/operations.go:100-101, :126-129).
- The node's answer reads memory only: `serveRecentLog` adds `server.recent.Lines(now)` (internal/node/byteserver/recentlog.go:24-38). `nodeproto.RecentLog` has `Lines` alone (internal/nodeproto/recentlog.go:18-21).
- The core does read its own earlier lines (`Recent.Earlier`, keeper.go:233-254, at most `EarlierLinesMost` = 5000, keeper.go:40), as component "core, before it last started" (keeper.go:45).
- The refused open: `refusedOpen` / `logRefusedOpen` (internal/node/byteserver/byteserver.go:200-252). The INFO or WARN line `fileOpenRefused` has `status`, `reason`, `rootPath`, `payloadHash`; the path and error are DEBUG only (:245-252). The node is never told the file's id: `BytesFile` is `rootPath`, `path`, `payloadHash` (internal/nodeproto/bytes.go:13-21), built at internal/core/library/playable.go:164 and sent from internal/core/playback/playback.go:629-638.
- The core's side of the same read logs `fileId` and `playbackId` but not `payloadHash` (internal/core/api/playback.go:580-596, :655-658). So the two lines join only by time and node.

#### Proposal
a. Earlier lines. `nodeproto.RecentLog` gains `Earlier []LogLine`, `EarlierUnread int` and `EarlierFailure string`, all omitempty. The node fills them from `recent.Earlier(5000)`. The keeper adds a component "<node>, before it last started" as it does for the core, and an older node's empty answer adds nothing. The files are in the node's instance folder, not on a media disk, so a stalled media disk does not hold the answer.
   Option: a separate route for the earlier lines. Not recommended: one more route to version for no gain.
b. Name the file. `BytesFile` gains `FileID int64` (query `fileId`), set by the core where it builds the target. The node logs `fileId` on `fileOpenRefused`. The node's line then joins the core's by `fileId` and stands alone in a node's log.
   Cheaper option without a bump: the core adds `payloadHash` to its own refusal lines, and a reader joins by hash. Not recommended, since 1b bumps the protocol anyway; take b in the same bump.

#### Cost
M. Bumps the node protocol (wire type fields, route query). No API schema change. No migration. Personal data: none added; ids and counts only; the earlier lines are scrubbed as the core's are.

#### Questions for the owner
- 5000 earlier lines a node, as for the core? Recommended: yes; with several nodes the report is still bounded by D524's summary limit.


### E5. Missing fields: Watch Together's `signedInBy`; a scan's library and its counts

- **Built** (2026-12-04, as approved): the join lines and the device lines carry `userId`, the
  name is at DEBUG (`togetherJoinedName`, `togetherJoinRefusedName`), the hub's device is
  `memberDeviceId`; `nodeListedRoot` and `nodeScanFinished` carry `scanId`, `libraryIds` and the
  counts, the end its `outcome` and `removedCount` (`Ingester.EndScan`). `leaderDeviceId` keeps its
  name: it is the hub's device, and no account device shares the key.

#### What is there now
- `signedInBy` (internal/core/api/together.go:476-500) finds the person and the account device behind a join or a socket. What is logged of it:
  - togetherJoined: `sessionId`, `memberId`, `name`, `isSignedIn` (together.go:567-568). No `userId`.
  - togetherJoinRefused: `name`, `err` (together.go:562-563). No `userId`.
  - deviceConnected / deviceDisconnected: `sessionId`, `memberId`, `deviceId`, `role`, `client` (internal/core/api/together_socket.go:124-131, :143-144). No `userId`, though `signedIn` is in hand (:108).
  - `name` on both join lines is the person's chosen name, at INFO. go.md §10 says names are never at INFO.
  - `deviceId` means two things. In together_socket.go:125 and internal/core/together/player_log.go:51 it is the hub's device in a session. In together.go:731 and :752 it is the account device (`principal.DeviceID`), which go.md §10 lists as `deviceId`.
- Scans (internal/core/library):
  - scanListingSent has `scanId` (scans.go:529-532). nodeListedRoot has no `scanId` (scans_records.go:51-53). scanRestarted has no `scanId` (scans.go:437-439). nodeScanFinished has `scanId` and counts listed, toExamine, examined, errors (scans_records.go:217-221).
  - No line names the scan's library. The ingester knows them, `scanState.libraryIDs` (ingest.go:94-97).
  - New and changed are told apart at compare.go:216-229 (`!isStored` is new; stored and not as listed is changed) but only summed as `toExamineCount`.
  - Removals: `len(judged.unseenFileIDs)` (complete.go:54-66). No line logs how many were removed; scanRemovalsWithheld logs `wouldRemove` only when withheld (complete.go:58-61). I found no count in `removePlaces` (places_of_file.go:64 onward).

#### Proposal
- Watch Together:
  - togetherJoined and togetherJoinRefused add `userId` when signed in. `name` moves to a DEBUG line beside them.
  - deviceConnected and deviceDisconnected add `userId` when the device said hello signed in, and `isGuestReceiver`.
  - The hub's device key is renamed `memberDeviceId` (together_socket.go:125, player_log.go:51), so `deviceId` means the account device everywhere. The event names stay.
- Scans:
  - nodeListedRoot and scanRestarted add `scanId`.
  - `TakenListing` (compare.go:29-33) gains `NewCount`, `ChangedCount`, `ReadAgainCount`; nodeListedRoot logs them.
  - Completion returns what it did: `IngestScan` on a scanComplete hands back `removedCount` and the outcome (complete, unreadable, withheld). nodeScanFinished logs `removedCount` and `outcome`.
  - Both lines log `libraryIds`, as a comma-joined list of numbers under a key added to problemreport's shape keys (the values are the code's ids, not free text). A scan of a root that no library uses logs none.
  - No cache schema change: the counts are in hand on the line that logs them.

#### Cost
S. No protocol, no API schema, no migration. Personal data: removes a name from INFO; adds ids and counts.

#### Questions for the owner
- Rename the hub's `deviceId` to `memberDeviceId`? Recommended: yes; a reader joining by `deviceId` now joins two different things.
- `name` off INFO on the join lines? Recommended: yes, as go.md §10 says.


### E6. A page freeze report and a casting problem report carry no playback number

- **Built** (2026-12-04, as approved). The condition held: the one route that takes a playback by
  its id is the admin's `POST /now-playing/{id}/stop` (`TestNowPlaying_TheAdminSeesAPlaybackAndStopsItWithAMessage`
  refuses another person `GET /now-playing`; the declaration is held by
  `TestArch_EveryHandlerChecksTheCallersItsOperationDeclares`), and a playback's own routes take
  its secret token and refuse another person's (`TestChunks_AnotherPersonsTokenIsRefused`). A
  freeze names the Play page's own playback (`playbackPlayingHere`); the receiver tells its
  session the playback it plays by (`together.Playback.PlaybackID`, `withPlaybackId`), and the
  remote's report carries it, the Chromecast receiver app's too (its `device.ts`);
  `problemReportMade` says no `playbackId` where none was sent.

#### What is there now
- The core already takes and logs `playbackId` on `POST /client-problems` (internal/core/api/client_problems.go:44-48, :112 via `joiningAttributes`).
- Page freezes: `reportPageFreezes` sends `reportFailure(text, "Orpheum:", { bound: "freezes" })` with no `playbackId` (web/apps/web/src/page-freezes.ts:58-66). `PageDoing` holds `screen` and `isFilmPlaying` only (:30-35). client-main.tsx:110-113 fills them. The SDK's facts already allow `playbackId` (web/packages/sdk/src/problem.ts:249-258).
- Casting problem report: the remote's Report a problem builds the playback from the session's snapshot and the receiver's `PlaybackReport`, with no `playbackId` (web/apps/web/src/cast-remote-report.tsx:24-38). `PlaybackReport` has none (web/packages/sdk/src/together.ts:134-142), nor does the core's `together.Playback` (internal/core/together/playback.go:16-26). The player's own report does carry it (problem-report.tsx:227-235).
- The core logs problemReportMade with `playbackId` whenever a playback is sent, so a cast report logs `playbackId=0` (internal/core/problemreport/keeper.go:193-197).

#### Proposal
- Freeze: `PageDoing` gains `playbackId: () => number | undefined`. The play page registers its `decision.playbackId` while it plays and clears it at its end (a small holder beside play-state.ts). The freeze report passes `playbackId` in its facts. No core change; the line then reads `pageFailed ... playbackId=..`.
- Cast report:
  - Recommended: `together.Playback` gains `playbackId` (omitempty), the receiver sets it from its decision (device.ts already has `decision.playbackId`, :479; guest-part after item 2), the SDK's `PlaybackReport` carries it, and `receiverReportedNow` passes it.
  - Other option: the remote sends the cast's id and the core finds the receiver's playback itself. More core code, and the remote already holds the report.
  - keeper.go logs `playbackId` only when it is not 0.

#### Cost
S. Changes the Watch Together message schema (one optional field) and the SDK type; no node protocol, no migration. Personal data: an id only.

#### Questions for the owner
- Every member of a session is told each device's `Playback` (D247 §8). Is a playback id safe to show them? Recommended: yes, if the playback routes check that the playback is the caller's (unverified; to check before building). If not, send it to the cast's own person's remote only.


### The order of building

1. Items 5 and 6 first: small, no protocol, no migration; they make every later test easier to read.
2. Item 2 next: one capability and the receiver's sink; it closes a real silence (D590 §3, §4).
3. Item 1a (core folder ids, migration 0106) next: it is the base item 1b needs.
4. Items 1b and 4 together: one node protocol bump, 87 to 88, for folder ids, `fileId` and earlier lines.
5. Item 3 last: a to c are quick, but d needs new routes on the discovery and relay and an owner's answer first.
