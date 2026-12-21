> **ABOUTME:** Pieces of code that look alike where it is not yet clear whether they are the same
> thing (D229 §3). Each waits for the question that would settle it; audits revisit them.

# The look-alike watch list

[D229](decisions/working-notes.md#d229--code-that-looks-alike-is-merged-only-when-it-is-the-same-thing-settled-look-alikes-are-listed-here-and-doubtful-ones-are-watched)
says code is merged only when it is the same concept. What an audit found alike and could not
judge goes here, with the question that would settle it. A settled entry leaves this list: merged
if it is one thing, or added to D229 §2's table, with why, if it is two. Audit checklist item 10
reads this list and D229 §2 before reporting duplicates.

| Look-alikes | Found | The question that settles it |
| --- | --- | --- |
| CSS `.poster-grid__card` (browse) and `.continue-watching__play` (home) | audit-2026-09-29 | Is a Continue Watching item a poster card with progress on it, or its own kind of tile? If the first, they are one component. |
| The wait-then-attach hook in `play.tsx` and `subtitles.tsx` | audit-2026-09-29 | The two are the same pattern; a generic hook would defeat the `exhaustive-deps` lint. Is there a shape that keeps the lint's check, or does a third copy appear? |
| The doubling waits in `kept-path.ts` (a better path: 30 s to 10 min, reset on `online`) and `discovery-gate-message.tsx`'s `pathLostRetryAfterMs` (a lost path: 5 s to 1 min) | the loader's lost path, 2026-11-13 | Both double from a first wait to a ceiling; one is a timer loop, the other a page's effect keyed on its tries. Does a third appear, and would one `backoffMs(first, most, tries)` serve all three? |
| `internal/platform/slogx/request.go` (a request's ID in its context, its lines and its answer) and `orpheum-connect`'s `internal/platform/slogx/request.go`, copied from it on 2026-12-01 with its handler made its own | the logging night, 2026-12-01 | Connect's copy differs (its licence line, its own wrapping handler, a route and an answered line beside it). Is the request-ID part alone the same thing in both? If so it becomes a twin held by Connect's twins test; if Connect's keeps growing its own way, it stays two. |
| `internal/core/auth/link_failures.go`'s wait (an address that gave a wrong link secret answered as wrong, unchecked, for 5 s; D778 §1) and `orpheum-connect`'s `internal/clients/link_wait.go`, copied from it on 2026-12-21 without the core's hourly count, keyed by Connect's own `prefixOf` rather than `clientnet.Of`; and `discovery/single/link_wait.go`, the household's own discovery's, copied from Connect's on 2026-12-21, keyed by single's `prefixOf`, since a public tree cannot import `internal/core/auth` | D778's build, 2026-12-21 | All three key an IPv4 address or an IPv6 /64, hold a bounded table and make an address with no room wait. Does any grow a rule the others lack (a longer wait, a count)? If none does, should the wait become a public `discovery/` package all three use? |
| `internal/core/api/route.go`'s `routeOf`, which asks whether a request came from home by its log path, `pathOf(ctx)` ending " from home", and `home_network.go`'s `isFromHome`, which reads the mark `markingHome` set | audit-2026-12-21, item 14 (D780 §7) | `routeOf` reads the log's words so that a route, which grants nothing, stays clear of `TestArch_HomeIsNeverACredential`. Can the two answers ever differ? If one can, which is right; if neither, can that test let a route ask `isFromHome` without letting home grant anything? |
| `web/packages/sdk/src/link.ts`'s link hash (`orpheum-link-v2`) and `web/e2e/discovery-pages.ts`'s `locateHash`, which derives it again with node's crypto and folds no o, i, l or u | audit-2026-12-21, item 14 (D780 §7) | The e2e links are made by the core, so they hold no letter that folds and the two agree. Does an e2e test ever build a link by hand, or the hash change? If so, the e2e should import the SDK's. |
| The selected-pair rule in `web/packages/sdk/src/rtc-pairs.ts` (a stats read's `selectedIds`) and `together-voice-diagnosis.ts`'s pair carrying the call: the transport's selected pair (Chrome, Safari), else one marked selected (Firefox), else a nominated one that succeeded | audit-2026-12-21, item 14 (D780 §7) | Both pick the same pair from the same stats, one for the core's log and a problem report (D761 §6), one for a call's diagnosis. Does either change its rule? If neither, should the diagnosis read `rtc-pairs.ts`'s? |

## Twins

Code copied between this module's public and internal trees, or between Orpheum and
`orpheum-connect`, is a **twin** (the owner, 2026-10-14): at the same path in each, and the same
file but for its licence line and its module path in imports. A change to a twin is made in every
copy, and checked to work there. A test holds each pair together:

| Twin | Copy | Held by |
| --- | --- | --- |
| `internal/platform/clock/clock.go`, `clocktest/fake.go` and `fake_test.go` | `orpheum-connect`'s, same paths | `orpheum-connect`'s twins test, in its `internal/twins` |
| `internal/core/secrets/value.go` | `orpheum-connect`'s, same path | `orpheum-connect`'s twins test, in its `internal/twins` |
| `internal/store/open.go` (the opening; `ours.go` is each project's own), with `writer_gate.go` and `tally.go`, which it uses | `orpheum-connect`'s, same paths | the same |
| `internal/platform/waiting` and `internal/platform/querytally`, every file | `orpheum-connect`'s, same paths | the same |
| `deploy/staging/tunnel.sh` | `orpheum-connect`'s, same path | the same |
| `internal/core/auth/password.go` (argon2id, PHC strings, hash slots; the core's own hashing is `hashing.go`) and its test, `limiter.go` (failed sign-ins), and `internal/platform/randbytes`, every file | `orpheum-connect`'s, same paths, where the service's accounts use them (its `docs/plans/accounts.md`) | the same |

Still copies, not yet twins:

- `web/node_modules/qrcode-generator/dist/qrcode.js` (qrcode-generator 2.0.4, MIT, pinned in
  `web/package.json`): `orpheum-connect`'s `internal/panel/pages/qrcode.js`, byte for byte, which
  its operator's panel draws invitations' QR codes with. A bump in `web/` is copied there too.

- `internal/store`'s migration runner, with the migration window (D272 §5), and
  `orpheum-connect`'s numbered steps without one: they become twins when `orpheum-connect` heads for
  production, whose database must not be lost (the owner, 2026-10-14).

- `discovery/discoveryproto/client.go`'s words for a dead end's reason (D398: `HasIPv6…`,
  `DeadEndCause…`, `PathKind…`, and the ways a path ended, which `discovery/single` sends): the list
  `orpheum-connect`'s `deadEndWord` (`internal/clients/offers.go`) keeps, logging any other word as
  "other". A word added here is added there too, or Connect counts it as "other". The System page
  (`web/apps/web/src/system-discovery.tsx`'s `deadEndCauseWords`) has a third copy of the causes, to
  name them in words, and also shows any word it does not know as "other". A cause added here gets
  its words there too, or the page names it only as "another reason".
