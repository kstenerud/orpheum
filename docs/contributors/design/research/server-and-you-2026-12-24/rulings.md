# Rulings

Numbered `K<n>` so briefs and decisions can point at one. **Owner** means the owner said it or agreed
to it in so many words on 2026-12-24. **Confirm** means it is this package's design, seen by the owner
at most as a mockup: build it as written, and put it in the fit report or the slice's plan gate so
the owner can change it. Never settle a Confirm by your own reading when the code makes it awkward.

## The rules everything follows

- **K1. The two lists.** *Owner.* Server: Overview, Libraries, People, Network, Updates and backups,
  Settings, Diagnostics. You: Account, Devices, This device, Library order, Report a problem, Sign out.
  A phone's You has Server first for an admin and About just above Sign out. The non-admin developer's
  UI gallery row stays in You (D722 §9).
- **K2. It answers a question someone asks.** *Confirm, as are K3–K7; the owner has seen them.* If
  nobody would act on it, it isn't shown.
- **K3. Working is silent.** A passing check, a zero or an empty queue gets no row. Overview's five
  lines say it once.
- **K4. One home for each fact.** Any other place links to it. Only Advanced settings repeats, since it
  lists every setting.
- **K5. A problem is a sentence and one action.** Raw text sits under Details, on the page it leads to.
- **K6. A setting stands beside its subject.** Tuning is in Advanced settings.
- **K7. One machine means no "machine".** Media nodes are named only when there are two or more, or one
  is in trouble.

## Overview

- **K10. Two parts.** *Owner.* What needs the admin, then "At a glance". With nothing needing them it
  says "Nothing needs you" and fits a phone's screen without scrolling. Mockups `overview`,
  `phone-overview`.
- **K11. One flat list,** problems before notices (`isProblem`), each a sentence with one action that
  leads to the exact place. *Owner.*
- **K12. Marks stay.** Each entry whose page has a problem keeps the warning icon and its accessible
  name; Overview carries the count. *Owner.* The groups are in `problems.md`.
- **K13. At a glance is five lines:** storage (one figure per real disk, media apart from Orpheum's
  own), converting video (graphics card or processor, and how fast), last backup, version, running
  now. *Confirm.* A line whose subject is in trouble moves up into the list.
- **K14. A failure of unknown cause** is one line; the errors in full and Copy report are in
  Diagnostics. *Owner.*
- **K15. No file path in a line on Overview.** *Confirm.* A library, a folder's name or a count is
  enough; the path is on the page the action opens.
- **K16. The MPTCP note goes.** *Owner.* The setup docs may keep it.
- **K17. A locked media machine is a problem of the first rank.** *Confirm.* It reads no media until the
  admin acts. Its action opens the machine's page, with everything D450 §1 shows today: what is
  missing, the risk, the safe fix, "Run without confinement…" and its confirm. The leave is never
  offered on Overview itself. Who accepted it, and when, stays on the machine's page. Mockup
  `overview-trouble`.

## Libraries

- **K20. "To fix" stands above the libraries,** and only the rows with something in them. *Confirm.*
- **K21. Needs a match** keeps its page and address; its filter shows only when both kinds exist.
  *Confirm.*
- **K22. Files with problems** (today Files that failed) is named by the file's name, its id kept in
  Copy for the report. *Confirm.* Files that failed to play or scan (`what` is `play` or `scan`) come
  before those missing only pictures, subtitles or sound work. It is still *seen* when this page opens,
  not when Libraries does (D583 §3).
- **K23. Removals a scan holds back** are on the library's page with the reason, since when, the count
  and the first file names, beside the button that removes them. *Confirm.* Today only System shows the
  names. An admin must never confirm a removal without seeing them.
- **K24. Folders offline or unreadable** are on the library's page with today's fix text, which already
  tells a permission from a damaged file. *Confirm.*
- **K25. Reports of wrong filing** are a row of To fix, while there are any. *Confirm.*

## People

- **K30. Three sections, each with its own buttons.** *Owner.* Accounts has Invite someone, the page's
  one main button, and Create account; Invitations has none; Roles has Create role. D403's one role
  dialog, and every other clause of D399, stand. Button labels are in sentence case.
- **K31. On a phone** a row stacks its name over its note and role. *Confirm.* The note is never
  squeezed into a third column.
- **K32. "Reaches no library"** stays visible wherever a role is chosen or listed. *Confirm.*
- **K33. The addresses stay `/users`.** `/people/<id>` is already a cast member's page.

## Network

- **K40. Both states are designed:** linked (`network`) and not linked (`network-unlinked`). *Confirm.*
  The unlinked page leads with Connect, says an invitation is needed, and keeps "Link another way" with
  the whole of today's flow behind it: the issuer, comparing the identity, the claim key.
- **K41. One sentence says how it is reached.** *Confirm.* Identity, keys, fingerprint, published names,
  IPv6 networks, path counts, ports, the check from outside and Change key are in Connection details.
- **K42. A warning is never inside Connection details.** *Confirm.* A port that fell back, a restart
  that is due, a refused copy, the server having stood aside with Ask again, a key changed twice, a home
  port open to the internet, a failing relay: each stands on Network itself, with its action.
- **K43. "Let me administer from away" is here,** labelled as the admin's own choice. *Owner.* It is the
  person's setting, on unless turned off (D606), and can be changed only from home: away, it says so
  instead of failing.
- **K44. Upload speed and "Let Orpheum open a port on the router"** stand here. *Confirm.* Upload speed
  starts unanswered (`null`) and says so.

