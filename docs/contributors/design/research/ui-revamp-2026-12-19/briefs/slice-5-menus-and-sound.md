# Slice 5: player menus, quality and sound

**Goal:** two player menus with short, plain pages; quality defaults that follow the network;
one sound balance control.

- **Rulings:** R60–R63.
- **Mockups:** none drawn beyond the menu buttons in rows C and G; the rulings are the spec.
  Draw the pages in the gallery first and agree them with the owner as a look.
- **Depends on:** slices 2 and 3.

## Build

1. Audio & subtitles (speech bubble): two lists, subtitle timing only while a subtitle is on,
   held buttons repeat, saved per file, Reset.
2. Settings (⚙): rows showing their value, each opening its own page: Quality (with "This network
   is limited" and, in a browser, "Remembered for this network · Forget"), Sound (Even out loud
   scenes, Clear voices where available).
3. Device settings gain Audio delay and the two quality defaults, placed where device settings are
   today (their page is otherwise out of scope).
4. Voices ↔ Film balance in Watching with; voice levelling on arrival; ducking while anyone talks;
   less or none while casting.
5. While casting, every player setting acts on the cast screen.

## Delete

Start over in the player; the per-file audio offset; the per-person volume sliders (now Adjust
volume in the ⋮); the old More menu.

## Server work (worktree)

Remembering "limited" by public address needs the server. Loudness measured at scan time is its own
plan (out-of-scope.md); until it lands, a film without a measured loudness is treated as level.

## Tests

- Subtitle timing hidden with subtitles off; steps of 0.1 s; saved per file.
- Quality row text for each case (unlimited, limited by the phone, limited by the switch).
- Ducking engages while a voice is active and releases after about half a second.

## Done when

The menus match the rulings on desktop, phone and the remote, and the deleted controls are gone.
