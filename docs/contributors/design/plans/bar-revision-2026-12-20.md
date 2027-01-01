# Slice: the bar, revised

Where it stands: [status.md](../../status.md), row `bar-revision`.

**Goal.** The bar of what plays becomes × · one button for what plays · icon transport · one pill,
on desktop and phone, and can be emptied.

**Rulings.** B1–B13 ([spec.md](../research/bar-revision-2026-12-20/spec.md)), with the settlements
and the owner's answers recorded in D766.

**Mockups.** In `orpheum-ops/design/bar-revision-2026-12-20/`: `1-desktop.png` (five states),
`2-phone.png` (today and three states), `3-close-while-hosting.png`.

**Depends on.** Nothing new: the revamp's session store, `useControlSet`, D764's film window.

## Build

1. **Layout** (`now-playing-bar.tsx`, `now-playing.css`): × first; `Opener` as the one button (B4)
   with the two-line title and times; the transport centred on the viewport on desktop
   (position it against the window's centre, not the bar's; the rail is outside the bar), left in
   row 2 on the phone; Talk then the pill at the right. The progress line stays.
2. **Transport** (`control-set.ts`): `desktopBar` and `phoneBar` both give previous, play/pause
   and next for episodes and tracks, play/pause alone for films, no seek steps; hidden when this
   person may not control (R24).
3. **The pill** (`now-playing-chips.tsx`): one pill replaces the two chips; its words in
   `locales/en-now-playing.ts`; grey at the default, status blue otherwise; opens the sheet at its
   top.
4. **×**: per the table in B11. The host's confirm (B12) reuses R25's End dialog, reworded, as a
   bottom sheet on the phone.
5. **Hidden last played** (B13): a per-person flag on the server, set by ×, cleared by the next
   play; Home's `lastPlayed` is left out while it holds; the idle bar is then the pill alone.
6. **Picture-in-picture** (B7): ▶, ⏮, ⏭ open the film window for video when not cast; ⏸ never
   does. A closed window pauses outside Watch Together (amend `film-window.ts`'s "closed"
   handling, D764 §4); inside it, only this device's window goes.
   *As built (2026-12-20):* ▶ opens the window, on a computer alone, in Chrome and Edge, and in
   Safari while the film is still loaded; elsewhere it opens the Play page. The bar of a film kept
   in the window has ▶/⏸ alone. *As built (2026-12-21, D772 §1):* the bar of an episode kept in the
   film's own window shows ⏮ ▶/⏸ ⏭; ⏮ or ⏭ plays the one before or after it in that window, which
   stays open and follows, the page behind it staying. Its hidden Play page gives way to the next
   one's, which plays in the very video the window holds. With the window closed, ⏮ or ⏭ opens it
   again on the next episode, as ▶ does. Where only the video's own picture-in-picture holds it
   (Safari), the video cannot follow, as it leaves with its Play page, so ⏮ or ⏭ shows the
   next episode's Play page. A film's bar keeps ▶/⏸ alone. In Watch Together
   the bar works the session alone and opens no window.

## Delete

- The idle bar's labelled Play (`now-playing-idle.tsx`) and its words.
- The two chips and their words ("With 2" and the rest).
- The bar's back and forward 10 s buttons.
- Any test that only pins what is deleted (say so in the commit, as `Test-Weakened`).

## Tests

- Layout: one row on desktop, two on the phone, four parts in order; the transport's centre is the
  window's centre within 1 px at two title lengths and with the rail (browser test).
- Transport per kind: episode, film, first episode, last episode, guest without control.
- Pill words and colour for: here alone, cast alone, hosting, guest, handing over.
- × for each row of B11's table; the host's confirm, both answers; Keep watching changes nothing.
- B13: after ×, Home's answer has no `lastPlayed` for that person on a second device; playing
  anything brings it back.
- B7: ▶ opens the window for video, not for audio, not while cast; ⏸ does not; closing it pauses
  alone and leaves the session playing in Watch Together.
- On the play page of the bar's film, the bar is the pill alone (keep the existing test).

## Done when

- The tests above pass, and the bar matches the mockups on a computer and on a phone on staging.
- The new D-entry is written and the earlier rulings are marked replaced.
- The ui.md catalogue's bar entry is current.
- A verification-queue item covers the picture-in-picture and cross-device parts by hand.
