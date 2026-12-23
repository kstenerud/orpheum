// SPDX-License-Identifier: MPL-2.0

// The address the build gives JASSUB's bundled worker: Vite's `?worker&url` import, whose types
// (vite/client) the player does not take in whole. A default export, as Vite gives it.
declare module "jassub/dist/worker/worker.js?worker&url" {
  const address: string;
  export { address as default };
}
