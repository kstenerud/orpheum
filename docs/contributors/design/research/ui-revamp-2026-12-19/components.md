# Parts and sizes

What is built once and used everywhere (ui.md rule 1; D740 §1). The last revamp spent much of its
time removing copies of the same thing, so this file names each part, the places that use it, and
the numbers it takes. Slice 0 builds or reshapes the parts before any screen uses them.

## Sizes

These become tokens in `tokens.css` (ui.md rule 11). Pick names in the file's existing style; the
values are the owner's.

| Where | Button (press area) | Icon drawn | Play/pause |
| --- | --- | --- | --- |
| Desktop bar | 44 px | 24 px | 48 px |
| Phone bar | 36 px drawn, 44 px press area | 20 px | – |
| Phone pad | 48 px | 30 px | 60 px |
| Back arrow (←) | 40 px drawn, 44 px press area | 24 px | – |

| Where | Chip height |
| --- | --- |
| Desktop | 36 px |
| Phone | 30 px drawn, 44 px press area |

ui.md rule 2 (every target 44 × 44) stands: where a drawn size is under 44 px, the press area is
still 44 px.

| Bar | Height |
| --- | --- |
| Desktop, playing | 64 px |
| Phone, playing | 56 px (film row) + chip row |
| Idle, either | 48 px |

- Phone chip row: background `#1c1c20`, top border `#3a3a42` (as tokens).
- Icons in the bar and the pad are bare (no circle behind them) on desktop and phone alike.

## Full screen, over the picture (R59)

| | Phone | Desktop |
| --- | --- | --- |
| Dim over the whole picture while the controls show | 40% black | 25% black |
| Top shade height | 130 px | 160 px |
| Bottom shade height | 160 px | 200 px |

- Shades: a gradient from 85% black at the edge, through 50%, to clear.
- Bare icons and text: `drop-shadow(0 1px 3px rgba(0,0,0,.6))` (icons) and the same as a
  text-shadow.
- Timeline: the unplayed track is solid `#5a5a62`, not a translucent white.
- Offers and the talking face carry their own dark backing; they show while the dim does not.
- Check: the controls must read over an all-white frame (mockup row G, last pair).

## The parts

Each part lands in ui.md's catalogue of parts and in `/ui-gallery`, drawn by the part itself.
"Exists?" is what the audit saw on 2026-12-18; check it first (PLAYBOOK.md, slice 0).

| Part | What it is | Used by | Exists? |
| --- | --- | --- | --- |
| **SessionStore** | The one store (`state-model.md`) | Everything below | D740 asked for it; partly |
| **NowPlayingBar** | The bar: film row, transport, chips, Talk. Sizes: desktop, phone, idle, full screen over the picture | Every route, the player, full screen | A now-playing bar exists in three states only |
| **ControlSet** | For a media type and a person's rights, the list of controls in order (R90). The bar, pad and full screen draw a view of it; nothing else decides which buttons show | Bar, pad, full screen, media session (lock screen) | No |
| **SessionChip** (×2) | The output chip and the company chip: label from the session, colour when lit, opens the sheet at its section | Bar, pad's chip row, full screen | No |
| **SessionSheet** | One sheet, sections Playing on and Watching with; side sheet on desktop, bottom sheet on phone | Opened by either chip, nothing else | Session panel exists; pop-ups duplicate it |
| **ScreenList** | Playing on's radio list, with last seen, ⋮ Rename…, Stop there, and the empty state that says why nothing was found | The sheet; the Name this screen prompt | Three Play-on pop-ups today |
| **PersonRow / PersonChip** | Exists (D740 §2). Add the Can control switch and Adjust volume in the row's ⋮ | Watching with, talking face | Yes |
| **InviteInline** | Name, then link + QR, inside Watching with | The sheet only | Two invite components today (InviteDialogs, SessionInvite) |
| **HandOverNote** | Waiting for ‹screen›: countdown, hint, where it will pick up, Cancel; then the no-answer / declined card | Player (desktop), pad (phone) | No time limit today |
| **Pad** | The remote's grid (R43) | Phone player, casting remote, phone full screen | Cast remote exists |
| **OfferCard** | Exists. Moves bottom-right (R56), carries its own backing | Player, full screen | Yes |
| **TalkingFace** | Small face top-right while someone speaks | Full screen and player | Partly (talking ring on PersonChip) |
| **PlayerMenus** | Audio & subtitles, and Settings with its pages (R61–R63) | Player, remote, full screen | A More menu today |
| **DebugDrawer** | One drawer for every developer tool (R72) | Player, remote, sheet, when the device's debug switch is on | Tools are inline today |

## Copies to remove

Each slice brief lists the files. The whole set, so nothing is left behind:

- Three Play-on pop-ups (title page picker, cast sign over the film, the bar's cast button).
  *Done: `CastDialog` is gone; the hand-over card's Try again and Pick another open the sheet at
  Playing on (`player-hand-over.test.tsx`, `cast-dialog.test.tsx`).*
- The Watch Together pop-up, its sign over the film and on the cast remote, and the bar's
  "Session ▴". *Done: `TogetherDialog`, `TogetherButton` and the host's hidden panel behind the
  remote are gone; `<SessionSheet section="watchingWith">` is the one place, opening at Watching with
  and never straight onto the invite (D752 §4; `watch-together.test.tsx`, `together-invite.test.tsx`,
  `together-elsewhere.test.tsx`).*
- The invite dialog chain (two invite components). *Done: `InviteInline` is the one invite, the
  host's controls' too (`watch-together.test.tsx`).*
- The session panel as its own surface (its contents become Watching with).
- ~~`/cast-ready` and `/together` as places a person is sent to.~~ *Kept (D774 §2, §3):
  `/cast-ready` is the receiver's own page between videos (D364 §5), and `/together` an invited
  guest's landing and waiting page (D767); a signed-in person is no longer sent there
  (`play-group-shell.test.tsx`).*
- The compact phone bar, "Back to video", the breadcrumb and "Back to…" in the player.
- The player's own Play-on and Watch Together buttons, "How it plays", Start over, the per-file
  audio offset.
- The separate full-screen control rows and their Together and Cast signs.
- `PageHasTopBarContext` (only ever provided as `false`; its branch in `player-overlay.tsx` never
  runs).
