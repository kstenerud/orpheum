# The independent audit

On 2026-12-24 a second agent, which had not seen how the proposal was made, checked it against the
source at its base commit and the decision log. It ran no tests and opened no live site. The author then
checked the blockers and the points marked † in the source or the decisions, and accepted every finding.

*(Filed 2026-12-24: the base commit is not in the repository; the lead's fit report checked the
package against `main` as it stood on 2026-12-24 instead. The art in `posters/` was not filed: the owner's own pictures
replace it ([the plan](../../plans/server-and-you-2026-12-24.md) §6).)*

## Blockers

| Finding | What was done |
| --- | --- |
| "Reached from outside" was cut as a copy of Network. It is a check of its own (D243 §7) † | Moved to Connection details, slice 3 |
| A locked media machine lost its only remedy, "Run without confinement" (D450 §1) † | K17; mockup `overview-trouble` |
| Removals a scan holds back had no verdict. Only System shows the file names, so admins would have confirmed deletions unseen † | K23, slice 5 |
| System went before its contents had homes | Slices reordered, seven became eight; System empties last |

## Major

| Finding | What was done |
| --- | --- |
| Failures of unknown cause had no home † | K14; the owner agreed |
| ui.md 13 and D538 §12 contradicted, unlisted † | Marks kept (K12); the flat list agreed by the owner |
| D225 §5 contradicted, unlisted † | Listed; a different build stays a problem |
| D399 and D403 contradicted † | Redrawn to keep the three sections and the dialog; the owner agreed the buttons' move |
| The away switch misdescribed: it is personal, and on by default (D606) † | K43; the owner agreed the move |
| Network designed only as linked | K40, K42; mockup `network-unlinked` |
| A TV's QR code would have landed on a page without activation (D288) † | `addresses.md`, slice 8; the owner agreed the move |
| Redirects incomplete; the stranger-report routes missed † | `addresses.md`; most addresses now stay |
| Server work understated; a claim about the backups' disk the API can't support † | Slices 4–6; K48 |
| Slice 2 hid three everyday settings behind the wall for a while | They stay on the short page until 3 and 4 |
| The advanced list exposed two settings Network owns † | K54 |
| Screen edges on a television missing | K74 |
| Thirteen rare states without a verdict | Each has a row in `inventory.md` |

## Minor

All taken: the "done when" that contradicted itself; three settings behind "backups kept"; unanswered
settings; what "changed" means (K53); when failed files count as seen (K22); the four cases of links on
Devices (K72); the controller row, now by whether one is connected. For a television: folded headings
(K56), text to select when a copy is refused (K61), a chart that needs no hover (K66), Sign out never
taking arrival (K70).

## Confirmed correct

153 settings in 13 sections, 10 important, 6 sections with none; `isModified` on the config API; the
duplicated update steps, update check and titles; 12 entries under Server while the Orpheum account link
shows; the MPTCP note's own words; what D462 §8, D722 §9, D725 §2, D726 §2 and D755 §4 say.

## Since the audit

K76, the row of made-up films under Poster size, and the art in `posters/` were asked for by the owner
afterwards. The second agent has not seen either.

## Not verified by anyone

- The mockups against ui.md's sizes, focus and contrast rules in a real build. The slices' looks do that.
- Rare states on a live server. Staging showed none of: locked, silent, unlinked, stood aside, held back.
- The per-slice "None" for server work, beyond reading the API document.
- Anything on a television.
