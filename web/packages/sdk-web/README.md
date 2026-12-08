# @orpheum/sdk-web

The browser's adapters for [`@orpheum/sdk`](../sdk/README.md): the code that needs a DOM, WebRTC's
browser objects, a service worker, `crypto.subtle` or the page's storage. The web client, the cast
receiver and the player import it; a React Native client does not, and brings its own adapters for
the same ports (docs/contributors/design/research/audit-shared-clients-2026-12-08.md §3).

## Invariants

- It imports `@orpheum/sdk` and nothing else of ours; `@orpheum/sdk` never imports it
  (`sdk-not-to-sdk-web`, `.dependency-cruiser.cjs`).
- It is free of React, as the SDK is (`sdk-not-to-react-or-player`).
