# Slice 8: you

**Goal:** each page under You has one job.

- **Rulings:** K1, K70–K76. **Mockups:** `account`, `devices`, `this-device`, `phone-you`,
  `phone-devices`.
- **Depends on:** slice 3, which takes the away switch. **Server work:** none but the `/devices` route in
  `routes.go` and `client-routes.json`.

## Build

1. The list (K1), with Sign out at its foot, marked dangerous and asking first (K70).
2. Account (K71). The rail's foot, open and closed, leads to it.
3. Devices (K72, K73): the two ways to add, then the devices.
4. **A scanned code:** `/account?code=…&key=…` leads to `/devices` with its query, and
   `loader-activate.tsx` goes there directly. Codes already on a TV's screen must keep working.
5. This device (K74) and Library order (K75).
6. The row of made-up films under Poster size (K76), from the owner's pictures (*filed 2026-12-24:* [the plan](../../../plans/server-and-you-2026-12-24.md) §6, in place of `posters/`), loaded with this page and never with
   the first one. Drawn by PosterCard's own art and caption, not a copy of
   them (ui.md rule 1). `MagnificationSetting` stays the one control; the row stands beside it on This
   device alone.

## Delete

`switch-user*.tsx` and its route, the sections that moved off Account, `thisDevice.elsewhere`.

## Watch

- Focus on arriving at You must not land on Sign out (D733), on a television above all.
- The check code's warning is the owner's own ("a big, easy to understand warning"): keep it whole.
- An admin adds a device for someone else on that person's page, with the same part.
- Trakt's disclaimer stays word for word.
- The fourteen names may need `scripts/media_names.allow`, a gate file: ask the owner (the plan's §6 lists them).

## Tests

- A scanned address of today's form confirms and signs the device in on Devices.
- A session signed in by code sees the sentence and its devices, and none of K73's actions.
- K72's four cases of own link and home address.
- Poster size: each press changes the width of the row's posters to `posterWidth` for that count, on a
  phone, a television and a desktop; the row is no focus stop, asks the server for nothing, and is there with
  no library at all.
- On a television: Back, arrival and Sign out's question by the arrows alone.
- `navigation-places.test.ts`, `navigation-rail.test.tsx`, `navigation-tabs.test.tsx`,
  `navigation-television*.test.tsx`, `account.test.tsx`, `your-devices.test.tsx`, `router.test.ts`,
  `loader-device-code.test.tsx`.

## Done when

No page under You says anything about how the server works.
