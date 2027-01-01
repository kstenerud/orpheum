# Slice: the player's way back

Where it stands: [status.md](../../status.md), row `player-back`.

**Goal.** The bar keeps what plays on the film's Play page with ‹ in the place of ×, full screen has
the same way back at its bottom, an upright phone's controls stand by the thumb, and a guest stays on
the page until they choose to leave, and is asked first.

**Rulings.** P1–P21 ([spec.md](../research/player-back-2026-12-22/spec.md)), with the settlements
and the owner's answers to the fit report recorded in D787. **Where D787 and this brief differ, D787
holds.**

**Mockups.** In `orpheum-ops/design/player-back-2026-12-22/`: `1-window.png`, `2-full-screen.png`,
`3-phone-upright.png`, `4-phone-side.png`, `5-phone-bar.png`, `6-guest-leaves.png`,
`7-up-next-upright.png`, `8-remote.png`, `9-film-name.png`. Mockup 3's remote draws Talk in the bar,
not its row, and that is right (D787 §8).

## What D787 adds to the build

- **The film in the bar is this device's** (D787 §1–§5). Step 3's "the Play page must hand the bar
  its film" becomes one store of the film this browser played, written by the player and the remote,
  read by every tab, cleared at sign-out. The home's `lastPlayed` and its hide
  (`now-playing-close.tsx`) go. Its own tests: each of §1–§5's cases.
- **A guest by link has the bar** (D787 §6): the host's film and ‹; its film is gone once they leave.
- **The guard of P16** (D787 §7): what lets go, and nothing else.
- **The remote's row** (D787 §8): `SessionTalk` leaves `RemoteMenus`.
- **The session names its film's second line** (D787 §9): server, wire and SDK, beside `filmName`.
- **A way back where there is none** (D787 §5): the failed page and the bare player keep the film in
  the bar, whose × clears it.

## Build

File names were as the package's author last saw them; check them. The order is a suggestion.

1. **Leaving asks first, in red** (P18, P19): `LeaveButton`, drawn by `together-watching-with.tsx`
   and `together-guest-controls.tsx`, and ‹ share one question, so neither can skip it. Reuse
   `ConfirmButton`, `ConfirmDialog` and `nowPlaying.keepWatching`, without `isHarmless`.
   **A guest stays on the page** (P16): do it in one place in the routing, not page by page.
2. **× on the left on a phone** (P11): `now-playing-bar.tsx` and `now-playing-idle.tsx` draw
   `CloseButton` and `HideButton` after the film on a phone; draw them first in every form.
3. **The bar on the film's Play page** (P1–P3, P5): `Bar`'s `isOnItsPlayer` branch draws the pill
   alone today. It becomes the way back, Talk and the pill. Playing alone on this device goes
   through `IdleBar` with `hasLastPlayed` false, which has no player to read, so the Play page must
   hand the bar its film, its live source and its parent page (INTEGRATE.md, Step 2).
4. **The way back**: `BackArrow` (`player-back.tsx`) gains the bar's form, over `useBackPress`, with
   poster and two lines. One component for the bar and full screen. For a guest it is a button that
   opens step 1's question, not a link (P17).
5. **Take the old ones away** (P4, P15): `PlayBack` in `play-up.tsx` off a television, `OverlayBack`
   at the overlay's top, and `CasteeTop` in `play-castee.tsx` while a film plays. Keep the `h1` for a
   screen reader, and the name `castee-play-sign` gives the remote's section.
