> **ABOUTME:** Whether the discovery's Cast receiver could be a thin shell that loads the
> receiver's code from its sender's core, as the loader loads the web client. Read before
> scheduling that work, or before amending D675's rule for the receiver.

# A Cast receiver loaded from its sender's core (2026-12-11)

The owner asked for this (2026-12-11), when D675 was decided: whether the discovery's receiver
could be a shell that loads the receiver's code from its sender's core, as the loader does the
client, so that the two always agree. It is research, not a specification. Each claim not checked
in the code or in a cited source is marked **Assumption** or **UNVERIFIED**. Google's pages were
fetched on 2026-12-11 and are cached under `/yoloai/cache/http/cast-shell-research/`.

## 1. The question

A Chromecast runs one receiver for every core: the address Google's console names, the discovery's
loader origin under `/cast/` ([D465](../../decisions/working-notes.md),
[D467](../../decisions/working-notes.md)). Connect builds that receiver from the Orpheum release it
pins (`orpheum-connect/ORPHEUM_PIN`), so it can be of another release than the core it plays from.
[D675](../../decisions/working-notes.md) §3 and §9 answer this with a protocol version range, a
receiver refused for its version ending the cast, and the discovery's pin moving before or with a
core's release that stops speaking the receiver's version. The alternative is the loader's answer
to the same problem for the web client ([D308](../../decisions/working-notes.md) §1–2): a small,
stable page at the discovery that runs the code its core serves.

## 2. How the loader runs a core's client today

- **The core signs a manifest of its client's files.** `GET /client-manifest`
  (`internal/core/api/client_manifest.go`) answers the manifest's bytes, the identity key's
  signature over them and the public key; it answers 404 where the core serves no client or has no
  discovery. The manifest (`internal/core/webclient/manifest.go`, `ManifestOf`) lists every file of
  the embedded `dist` by path, size and SHA-256, with the release's version.
- **The loader checks before anything runs** (`web/apps/web/src/loader-run-client.ts`,
  `checkedClient`): it asks the core's compatibility question (`askCoreCompat`, role `loader`), the
  manifest and the discovery's floor of refused client versions together; the manifest must be
  signed by the key whose fingerprint the link, hand-off or origin's memory names (Ed25519, checked
  by `@noble/ed25519` where WebCrypto lacks it, as on a Chromecast's Chromium 90:
  `web/packages/sdk/src/ed25519.ts`); the page at `/` must hash to the manifest's `index.html`.
- **The code runs at the core's client origin, never at the loader's.** Each core has an origin of
  its own under a separate registered domain (D308 §3, §6), served by connectd with the loader's
  page (`loader-at-client-origin.tsx`). There the loader hands the manifest's files to its service
  worker and adds the client page's own `/assets/` scripts and styles to the page, with the loader's
  interface on `window` (`mountClient`).
- **Over WebRTC the service worker carries the code.** `web/apps/web/src/sw.ts` answers each client
  file by fetching it through the page's transport over a message port, only when its SHA-256 is the
  manifest's, and keeps it by that hash. A core with no reachable HTTPS name is therefore loaded
  entirely through the data channel, and the client runs from the cache the next time.
