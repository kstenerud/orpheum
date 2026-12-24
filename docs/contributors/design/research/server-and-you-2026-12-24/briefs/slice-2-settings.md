# Slice 2: settings

**Goal:** a short page for a household, and all 153 settings behind a warning.

- **Rulings:** K50–K57. **Mockups:** `settings`, `settings-warning`, `settings-advanced` (which shows 16
  real settings as a sample).
- **Depends on:** nothing. **Server work:** none: `GET /config` has `isModified` and `?onlyModified`.
  `/settings/advanced` already fits the stranger-report pattern for `/settings/<word>`.

## Build

1. The short page: Household, Services, then Advanced settings. **Until slices 3 and 4 land it also
   holds upload speed, router port, backup frequency and the update check**, or they would sit behind
   the wall meanwhile. Units are a person's: 90 days, not 2160 hours, converted at the field.
2. Services: a row a service. Its key's whole page of today (state, last characters, entering, must be
   entered again, refused, Remove) opens from it, with OpenSubtitles' downloads left today beside it.
   TMDB with no key set says it uses Orpheum's own.
3. The wall (K51), then the list: search, "Only those someone set", section headings, a row a setting
   with today's control, info and reset.
4. Links to one setting (K55), from the old section addresses too.
5. Unread settings at the foot (K57); their Needs you line goes.

## Delete

`SettingsIndex`, `SectionPage`, `sectionOrder`'s use as pages, the Show advanced settings switch and its
storage key, `settings.summaries` (one of which promises a server name that no setting holds).

## Watch

- `addressAtHome` and `addressAtHomeLearnedFrom` were kept off section pages on purpose (K54).
- `ServerUploadMbps` and `shouldCheckForUpdates` can be unanswered; the short page must show that.
- On a television focus arrives on the search box, whose keyboard opens only on OK.

## Tests

- Every key in `internal/core/settings/testdata/setting-keys.json` is found by the search and can be
  changed, or is one of the two that link to Network.
- The wall is asked each time, or once "Ask me each time" is off, never again in this browser.
- `/settings/slow-links?setting=chunkHoldSeconds` lands on that row, focused, without the wall.
- `settings*.test.tsx` and `settings-pages.browser.test.tsx` pin the index and pages.

## Done when

No page says "Every setting here is advanced."