6. **Up next and ‹.** A press on the overlay's ← while Up next shows puts the offer away instead of
   leaving (`up-next-offer.ts`, by `overlay-up.ts`'s class). The way back at full screen's bottom
   keeps that.
7. **Full screen** (P6–P9): `OverlayRowsOf` (`player-overlay.tsx`), `player-controls.tsx` and
   `player-overlay.css`. The phone's centre buttons and the offers place themselves by the measured
   lift and drop (`overlay-measure.ts`); check both with the taller bottom and the empty top.
8. **Ends** (P10): `TargetTimeline` draws Ends inside the times where no bar shows it, and nowhere
   else, instead of `.timeline__ends` on hover or focus. Use one wording for the bar and the
   timeline: "Ends 21:40", without the colon of `playerControls.endsAt`.
9. **The upright controls** (P12–P14): the player and the remote both draw `PhonePlayer`, so lay the
   panel out once, there. The timeline, the pad and the menus need one box, which they do not have
   now. `page-controls.css` and `play-castee.css` keep only what differs. `--remote-pad-short` is
   the existing rule for a short screen.
10. **One player for both targets** (P20): off an upright phone, draw the remote with the player's own
   overlay over `RemotePicture`, by the target `OverlayOver` already takes, and not by a second
   layout. Keep what only a cast has: its start, the TV not heard, its wait for the TV's remote.
11. **Offers upright** (P21): draw `ConvenienceArea` over the picture as the overlay does, for the
   player and the remote, in place of `BarOffers`' row and the remote's own top right corner.
   `SkippedSign`, in that row today, goes to the panel's top.

## Delete

- The overlay's ← and the heading above an upright film, with their styles, off a television.
- The remote's top row and its sign while a film plays, with their styles.
- The remote's two columns (`play-castee.css`), and whatever of `play-castee.tsx` only laid them out.
- `.timeline__ends` and its hover and focus rules, and the finger and phone exceptions beside it.
- What a guest's browsing alone needed (P16): the guest's branch of `CloseButton`, and the bar on
  other pages for a guest. Check each has no other use first.
- Tests that pin only what is deleted (say so in the commit, as `Test-Weakened`).

## Tests

The way back and the bar:

- On the film's Play page ‹, poster, title and times are one control, a link to the parent page; no ×
  and no transport in the bar; alone, hosting and cast.
- Pressing it alone stops the film with its place kept; hosting, the session goes on. A press while
  Up next shows does what it does today.
- The poster's left edge is the same on the Play page and off it, within 1 px, on a computer and a
  phone (browser test).
- The bar's times follow a seek and stay on screen with the controls hidden.
- The page has one way back in the window, in full screen, while opening, after a failed start, and
  on the remote before and after a film is on it.
- On a phone, ×'s centre and the first button's below it agree within 1 px.
- A television's arrows still reach its ← and pill; a keyboard reaches ‹ in the bar.

Leaving:

- A guest's ‹ in the window, in full screen and while no film is on, and Leave in each place it is
  drawn: each sends nothing until Leave is pressed in the question.
- A signed-in guest cannot reach another page of the app while in the session, by each way the fit
  report lists: Back asks the question, and an address or a second tab goes to the group's film. Once
  they have left, they can.
- A film the host changes to is the group's, a guest's page following it, as today.
- `play-group-shell.test.tsx` pins the old rule in "goes elsewhere in the app a member still…" and
  "keeps the session's one connection as the guest goes elsewhere…", and `now-playing.test.tsx` in
  "leaves a guest's session by the ×…". Replace them by the new rule's; do not only delete them.
- Keep watching, Escape and a press outside send nothing, and the film plays on.
- ‹ and the pop-up's Leave end in the same place, for a guest by link and a signed-in one.

Full screen:

- At 1,440 and 1,280 px, and a phone on its side at 780 × 360 and 667 × 375, each with Talk, "On This
  device · Together" and a long title: nothing overlaps, wraps or leaves the screen; at 1,440 px the
  transport's centre is the screen's within 1 px (browser test).
- Offers clear the controls in both layouts.

Ends:

- One Ends on the page in the window, on an upright phone and on the remote, in the bar; one in full
  screen and on a television, by the position; by touch and mouse alike; none with no length.

The upright controls (browser tests, the player and the remote):

- At 360 px wide with the browser's bars showing (587 px of page, the bar included) nothing scrolls,
  no button is under 44 px, and the last buttons are 24 px clear of the bar.
- The first and last buttons of the player's row share their centres with back and forward 10 s; the
  remote's three are centred under pause; each within 1 px.
- An offer or the skipped note appearing or going moves no button. An offer stays inside the
  picture, Still watching with its two buttons included; pressing it does not also press the picture.

The remote as the player (browser tests):

- On a computer, and on a phone on its side at 780 × 360 and 780 × 304, every control the two share
  stands in the same place in both, within 1 px, given the same room; nothing overlaps.
- The remote's controls do not hide, and the sound menu sets the TV's volume.

## Done when

- The tests pass, and staging matches the mockups on a computer and a phone.
- The D-entry is written, the changed rulings are marked, and the ui.md catalogue is current.
- A verification-queue item covers, on a real phone: the panel by thumb in a browser with bars at the
  top and bottom, whether the round buttons stand out enough on the grey, a phone on its side with a
  notch, and × above play.
