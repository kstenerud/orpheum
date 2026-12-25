# Inventory: everything these pages show or do, and where it goes

**A slice may not delete a component until every row it holds is done.** "Cut" leaves the interface;
the API keeps it. Paths are under `web/apps/web/src/`. A slice cell's "done" marks a row that slice has
built.

## System (`system.tsx` and its parts)

| Today | Where | After | Slice |
| --- | --- | --- | --- |
| Links across the top | `system-contents.tsx` | Cut | 1, done |
| Build, commit, date, uncommitted changes, started | `system.tsx` BuildFacts | Version: Updates and backups. All: This machine | 6 (done) |
| Go version, distributor, description, release, codename, kernel, platform | HostFacts | One line in This machine, for example "Debian 13, linux/amd64"; all of it in Copy details | 1 (done), 6 (done) |
| The same again for each media node | NodeSoftware | Shown when there are several machines or the build differs | 1, done |
| "This machine runs a different Orpheum build" | NodeSoftware | Problem (`machineOutdated` or the build check) | 6 (done) |
| Links that didn't work in the last hour | `system.tsx` | Problem over a threshold; the count in Connection details | 6 (done) |
| Certificate's name and expiry | CertificateFacts | Connection details | 3, done |
| Database sizes; folders with free space | DatabaseSize, Disks | Overview, a figure per real disk; folders in This machine | 6 (done) |
| MPTCP note | MultipathTcpNote | Cut | 1, done |
| Address in your home: learned, set, guessed, unknown; setting it; its refusals | `system-address-at-home.tsx` | Network, every state | 3, done |
| What doctor finds | Findings | Problems: Overview. All: Checks. In slice 1, passes fold under "8 checks passed" | 1 (done), 6 (done) |
| Work waiting by kind, oldest, failed | QueueHealth | Activity, kinds with something in them | 1 (done), 6 (done) |
| What is down, why, next look | DownDestinations | Activity, and `destinationDown` | 6 (done) |
| Outside services: rates | OutsideServices | Cut | 1, done |
| Outside services: key refused, missing, untried | OutsideServices | Beside the key in Settings | 2 (done) |
| Outside services: downloads left today, when they return, asked to wait | ProviderStatus | Beside OpenSubtitles in Settings | 2 (done) |
| Folders and disks offline | OfflineStorage | The library's page (K24) | 5 (done) |
| Removals a scan holds back, with first names and the remove button | `system-waiting.tsx` WaitingRemovals | The library's page (K23) | 5 (done) |
| What could not be read, with its fix | UnreadPaths | The library's page (K24) | 5 (done) |
| FFmpeg version and hash, runs as, last heard | NodeSoftware | This machine | 6 (done) |
| Jobs running of slots, waiting, last moved | `system-work.tsx` NodeWorkView | Activity | 6 (done) |
| Broken-invariant count; jobs given up for losses | NodeWorkView | This machine, only when above zero | 6 (done) |
| Sandbox in force, or what is missing; the calm older-kernel note (D454 §1, §3) | `node-confinement.tsx` | This machine; missing parts are a problem | 6 (done) |
| Locked: the risk, Run without confinement; who allowed it, when | `node-unconfined.tsx` | K17 | 6 (done) |
| Graphics card verdict; speed | HardwareEncoding, EncodeSpeed | One line on Overview; both in This machine | 6 (done) |
| Too slow to convert | EncodeSpeed | Notice, and This machine | 6 (done) |
| No card seen: why, and the guide | HardwareEncoding | This machine | 6 (done) |
| Card for VAAPI; a named card that failed | `system-card.tsx` | This machine (K64) | 6 (done) |
| Cards seen; encoder trials with FFmpeg's words | EncoderTrials | This machine, folded | 1 (fold, done), 6 |
| Films' chunks of their budget | `system.tsx` | This machine; `diskFull` when it matters | 6 (done) |
| Readers at once, for each disk | NodeDevices | This machine | 6 (done) |
| Work stuck on a disk | `node-stuck.tsx` | Problem, and This machine | 6 (done) |
| Not connected: silent, needs an update, not heard from; the hint | notConnectedText | Problem, and This machine | 6 (done, but for "not heard from", which is not a problem: the owner's to rule) |
| This machine is gone for good | `system.tsx` | This machine | 6 (done) |
| Updates | UpdateSystem | Cut: a copy of Update | 1, done |
| The house's network: ports, router, what fell back, the restart, the script's way | `system-network.tsx` | Network, every state | 3, done |
| Resource use | `system-resource-use.tsx` | Diagnostics (K66) | 6 (done) |
| Backups: now, with keys, list, folder, copies, copy failed | `system-backups.tsx` | Updates and backups | 4, done |
| Problem reports: list, shareable, full, other library's names, summary, delete, **apply a sound offset for everyone** | `system-problem-reports.tsx` | Diagnostics, whole | 6 (done) |
| Reports of wrong filing | `filing-report.tsx` | Libraries (K25) | 5 (done) |
| Reached from outside: the check, each hop | `system-reachability.tsx` | Connection details, "Check from outside", where a public name is set | 3, done |
| Pointer to Network | SystemRemoteAccess | Cut | 1, done |
| The server's own videos | `system-videos.tsx` | Stays in the Debug drawer | 6 (done) |

## Needs attention

| Today | After | Slice |
| --- | --- | --- |
| Sections by page, with a heading icon and "Go to" | One flat list (K11) | 6 (done) |
| Titles named after their count | Said once | 1, done |
| Check details with file paths in a line | The check's name and what to do; the detail stays where the line leads | 1, done |
| Failures of unknown cause: kinds, counts, errors, Copy report | Diagnostics (K14) | 6 (done) |
| Nothing needs you | Overview (K10) | 6 (done) |

## Settings, Jobs, Files that failed, Needs a match, Developer

| Today | After | Slice |
| --- | --- | --- |
| Settings' index, 13 section pages, Show advanced settings | K50–K52 | 2 (done) |
| Search over settings and keys | On Advanced settings; keys found lead to their rows | 2 (done) |
| Each setting: label, key, control, info with its starting value and details, reset with its confirm, Saved, refusal, unanswered | All kept | 2 (done) |
| Keys: state, last characters, new value, must be entered again, refused, info, Remove | Settings › Services | 2 (done) |
| Settings not read by this release: value, why, delete | K57 | 2 (done) |
| Upload speed, router port, backup frequency, update check | **On the short page until slices 3 and 4 give them their homes**; the interim section is gone | 2 (done), then 3 (done: the upload speed and router port), 4 (done: backup frequency, update check) |
| Jobs: filters, progress, waiting for, cancel, failures arrived at | Activity (K63) | 6 (done) |
| Files that failed: New marks, whole error, Copy for the report | Files with problems (K22) | 5 (done) |
| Needs a match: two kinds, Look again, choosing | K21 | 5 (done) |
| Developer | Debug tools | 6 (done) |
| UI gallery | Diagnostics for an admin; You for a developer who does not administer | 6 (done) |
| "Go to your Orpheum account" | Network | 3, done |
| Away from home with the switch off: where to administer instead | Stays in place of Server's list | – |

## Libraries and Users

| Today | After | Slice |
| --- | --- | --- |
| Create a library, Rescan everything, rescan progress | Libraries | 5 (done) |
| A card a library: path, counts by filing, how it is watched | A row: name, count, how it is watched. Path and counts on the library's page | 5 (done) |
| Three buttons over the page | K30 | 7, done |
| Accounts, invitations, roles and their dialogs | As now (D399, D403) | 7, done |
| A person's page: name, note, role, reset link with Cancel and Renew, own link, add a device, devices, Remove | As now | 7, done |

## You

| Today | After | Slice |
| --- | --- | --- |
| Signed in as | Account's first row, with the household | 8, done |
| What a device signed in by code may not do | K73 | 8, done |
| Activate a device: code, name, check code, warning, scanned code, Cast to it | Devices (K72) | 8, done |
| Play the next episode | Account | 8, done |
| Change password | Account, a row that opens the form | 8, done |
| Administering from away | Network (K43) | 3, done |
| Your server at home; your own link | Devices (K72) | 8, done |
| Trakt: link, linked as, unlink, what is sent, the disclaimer Trakt asks for | Account. **The disclaimer stays word for word** | 8, done |
| Your devices: five and All, rename, remove, dates, by code, sign out elsewhere | Devices; actions in the row's "…", the dates in full there | 8, done |
| This device: name, install, audio delay, poster size, controller, subtitles, timing test, screen edges on a TV; not listed as theirs | K74, every state | 8, done |
| Poster size: − and +, Default, each still at its end | K74, with a row of made-up films under it (K76) | 8, done |
| Library ordering | K75 | 8, done |
| Report a problem | As now | – |
| Switch user or sign out | K70, K71 | 8, done |
| About, Privacy | As now | – |
