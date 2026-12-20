# The playback and navigation revamp (2026-12-19)

> **Filed in the repository** (2026-12-19). Kept as the package was handed over, with two
> differences of place: the `spec/` files stand beside this one, and the mockups (`mockups/`) are in
> the operations repository at `orpheum-ops/design/ui-revamp-2026-12-19/`, their invented titles
> being refused by the media-name gate. The canvas is the owner's, at
> <https://claude.ai/artifact/Nfz8LvNsEmER6Q1F4jUKnj>. `progress.md` is not kept: its headings are
> the plan's. The owner's answers to the lead's fit report changed some rulings: they are D752–D755
> in the [decision log](../../../decisions/working-notes.md), which win where they differ, and the
> build is the [plan](../../plans/ui-revamp-2026-12-19.md)'s.

A design handoff for Orpheum's web client, made by the owner with a design agent after an audit of
the client on staging (desktop and phone) and of its source as of the commit "docs(verification):
VQ503, a television's arrival in Manage and Switch user drawn at once, on the TCL TV and a Fire TV".
It settles how films are played, cast and watched together, what the player and the bar look like,
who sees what, and how people get around. The owner has decided every ruling in it.

The working canvas, with the audit, the live inventory, the research and the mockups, is the
owner's: https://claude.ai/artifact/Nfz8LvNsEmER6Q1F4jUKnj

## Why

The audit found four kinds of problem, and every ruling answers one or more:

- **Too much information**: codecs, paths, Mb/s and debug tools shown to every viewer.
- **Dead ends and duplicate paths**: three ways back from the player, a cast that waited forever
  with the timeline at 0:00, Play-on opened from three places with three different contents.
- **Unclear separation**: casting and Watch Together controls scattered over pop-ups, signs,
  panels and bars.
- **State**: "what plays, where, with whom" held in seven stores, so screens disagreed.

The last revamp also spent much of its time removing copies of the same part. This one builds each
part once, first (slice 0), and deletes what it replaces in the slice that replaces it.

## What is in here

| File | What it is |
| --- | --- |
| `INTEGRATE.md` | How to fit this into the repo. **Start here**; discuss with the owner before writing anything |
| `spec/rulings.md` | The owner's decisions, numbered R1–R91 |
| `spec/state-model.md` | The one session object, its states and the transitions that must hold |
| `spec/components.md` | The shared parts, the sizes, the full-screen readability values, and the copies to remove |
| `spec/out-of-scope.md` | What this revamp does not touch (account, device and server screens among them) |
| `PLAYBOOK.md` | Stages from preflight to sign-off, with gates and when to run which impeccable command |
| `briefs/slice-0` … `slice-7` | One brief per slice: rulings, mockups, what to build, delete and test |
| `progress.md` | A template for the slice status and reports |
| `mockups/row-a.png` … `row-g.png` | The mockups, one image per row, desktop beside phone, with numbered notes. Titles in them are invented |

## The mockup rows

| Row | Shows |
| --- | --- |
| A | Browsing while a film plays: the title page, the bar, the rail and the phone tabs |
| B | The sheet, hosting and casting at once (desktop host, phone guest) |
| C | Handing the film to another screen, and no answer after 30 s |
| D | Nothing playing yet: the idle bar, a screen picked before Play |
| E | The bar's buttons for a film, an episode and music |
| F | The remote while casting, a guest without control, waiting for the TV |
| G | Full screen, controls shown and hidden, phone landscape, over an all-white frame |
