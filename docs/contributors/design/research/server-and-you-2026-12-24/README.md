# Server and You: the cleanup (2026-12-24)

> **Filed in the repository** (2026-12-24). Kept as the package was handed over, with these
> differences of place: the `spec/` files stand beside this one; the mockups (`mockups/*.png`) are in
> the operations repository at `orpheum-ops/design/server-and-you-2026-12-24/`, and are named here by
> file name alone; the package's SVG posters are not kept, the owner's own pictures replacing them
> (the plan's §6); `INTEGRATE.md` was done by the lead and is not kept, nor `progress.md`, whose
> headings are the plan's. The owner's answers to the lead's fit report and the changes the owner
> made to the package are D830–D839 in the [decision log](../../../decisions/working-notes.md),
> which win where they differ, and the build is the
> [plan](../../plans/server-and-you-2026-12-24.md)'s.

A design handoff for the parts of Orpheum's web client under **Server** (the admin's pages) and
**You** (every person's own), which the playback and navigation revamp of 2026-12-19 left out of
scope. Made by the owner with a design agent, from the source at the package's base commit (not in this repository) and a walk of
staging as an admin, at desktop and phone width. Nothing in the repository was changed.

**Start with the [plan](../../plans/server-and-you-2026-12-24.md).** It says how this fits the
repository and what the owner settled before anything was written.

## Why

These pages accumulated; most of what is on them was never decided. What the audit measured:

- **Good news buries the bad.** On staging, System is 9,688 px tall on a phone. 8 of its 10 checks
  say OK, 14 rows say "0 waiting", and one disk is listed five times.
- **Settings opens empty rooms.** 6 of 13 sections say only "Every setting here is advanced."; 10
  of the 153 settings are marked important.
- **One thing has several homes.** Update steps are on Update and System, the update check in
  Settings and on Update, a film without sound twice on Needs attention.
- **Raw machine text reaches people.** Whole file paths stand in Needs attention's lines.
- **Your account does seven jobs** in one column.

## Who it is for

The owner, 2026-12-24: "One person sets up the server in a household. They need enough knowledge to
set up a NAS (for example a Synology system or OMV), but ideally shouldn't need much more." And of
the settings: they "should all be tunable from the client, but they can be hidden behind an
'advanced' wall like firefox does."

## What is in here

| File | What it is |
| --- | --- |
| `rulings.md` | What is decided, numbered K1–K76, each marked as the owner's or as design to confirm at a gate |
| `inventory.md` | Everything the pages show or do today, rare states included, and where each goes |
| `problems.md` | The 40 kinds of attention item, plus the new ones: which entry each marks and where it leads |
| `addresses.md` | Every address: kept, new or moved, and the lists and docs that must follow |
| `out-of-scope.md` | What this does not touch |
| `PLAYBOOK.md` | Stages and gates: the 2026-12-19 playbook, with what differs |
| `briefs/slice-1` … `slice-8` | One brief a slice: build, delete, server work, tests, done when |
| `audit.md` | The independent audit of this proposal, and what was done about each finding |
| `mockups/*.png` | The screens, in `orpheum-ops`. Names, numbers and addresses in them are invented |

The working canvas is the owner's: <https://claude.ai/code/artifact/2630b8d7-0ee4-42a7-8270-1b8d2474ce45>

## The new shape

**Server**, seven entries: Overview · Libraries · People · Network · Updates and backups · Settings ·
Diagnostics. **You**: Account · Devices · This device · Library order · Report a problem · Sign out;
on a phone Server comes first for an admin, and About stands just above Sign out.
