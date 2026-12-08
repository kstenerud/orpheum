> **ABOUTME:** the owner's audit of 2026-12-08: is the code's size justified, where is it fragile, how
> the clients come to share packages with React Native, and which outside tools would earn their place.
> A summary of three agents' reports, with what the lead checked against the code.

# Codebase audit, 2026-12-08

The owner asked (2026-12-08): "The LOC count has gotten pretty big, and it could be justified, but I
want to make sure", with the TypeScript under scrutiny because it is sent to clients and will be part
of the React Native clients, a plan for components both can depend on, expert practice for the UI, and
outside tools weighed against writing our own. Three agents read the code without changing it:

- [the Go code](audit-go-2026-12-08.md)
- [the TypeScript clients](audit-web-2026-12-08.md)
- [packages shared with React Native clients](audit-shared-clients-2026-12-08.md)

Nothing here is decided. Each proposal is the owner's to take or leave (rule 1), and each new
dependency is the owner's (rule 3).

## The size

| | Production | Of which comments and blanks | Tests | Generated |
| --- | --- | --- | --- | --- |
| Go | 198k | about 60k (44k comments) | 181k | 25k |
| TypeScript | 137k written by hand | 20–27% comments | 146k | about 14k (the API's types) |
| Gate scripts (Python) | 16k | | 13k | |
| Documentation | 179k | | | |

**Verdict: mostly justified by what the product does; not padded.** Both audits put what could go
without losing a feature at about 5% (Go 5–8k lines by hand and 2k generated; TypeScript 5–7%). The
lint caps (short functions, files of at most 800 lines) cost roughly a tenth in lines and buy short
functions. The number moves further only by cutting features: the audits name Trakt (4.1k), the
signing and trust chain (6.5k), and disc parsing (2.1k) as the large optional ones.

The return is elsewhere: **bytes sent to a client before it can draw**, **one fragile seam in the
server**, and **structure that a second client would otherwise have to copy**.

## What the lead checked

Each of these was read in the code or the build after the agents reported (agent-failures A109):

- The title page's chunk statically reaches the player and hls.js chunk (732 KB) through
  `watching.ts`'s chunk, in the build of 2026-12-08. The `vite.config.ts` groups meant to stop this
  do not.
- `api.Dependencies` has 47 fields; `internal/core/jobs/destination.go` parses seven kinds of
  destination back out of prefixed strings; `browse.sql` and `browse_orders.sql` are 730 and 296
  lines; the `shouldServeDebugMetrics` setting exists and is read in `serve.go`.
- `typescript.md` already says server state goes through TanStack Query "once it lands"; the web app
  has 66 `createContext` uses (the agent counted 86 with the packages) and 70
  `.catch(() => undefined)`; `apps/web/src` is one folder of 593 production files.

Not checked by the lead: every figure marked unverified in the reports, the estimates of lines saved,
and everything about React Native's present state (the agent's dated sources).

## The findings that matter, in order

1. **The title page loads the player and hls.js** (web F1, high; 228 KB gzipped a visit on a TV). A
   small fix, and a size budget per page so the next leak fails a gate.
2. **The hand-off of work from core to node** (Go, high). The job queue's record of which nodes are
   parked is separate from the node service's record of which are connected, kept in step by signals;
   parking, built for an outside host being down, now also carries capacity limits. This seam made
   v0.8.35's stall on production and most of the `fix(nodes)`, `fix(chunks)` and `fix(jobqueue)`
   commits since October. Proposed: the node service alone says a node is up, capacity is checked as
   a job is claimed, destinations are a typed sum, and one test interleaves hello, park, signal,
   lease expiry and preempt. A redesign: the owner's.
3. **Home's first load is 48 chunks, 261 KB gzipped**, carrying WebRTC, Watch Together, voice and Cast
   that most visits never use, with 56 chunks under 2 KB (web F2, high).
4. **Context used to pass parameters** (web F3, high): it meets the lint's parameter limit on paper,
   hides the props, and re-renders every reader while a film plays. A case of a gate's letter met and
   its spirit not.
5. **Messages on the sockets are parsed by hand**, and a missing number becomes 0 without a word (web
   F5, a correctness bug); three copies of the helper behave differently.
6. **The browse queries** are written once per direction and per kind, with the library-access clause
   repeated; a missed edit there is a privacy bug (Go, medium-high).
7. **Errors become HTTP statuses in a dozen places**, and one nobody mapped is a 500 (Go, medium).
8. **The server is wired in two places** with 78 late setters (Go, medium).
9. **Eight reporting channels and no measures** (Go, medium): the node parked on production was found
   by reading the database.
10. **Web tests are tied to markup** (web F12): 2,579 `querySelector` against 244 queries by role, so a
    restructure breaks hundreds of tests that check no behaviour.

## Outside tools

| Tool | Replaces | Recommendation |
| --- | --- | --- |
| TanStack Query | `use-resource`, `use-pages`, `polling`, `use-request`, `remembered`: 1.8k lines and 1.2k of tests | take it: the standard already expects it, and it runs unchanged in React Native |
| React Compiler | hand memoising; much of the re-render cost | take it: build-time only |
| Valibot (or a schema for socket messages generated like the API's) | the hand parsers | take one of the two |
| knip, size-limit | nothing; they find dead exports and hold a byte budget | take them: development only |
| stdlib `expvar` | nothing; gives measures with no dependency | take it |
| go-tuf | 1.5–2.5k of the signing chain | only if the chain is still changing |
| FFmpeg's own disc reading | 1–1.5k of disc parsing | unverified; a spike first |
| a router, React Aria / Radix, TanStack Virtual, Norigin | | no: small here, or they fight the D-pad engine |
| a job queue or migration library | | no: ours hold rules theirs do not |

## Sharing with React Native

Recommended: **share logic and hooks, give each platform thin views of its own**; do not port the web
views through react-native-web. Today about 11% of the web app, 59% of the SDK and 48% of the player
is free of the DOM and of React; the logic sitting in views is what a second client would copy. The
path: split the SDK into a core and browser adapters, the player into a core and the hls.js engine,
move the app's model and hooks out of its views, and make the style tokens data. The first two steps
help the web client by themselves.

**The test client:** Android, built in Docker in the sandbox, installed by adb on the Fire TV stick
and the Pixel, driven by Maestro (or `adb input` and a `uiautomator` dump), with an emulator under KVM
for CI. Version 1 signs in over HTTP, lists a library, moves focus by D-pad and plays one item. It
proves the shared packages run on Hermes under the native focus engine; it does not prove playback
over WebRTC, which needs the native module the October research already foresaw, the largest single
piece of the whole move.

Known hard points: Hermes has no `crypto.subtle` (the SDK's cryptography needs an interface with a
pure-JS implementation behind it); react-native-webrtc cannot carry media on its data channels.
