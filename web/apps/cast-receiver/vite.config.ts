// SPDX-License-Identifier: MPL-2.0

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { recordChunkModules } from "@orpheum/sdk-web/chunk-record";
import { buildMetaName, buildOf, describedCheckout } from "@orpheum/sdk-web/page-build";
import { defineConfig, loadEnv, type Plugin, type UserConfig } from "vite";

/** The chunk record's writer (@orpheum/sdk-web/chunk-record): node's fs. */
const fsWriter = {
  makeDirectory: (directory: string) => mkdirSync(directory, { recursive: true }),
  writeFileSync,
};

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));

/**
 * Names the build the receiver is from in its page, as the web client's page does (agentHelp in
 * web/apps/web/vite.config.ts): the receiver says it as its release in each hello (D675 §6).
 */
function buildMeta(build: string | undefined): Plugin {
  return {
    name: "orpheum-build-meta",
    apply: "build",
    transformIndexHtml() {
      return build === undefined
        ? []
        : [{ tag: "meta", attrs: { name: buildMetaName, content: build }, injectTo: "head" }];
    },
  };
}

// The build is named as the web client's is: ORPHEUM_BUILD, from the environment alone, else the checkout.
const env = loadEnv("production", false, "ORPHEUM_");

const config: UserConfig = defineConfig({
  plugins: [
    buildMeta(buildOf(env["ORPHEUM_BUILD"], () => describedCheckout(repoRoot, execFileSync))),
    // The browser map's record of the receiver's chunks, by the path under /cast/ a test loaded them at.
    recordChunkModules(
      { directory: env["ORPHEUM_BROWSER_MAP_DIR"], build: "cast", repoRoot, served: "cast/" },
      fsWriter,
    ),
  ],
  // Served from https://media.<domain>/cast/ (plans/cut-a.md §2).
  base: "/cast/",
  build: {
    // The 3rd-generation Chromecast's Cast firmware runs Chromium 90 (browser-support-2026-10-09.md),
    // the oldest engine a receiver meets: its syntax is lowered to it, and src/old-engine.ts fills
    // the few methods it lacks that the bundle calls.
    target: "chrome90",
    // Built inside the web client's dist, which the binary embeds and serves (make build copies
    // web/apps/web/dist), so the core serves the receiver under /cast/ (internal/core/webclient).
    // The web client builds first (web/package.json's build), so its emptying leaves this be.
    outDir: "../web/dist/cast",
    emptyOutDir: true,
  },
});

export default config;
