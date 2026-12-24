# What needs the admin

The 40 kinds of `AttentionItemBody` at the base commit, the entry each marks (K12), and where its action
leads. Today's words are in `locales/en-attention.ts`; run `clarify` on each, and keep K5 and K15.
Until slice 6 the API's six groups stay and the client maps them: `titlesToCheck` and `librarySetup` to
Libraries, `update` to Updates and backups, `network` and `settings` to themselves, `system` to System.

*(Filed 2026-12-24: the base commit is not in the repository; the fit report checked these kinds against
`main` that day. `scansLimited` and `scansUnmatched` are already in `librarySetup`
(`needs_attention_pages.go`). Kinds that change group change both ends of `AttentionPagesBody`, with
no shim ([the plan](../../plans/server-and-you-2026-12-24.md) §1).)*

| Kind | Marks | Leads to |
| --- | --- | --- |
| `needsMatch` | Libraries | Needs a match |
| `seriesReadWrongly`, `filmsWithoutSound` | Libraries | The title's page for one; for more, a list under To fix. Said once, never as a count and again by name |
| `folderOffline`, `diskOffline`, `folderWaiting`, `unread`, `rescanGaveUp` | Libraries | The library's page, at the folder |
| `failedFiles` | Libraries | Files with problems. A notice, not a problem (D583 §3) |
| `scansLimited`, `scansUnmatched` | Libraries | The place that explains it today |
| `stoodAside`, `copyRefused`, `rekeyEquivocated`, `addressesExpired`, `removed`, `deadEnds`, `protocolEnding`, `homePortExposed`, `certificateMissing` | Network | Its warning on Network (K42) |
| `updateAvailable`, `securityFix`, `updateWaitsOnDiscovery`, `updateCheckFailed`, `composePinned`, `composeNewer` | Updates and backups | The Updates part |
| `keyRefused`, `keyMissing`, `secretNeedsReentry` | Settings | The key's row |
| `traktNotAnswering`, `traktAppRefused`, `traktClockApart` | Settings | The Trakt row |
| `machineLocked`, `machineOutdated`, `machineSilent`, `diskFull` | Diagnostics | This machine |
| `finding` | Diagnostics | Checks, at that check |
| `workFailing` | Diagnostics | Activity, failed ones |
| `destinationDown` | Diagnostics | Activity, which says what waits for it |
| `unknownFailures` | Diagnostics | Unexplained failures (K14) |

## New kinds

| What | Marks | Why | Slice |
| --- | --- | --- | --- |
| A backup copy could not be written (`lastCopyFailure`) | Updates and backups | Only System shows it today, and System goes | 4 |
| A new problem report | Diagnostics | Nothing tells the admin one arrived. A notice, ended by looking, as failed files are | 6 |
| Work stuck on a disk that does not answer | Diagnostics | Only System shows it (D233 §10) | 6 |
| A machine too slow to convert | Diagnostics | Films are refused because of it (D457). A notice | 6 |
| Many wrong links in an hour | Network | Someone may be guessing (D778 §2). **The owner sets the threshold** at slice 6's plan gate | 6 |

A certificate close to its end needs none: it renews by itself, and `certificateMissing` and a failed
job speak when it does not. Its date is in Connection details.
