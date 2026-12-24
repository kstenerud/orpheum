# Playbook

Use the 2026-12-19 playbook
(`docs/contributors/design/research/ui-revamp-2026-12-19/PLAYBOOK.md`): its standing rules, its eight
steps for a slice and its owner gates all apply. Read `K` for `R`, and this package's `spec/`. What
differs:

*(Filed 2026-12-24: `spec/` is this folder; `posters/` was not filed, and the owner's own pictures
replace it ([the plan](../../plans/server-and-you-2026-12-24.md) §6).)*

## Standing rules, added

1. **The inventory is the safety net.** Tick each row in `spec/inventory.md` as its slice lands. A page
   or component is deleted only when nothing in it is unticked.
2. **Build the new home before emptying the old one.** At no commit may a warning, a remedy or a setting
   have no place in the client.
3. **Look at the rare states.** Staging shows few of them. For each slice, draw the states its brief
   names in the gallery with fixed values: locked, silent, unlinked, stood aside, held-back removals,
   unanswered, empty.
4. **Fictional names only.** The repository's gate refuses unlisted titles (`posters/` has fourteen
   invented ones, for the owner to list). Never copy a path, title,
   address or account name from staging into a test, a commit, a report or a screenshot; staging's
   attention and check lines are full of them.

## Baseline (Stage B)

On staging, as an admin and as a viewer, at 1280 and 390 wide: every page under Server and You. Record
detect's counts, critique's scores, and each page's height and word count. For comparison, on
2026-12-24 at 500 px wide: System 9,688 px and 1,976 words; Network 2,953 px and 538; Account 3,093 px
and 436.

## impeccable

`distill` and `clarify` in every slice; `harden` in 3, 5 and 6; `layout` on phone in 5, 7 and 8. The
static detector found nothing in `system.css`, `settings.css` and `listed-pages-frame.css`: the trouble
is what the pages say, so weigh critique over detect. The styling commands stay unused.

## Order

| Slice | Brief | Needs |
| --- | --- | --- |
| 1 Cut | `briefs/slice-1-cut.md` | – |
| 2 Settings | `briefs/slice-2-settings.md` | – |
| 3 Network | `briefs/slice-3-network.md` | 2 |
| 4 Updates and backups | `briefs/slice-4-updates-and-backups.md` | 2 |
| 5 Libraries | `briefs/slice-5-libraries.md` | 1 |
| 6 Overview and Diagnostics | `briefs/slice-6-overview-and-diagnostics.md` | 3, 4, 5 |
| 7 People | `briefs/slice-7-people.md` | – |
| 8 You | `briefs/slice-8-you.md` | 3 |

## Final (Stage F)

1. Measure the baseline pages again, and show both in one table.
2. Every inventory row is ticked. Every address in `spec/addresses.md` leads where it says.
3. Walk, on a phone and with a remote: a server with nothing wrong; a fresh server not linked; a locked
   machine; a scan holding back removals; adding a TV by code and by QR; changing one advanced setting
   and setting it back.
4. Search the client and `docs/users/` for the old names: System page, Needs attention, Users,
   Manage, Files that failed, Library ordering.