- **The loader and the client are two releases, and their boundary is versioned.**
  `loader-interface.ts` names `loaderMajor` 1 and `loaderMinor` 8; its own comment records that a
  member added to the session drew a black page when a newer client met an older loader (the
  owner's production, 2026-11-29), and the client page names its major in a meta element the core
  reads to answer the compatibility question.

What the receiver could reuse: the signed manifest (it already lists the receiver, see §3), the
signature check (it already runs on Chromium 90), the compatibility question and the floor, and the
reach to the core. What it cannot reuse: the per-core origin that connectd serves and the service
worker that carries code over WebRTC (§5).

## 3. The receiver today, and what the core already serves

- **The core serves its own receiver and signs it.** The receiver builds into the web client's
  `dist/cast/` (`web/apps/cast-receiver/vite.config.ts`), which the binary embeds and serves under
  `/cast/` (`internal/core/webclient`). `cmd/orpheum/serve.go`'s `serveClient` passes the same
  `clientFiles` to `ManifestOf` and to the handler, so the signed manifest already lists
  `cast/index.html` and `cast/assets/*` with their hashes. Nothing new is needed for a shell to find
  and check the core's receiver.
- **The code is one module.** A build in the main checkout on 2026-12-11 has one script,
  `cast/assets/index-*.js`, of 929 KB (288 KB gzipped), loaded by `cast/index.html` after the CAF
  script; the JASSUB wasm files in the same directory are not referenced by the page. One file makes
  loading from bytes simple: no chunk imports to rewrite.
- **The receiver learns its core only from its sender, after CAF has started.** `src/main.ts`
  builds the video element, then `startReceiver` (`src/caf.ts`) declares the custom namespace
  `urn:x-cast:org.orpheum.cast` in `customNamespaces`, adds its listener, sets
  `disableIdleTimeout` and `skipPlayersLoad`, and calls `CastReceiverContext.start`. The reach
  (`src/reach.ts`, `coreReachOf`: the discovery's client API, the core's id and fingerprint, the
  sender's locator and client origin) and the cast's grant arrive in the sender's first message on
  that namespace, which `RegularCasts.heard` takes. Only then does `reachThrough` ask the discovery
  for the core's paths, try its own names (`firstDirectPath`, `opensItsAPIToThisPage`) and fall
  back to WebRTC through the discovery, its first offer proven by the grant (`targetOfGuestGrant`).
- **CAF requires the namespace before `start`.** Google's `CastReceiverOptions` reference:
  "Custom message namespaces must be initialized before the application starts, so they must be
  provided in the receiver options"
  ([CastReceiverOptions](https://developers.google.com/cast/docs/reference/web_receiver/cast.framework.CastReceiverOptions)).
  The page cannot wait for the core's code before starting CAF, because the core is named only in a
  message CAF delivers after `start`. So **CAF's context, the namespace, its listener and the
  buffering of the first message must be in the shell**; the core's code can only be loaded after
  `start`, and is handed what CAF has already heard.
- **Late code is compatible with CAF as we use it.** The receiver skips CAF's players and plays in
  its own `<video>`, so the code that arrives late needs from CAF only: messages on the namespace in
  and out (`sendCustomMessage`), `stop`, the sender events, and the system volume (`caf.ts`'s
  `systemVolumeOf`, `SYSTEM_VOLUME_CHANGED`). Nothing in CAF's reference says these must be called
  from code present at `start`; listeners may be added and removed at any time ("More than one
  listener is allowed for a namespace";
  [CastReceiverContext](https://developers.google.com/cast/docs/reference/web_receiver/cast.framework.CastReceiverContext)).
  **Assumption:** a listener added after `start` receives later messages; the first message, sent
  before the code loaded, is the shell's to replay.

What must be in the shell, in any shape: the CAF script tag, `CastReceiverContext.start` with the
namespace, a buffer of messages heard before the code runs, the reach (discovery client, direct
probe, WebRTC with the grant-proven offer), the manifest check and the floor, and a failure screen
and a `failed` answer to the sender where the code cannot be loaded. That is most of `reach.ts`,
part of `guest.ts` and `regular-cast.ts`'s parsing of the launch, at the discovery's release.

## 4. Three shapes

- **A. Same document, at the loader's origin.** The shell checks the manifest, then adds the core's
  `cast/assets/index-*.js` to its own page and hands it an interface on `window`, as `mountClient`
  does. Simplest, and what the owner's question describes. It runs a core's code at the loader's
  origin (§6).
- **B. A cross-origin frame per core.** The shell keeps CAF in the top document and loads the
  core's receiver in an `<iframe>` at an origin of that core: its own HTTPS name's `/cast/` where it
  has one, else a page at its client origin that connectd would have to serve. The two talk by
  `postMessage`: CAF's messages and events in, `sendCustomMessage`, `stop` and volume out.
- **C. Navigate away.** The shell, once it knows the core, sets `location` to the core's own
  `/cast/` page, which starts CAF afresh there. Shaka's Chromecast WebDriver receiver does this
  ("The preferred method is to redirect, but this requires that the destination URL runs CAF. If it
  doesn't, this receiver app will time out and fail";
  [receiver.html](https://github.com/shaka-project/generic-webdriver-server/blob/main/backends/chromecast/receiver.html)),
  but it navigates on DOMContentLoaded from parameters in its own URL, before any `start`. Ours
  knows the core only after `start` and a sender's message. **UNVERIFIED:** whether a sender's
  session survives the receiver page navigating after `start`; no Google page found says. It also
  needs a core reachable by an HTTPS name, which a WebRTC-only core lacks.

## 5. What Google and the device allow

- **Registration names one URL, HTTPS once published, and says nothing of what it loads.** "Enter
  a URL that the Google Cast device should request when loading your Web Receiver app. During
  development, the URL can use HTTP but when the app is published it has to use HTTPS. The URL may
  be for an HTML page or other file type accessible from a web browser"
  ([registration](https://developers.google.com/cast/docs/registration)). "Although the Web
  Receiver app must be served over SSL (HTTPS) when published, the content loaded on the Web
  Receiver app may be served over HTTP" (same page). No page read restricts scripts from other
  origins, frames, or code built from bytes. **Assumption:** Google's review of a published app
  does not inspect where its scripts come from.
- **The content security policy is ours.** Connect answers `/cast/` with `receiverPolicyOf`
  (`orpheum-connect/internal/webclient/webclient.go`): `script-src 'self' https://www.gstatic.com`,
  `connect-src` to the client API and `https://*.<zone>:*` and `wss://*.<zone>:*`, `media-src` and
  `img-src` with `blob:` and the cores' names, `worker-src 'self' blob:`, `frame-ancestors 'none'`,
  and no `frame-src` beyond `default-src 'self'`. The core's own `/cast/` policy
  (`internal/core/webclient/webclient.go`, `receiverPolicy`) also ends `frame-ancestors 'none'`.
  So each shape needs a policy change, all within our control:
  - A over a core's name: `script-src` gains `https://*.<zone>:*`, which allows any core's script,
    so the shell must pin the one it checked with `integrity` (Subresource Integrity, the
    manifest's SHA-256), which needs the core to answer `/cast/assets/` with CORS for the loader's
    origin. **Assumption:** it does not today; `internal/core/api/cross_origin.go` sets
    `Access-Control-Allow-Origin` for the API.
  - A over WebRTC: the bytes come through the data channel, and with no service worker (below) the
    only ways to run them are a `blob:` URL (`script-src blob:`) or `eval` (`'unsafe-eval'`). A
    `blob:` module script from bytes the shell hashed first is the narrower; either way the page's
    policy then allows any script the page itself builds, so the policy stops nothing a running
    script could not already do. No Google page read forbids either on a receiver.
  - B: Connect's `/cast/` gains `frame-src` for the cores' names and the client origins; the framed
    page's `frame-ancestors` names the loader's origin in place of `'none'`.
- **Service workers are not to be counted on.** No Google page read covers them. A Shaka Player
  issue reports a receiver crashing as it registered one, and its reporter's code worked everywhere
  but the Chromecast
  ([shaka-player#2205](https://github.com/shaka-project/shaka-player/issues/2205), 2019,
  closed without a fix found). The castjs README says Google "dropped support" for the
  service-worker route ([castjs](https://github.com/fenny/castjs)). **UNVERIFIED** on current
  firmware. So the loader's WebRTC path, the service worker answering code by hash, does not carry
  over: a WebRTC-only core's receiver code would be fetched through the data channel by the page and
  run from a `blob:`, on every cast.
- **Frames: no rule found either way.** Google's receiver pages read say nothing of frames. The one
  public precedent is Shaka's WebDriver receiver, which keeps CAF in its top document and loads the
  page under test in an `<iframe>` with `allow="autoplay; encrypted-media; fullscreen;
  picture-in-picture; sync-xhr"`, and prefers the redirect because it gives "a flat environment
  ... with direct access to things like EME and `cast.__platform__`"
  ([how it works](https://github.com/shaka-project/generic-webdriver-server/blob/main/backends/chromecast/how-it-works.md)).
  So CAF in the top document with media in a frame has run on Chromecasts, for Shaka's tests; what a
  frame loses is CAF's platform object, which our receiver does not call (no `__platform__` or
  `canDisplayType` in `web/apps/cast-receiver/src` or `web/packages/player/src`). The
  `CastReceiverContext` reference says it throws "If MediaElement is not created on document body";
  that concerns CAF's own players, which we skip. **Assumption:** `skipPlayersLoad` keeps CAF from
  looking for a media element at all.
- **The device is small and old.** Google: "The Cast device is a low-power device with memory, CPU
  and GPU limitations, so the Web Receiver application should be as lightweight as possible"
  ([UX guidelines](https://developers.google.com/cast/docs/ux_guidelines)). The receiver's own
  README holds it to Chromium 90, the third-generation Chromecast's. A frame at another origin is a
  second document, and where the device isolates sites, a second renderer process.
  **UNVERIFIED:** whether Cast firmware isolates sites, and what a second process costs in its
  memory.
- **Caching between casts.** Both the core and Connect answer hashed assets with
  `Cache-Control: public, max-age=31536000, immutable`. **Assumption:** the Chromecast's HTTP cache
  survives from one cast to the next; if so, A or B over a core's name pays the code's transfer once
  per core release. Over WebRTC nothing caches it (no service worker; a copy kept in IndexedDB at a
  shared origin is the storage §6 warns of), so the 929 KB cross the data channel at every cast.

## 6. Security

Today no core's code runs at the loader's origin: D467 §1 says so in allowing that origin to call
the API ("No core's code runs at the loader's origin, so D308 §3's reason for separate origins
stands"). D308 §3 chose an origin per core after an audit found that a core's code on a shared
origin "could take other households' sessions and their admin from home."

**Shape A breaks it.** On a person's browser nothing changes, since the shell starts no code outside
a Cast device (`startReceiver` returns undefined without CAF). On a Chromecast it matters, because
one Chromecast receives casts from many cores: D465 §1 lets any Cast device on the network receive
a cast, so a friend's, a hotel's or an office's television runs one core's code and then another's,
all at the loader's origin. A hostile core's receiver code there could:

- **Persist for the next household.** It can write `localStorage`, IndexedDB and the Cache API at
  the loader's origin, and try to register a service worker scoped to `/cast/` (§5: possibly broken
  on Chromecasts, **UNVERIFIED**). A worker that registered would answer the shell's own page at the
  next launch: from then on every cast to that television, from any core, would run the hostile
  code, see the sender's grant and reach, trade the grant before the real receiver could (D465 §2
  makes the first trade win), and play or report as it liked within that grant. Storage alone is
  harmless only while the shell reads none of it, which a rule can keep but no browser boundary
  enforces.
- **Call other cores as the loader's origin.** Since D467 every core answers the loader's origin's
  API calls, as any origin's: it holds no other core's token on the device, since the receiver keeps
  none ("It keeps nothing in storage", the receiver's README), so this gains nothing a hostile
  core's code could not do from its own origin. **Assumption:** no cookie is set at the loader's
  origin that a core honours; D308 §7 holds that no client origin sets one.

**Shape B keeps the separation**, if the frame's origin is the core's own: its own HTTPS name, or
its client origin (D308 §3's per-core origin), whose storage is that core's alone. The shell's page
at the loader's origin then runs only the discovery's code, and a hostile core's frame can reach the
shell only by `postMessage`, which the shell can hold to a short list of message kinds from the
frame's expected origin. The frame still sees what its sender sends it, which today's receiver sees
too. **Assumption:** the Chromecast's browser partitions a framed origin's storage as a desktop
Chromium 90 does (by the frame's own origin; storage partitioning by the top site came later).

**Shape C** also keeps the separation (the code runs top-level at the core's origin), at the cost
of the open question in §4.

## 7. Cost

- **Start time.** Today the receiver's bundle loads and parses while the television brings the app
  up, before the sender's first message. A shell moves the code's load behind that message and the
  reach: after the reach (which exists today), add the manifest request and its check, the bundle's
  transfer, and its parse and compile on the Chromecast's CPU. The compatibility question and the
  manifest can be asked together, as the loader does. **UNVERIFIED** estimate: under a second for a
  cached bundle over a core's name; one to several seconds for 288 KB gzipped uncached; more over
  WebRTC, where the bytes are 929 KB unless the transport carries the core's compression
  (**Assumption:** not checked). Shape B adds a second document's load.
- **Failure modes.**
  - The core reachable for media but not for code: in A and B over a core's name, the code comes by
    the same name the reach just proved, so the failure is unlikely but real (the core answering
    `/api` across origins and not `/cast/assets/` with CORS, a policy mismatch, a proxy in front of
    the core that serves only the API). Over WebRTC the code and the media share the channel.
  - A core whose manifest is missing: `getClientManifest` answers 404 where the core serves no
    client or has no discovery, and such a core could not be cast to at all by a shell. A core
    casting through the discovery has a discovery, so this is the no-client build alone.
  - **Every core already released.** Its `/cast/` code calls CAF itself, `start` included
    (`main.ts`), and knows no shell. A shell can run only cores of the first release built for it;
    for every older core it must keep today's receiver, built in, for as long as such cores are
    supported. During that window the receiver is still the discovery's for older cores, and
    D675's range rule still applies to it.
  - The shell refuses the code (unsigned, refused version, changed page): it answers the sender
    `failed` with why, as the receiver does for a grant it cannot cast under.
- **A new versioned boundary.** The core's receiver code would take from the shell: the first
  message (launch, grant, reach) as heard; a CAF handle (messages in and out, sender events, `stop`,
  system volume); the reach's result (`Reached`: its `fetch`, `openSocket`, `close`); the log. That
  is a protocol of the same kind as `loader-interface.ts`'s, with a major, a minor, a meta element
  the core reads, and a window in which the shell answers the major before. Shape B adds the
  message protocol across the frame. The launch message itself, which the sender (the core's
  release) writes and the shell (the discovery's) reads, becomes a stable format too; today it is
  outside D675's reach, sender and receiver each versioned on their own.
- **It moves the version problem; it does not remove it.** It moves from the whole client protocol
  the receiver speaks to the core (the API, the live connection, Watch Together: everything D675 §1
  counts) to the shell's small interface. That is D308's trade for the web client, and D308's
  interface has reached minor 8, and drew a black page on production once, since 2026-10-17. The
  receiver's
  interface would be smaller than the loader's (no session, no sign-in, no households), so it would
  change less often. D675's range remains needed for every other client of another release (the
  loader's own calls, the discovery's client, the Mac app) and for the older cores above.

## 8. Verdict

**Workable, with conditions; not worth doing now.**

The pieces exist: the core already serves and signs its receiver, the signature check runs on
Chromium 90, and the reach the shell needs is today's `reach.ts`. CAF does not prevent late code,
since our receiver uses so little of it. But the simple shape, A, runs a core's code at the loader's
origin on devices shared between households, which D467 §1 and D308 §3 rule out, and its WebRTC
case needs `blob:` scripts refetched at every cast. The shape that keeps the separation, B, rests on
a frame on a Chromecast, which Google documents nowhere and only a test harness uses. And every
shape keeps today's receiver for older cores and adds a versioned shell interface.

Against D675's rule: D675 already needs the version range for other clients, and its pin rule
(the discovery's receiver is never the older) costs one ordering step per release. The shell would
remove the receiver from that range only after the last pre-shell core is gone, and would add an
interface, a frame protocol and a launch format to keep. The recommendation is to build D675 as
decided and revisit the shell if the receiver's refusals in the field, which D675 §10 logs with the
client's name and release, show the pin rule failing.

If the owner wants it, a spike on the test Chromecast (third generation, Chromium 90) has to show,
in this order, before any design:

1. CAF started in the top document, with our receiver in a cross-origin `<iframe>` at a core's
   name: playback with sound and no press, full screen, hls.js through MSE, subtitles drawn, for a
   whole film, with the memory the receiver's log notes each minute compared with today's.
2. That a namespace listener added after `start` hears later messages, and a `postMessage` bridge
   carries the receiver's messages, volume and `stop` without a visible delay.
3. Whether the Chromecast's HTTP cache keeps a core's hashed assets from one cast to the next, and
   the start time added, cached and uncached, over a core's name and over WebRTC.
4. Whether `navigator.serviceWorker.register` works on current Chromecast firmware (it decides how
   much harm shape A could do, and whether WebRTC code can be kept).
5. For shape C only: whether a sender's session survives the receiver navigating after `start`.

## Not tried

- No code ran on a Chromecast, or any Cast device; every device behaviour above is from the code,
  Google's pages or third parties.
- Google TV and Android TV Cast receivers, and Cast-enabled televisions, whose engines differ.
- Whether Google's publishing review has rules beyond the registration page, and whether a published
  receiver's address can redirect.
- How a sender could hand the receiver its core at launch (launch credentials) instead of in the
  first message, which would let a shell navigate before `start` as Shaka's does.
- The WebRTC transport's compression, and the receiver bundle's parse time on the device.
- Whether a smaller receiver bundle (the wasm files, code shared with the web app) changes the cost.