## Updates and backups

- **K45. One page for both,** at `/update`. *Owner.* The update pill moves to this entry. *Confirm.*
- **K46. Every state of Update stays:** the steps for each way of installing, a security fix, a pinned
  tag, a release held back, a newer compose file, a failed check, an unanswered check (D184).
- **K47. Backups:** the last one, Back up now, how often, how many are kept (three settings: hourly,
  daily, weekly), where they are, and the backup with the server's keys with its warning. *Confirm.*
  A copy that could not be written (D595 §8) is a problem on Overview.
- **K48. The page never says backups are on the same disk** unless the server knows it. It has no such
  field today, so the words are advice: "Backups stay on this server."

## Settings

- **K50. One short page.** *Owner (the wall); the list is Confirm.* Household: time zone, the language
  titles sort by, watched after, sign-in lapse, artwork's limit. Services: TMDB, OpenSubtitles, the DNS
  token where it is used, Trakt. Then Advanced settings.
- **K51. The wall.** *Owner.* Advanced settings opens on a warning with Cancel, Show advanced settings,
  and "Ask me each time", on by default and kept in this browser. Mockup `settings-warning`.
- **K52. All 153 are there.** *Owner.* Search by name, key and description; "Only those someone set";
  a reset on each; the info each has today.
- **K53. "Set" means a person set it,** even to its starting value (`isModified`). The words say so.
- **K54. The two address settings** (`addressAtHome`, `addressAtHomeLearnedFrom`) are links to Network,
  never fields: Network sets them by its own request.
- **K55. A link to one setting skips the wall** and lands on its row. *Confirm.*
- **K56. The 13 sections stay as headings** in the list, in today's order. *Confirm.* On a television
  they start folded, so 153 rows are never a d-pad walk; a search opens what it finds.
- **K57. Settings this release does not read** go at the foot of Advanced settings and need no one.
  *Confirm.* Deleting one still asks first.

## Diagnostics

- **K60. An index of pages,** each row a one-line summary: Checks, Activity, Problem reports,
  Unexplained failures, Resource use, This machine, Debug tools, and the UI gallery while developer
  pages are shown. *Confirm.*
- **K61. Copy details** is the page's one main button: version, machine and recent errors, with names of
  people, videos and folders hidden. *Confirm.* It reuses the shareable problem report's scrubber
  (D524); there is no second one. Where the browser refuses the copy, the text is shown to select.
- **K62. Checks** lists every check: those that need the admin first, the rest by name with their detail
  folded.
- **K63. Activity** is Jobs: what runs and waits, then failures, then the rest by day. A failure is
  never behind a closed day.
- **K64. This machine** keeps every control System has for a machine: the card, readers for each disk,
  confinement, gone for good. *Confirm.* With several machines there is a section for each. The card
  choice shows with two or more cards, or while one is named.
- **K65. Debug tools** is Developer: an admin's, per device (D755 §4 otherwise stands). *Owner.*
- **K66. Resource use** is a chart of the last day with the same figures as text beneath it. *Confirm.*
  Nothing is only on hover, and what was playing and running stays.

## You

- **K70. Sign out is the last row,** and asks first. *Owner.* It is marked dangerous, so arrival never
  lands on it (D733).
- **K71. Account:** who and at which household, Switch household where there is one, Change password as a
  row that opens the form, Play the next episode, Trakt where the role allows it. *Confirm.* The rail's
  foot leads here.
- **K72. Devices holds adding a device.** *Owner.* Television: the code, the check code and its warning,
  "Cast to it" where offered, all as today. Phone or computer: a QR code and link, the person's own link
  where they have one, else the home address, else the row is absent; where both exist, both are shown,
  each saying what it is for.
- **K73. A session signed in by code** (`canManage` false) sees its devices and the one sentence saying
  why it can do no more; no password, adding, removing or signing out elsewhere. The note about devices
  signed in by code stays.
- **K74. This device:** name, install, poster size, subtitles, audio delay beside its timing test, and
  screen edges on a television (D814). *Confirm.* The controller choice shows while a controller is
  connected or a choice is kept.
- **K76. Poster size shows what it does.** *Owner:* "there should be example posters in a row so that the
  user can see what it would look like." Under the control on This device stands one row of posters with
  their names and years, redrawn at each press. *Confirm, the rest:*
  - At **true size**: the `--poster-width` and caption size in effect, never scaled to fit. The row shows
    as many as the column holds and cuts the last at its edge; it does not wrap or scroll.
  - **The films are made up and ship with the client** (`posters/`, fourteen of them; *filed
    2026-12-24:* the owner's own pictures instead, [the plan](../../plans/server-and-you-2026-12-24.md)
    §6). *Owner:* "we can't guarantee that posters will be available when the user is changing this setting." So the row never
    uses the person's library, never waits, and asks the server for nothing.
  - Fourteen are always enough: it is the most a row holds, on a desktop (`postersARowOf`).
  - It is a picture, not a list: hidden from a screen reader, no links, no focus stop.
  - The control stands above the row, so its buttons stay under the finger as the row grows.
  - The gear's dialog on a page of posters gets no row: the posters behind it are the reading.
- **K75. Library order** is today's page with a library's name, its Show on Home and its "…" on one row
  at phone width. *Confirm.* Amended (plan §7 8.4; the owner, 2026-12-24: "Yes"): one row while the
  name fits, the name on a line of its own when it does not, never cut (VQ501's 16-letter name).
