# Slice 0: parts and sizes

**Goal:** every shared part this revamp needs exists once, in the gallery, before any screen uses
it, so later slices only assemble.

- **Rulings:** `spec/components.md` (all of it), R11, R13, R43, R59, R90.
- **Mockups:** rows E and F for the bar and pad; row G for the over-the-picture styles.
- **Depends on:** nothing.

## Build

1. The size tokens in `components.md` into `tokens.css`, in its naming style.
2. **ControlSet**: a pure function from (media type, position in the queue, rights, form) to the
   ordered list of controls. Unit-test it as a table: film / episode / last episode / music ×
   host / alone / guest with and without Can control × desktop bar / phone bar / pad.
3. **SessionChip** (both kinds) drawn from a session value passed in, with its lit and unlit looks.
4. **NowPlayingBar** as a layout taking a ControlSet view and the chips: desktop, phone (film row
   + chip row), idle, and the over-the-picture variant. Reshape the existing now-playing bar into
   it rather than starting a second one.
5. **Pad** as a layout taking the same ControlSet.
6. **HandOverNote** in its three states (waiting with countdown, no answer, declined).
7. Add each to ui.md's catalogue of parts and to `/ui-gallery`, fed by fixed session values.

## Delete

Nothing yet: screens still use the old parts until slices 2–4 switch them.

## Tests

- ControlSet table test (above).
- Each part's browser test walks ui.md's checklist first four (mouse, finger, keyboard, remote).
- Press areas are at least 44 px where the drawn size is smaller.

## Done when

The gallery shows every part in every variant, ControlSet's table passes, and no screen changed.
This slice has looks only in the gallery; use the design cycle for them.
