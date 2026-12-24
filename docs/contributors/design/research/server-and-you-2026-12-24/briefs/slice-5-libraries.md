# Slice 5: libraries

**Goal:** everything wrong with the collection is under Libraries.

- **Rulings:** K20–K25. **Mockup:** `libraries`.
- **Depends on:** slice 1.
- **Server work:** `failedFiles`, `scansLimited` and `scansUnmatched` move from the `system` group to
  `librarySetup`.
  *Filed 2026-12-24: `scansLimited` and `scansUnmatched` are there already
  (`needs_attention_pages.go`); only `failedFiles` is left to check.*

## Build

1. To fix, above the libraries, with only the rows that have something in them.
2. **The library's page gains the held-back removals in full** (K23): bring `WaitingRoot`'s reason, since
   when, count and first names to `RootAnswers`, and keep one of the two parts, not both.
3. It gains what could not be read and what is offline, with `unreadFixText`'s advice (K24).
4. Files with problems at `/failed-files`, by name, those that won't play or scan first.
5. Library rows in place of cards; path and counts by filing on the library's page.

## Delete

`WhatWaits`, `OfflineStorage` and `SystemFilingReports` from System; `identify` and `failedFiles` from
Server's list.

## Watch

- Removal asks first, as the irreversible action, with the names in view. This is the one place in the
  cleanup where a mistake loses what people watched.
- A failed file has no library in the API. Don't group by library; none is needed for K22.
- The name shown is a path's last part, from outside: long names wrap, `dir="auto"`.

## Tests

- A withheld root on the library's page shows its first names before its button, and System does not.
- Opening Libraries does not mark failed files seen; opening Files with problems does.
- Order: a `play` failure before a newer `pictures` one.
