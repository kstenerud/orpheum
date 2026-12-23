# @orpheum/sdk-web

The browser's adapters for [`@orpheum/sdk`](../sdk/README.md): the code that needs a DOM, WebRTC's
browser objects, a service worker, `crypto.subtle` or the page's storage. The web client, the cast
receiver and the player import it; a React Native client does not, and brings its own adapters for
the same ports (docs/contributors/design/research/audit-shared-clients-2026-12-08.md §3).

## Invariants

- It imports `@orpheum/sdk` and nothing else of ours; `@orpheum/sdk` never imports it
  (`sdk-not-to-sdk-web`, `.dependency-cruiser.cjs`).
- It is free of React, as the SDK is (`sdk-not-to-react-or-player`).
- It implements the SDK's ports for a browser and holds what only a browser does: the WebRTC peer
  connection (`newBrowserPeer`) and the page (`browserPage`, `src/browser-peer.ts`), Web Audio's
  levelling and meter of a microphone (`src/voice-web-audio.ts`), a voice call's browser side
  (`src/together-voice-browser.ts`), where another's voice plays (`src/voice-played.ts`) and its sender's priority and bitrate (`src/voice-sender.ts`),
  the device report and loopback, the service worker's control, the page's freezes, and a
  script's address through a Trusted Types policy that gives it alone (`trustedScriptAddress`,
  `src/trusted-script-address.ts`; the Cast sender's script and JASSUB's worker). Each name has one home: it re-exports nothing of the SDK's.
