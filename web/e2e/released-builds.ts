// SPDX-License-Identifier: MPL-2.0

/**
 * Released tags' web clients for the cross-release browser test (D586 §2): each built once, from its
 * tag's own checkout, into a cache outside the repository, and kept there by tag, so a run after the
 * first builds nothing. A tag's web builds in about five seconds (the owner, 2026-11-29): a detached
 * worktree of it, `npm ci` from the packages already on this machine, never the network, and its
 * build. The browser tier's setup (server.ts) builds every tag the run names before any test starts.
 */

import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** The environment variable naming the released tags the run tests against, space-separated. */
export const releasesVariable = "ORPHEUM_CROSS_RELEASES";

/** The environment variable naming the folder the built tags are kept in. */
export const cacheVariable = "ORPHEUM_CROSS_RELEASE_CACHE";

/** A released tag's name, as the project tags a release. */
const tagPattern = /^v\d+\.\d+\.\d+$/u;

/** The checkout the tags are of: this file's, two folders up. */
const checkoutRoot = fileURLToPath(new URL("../..", import.meta.url));

/** Whether this run is the cross-release test's: ORPHEUM_CROSS_RELEASES is set. */
export function isCrossReleaseRun(): boolean {
  return process.env[releasesVariable] !== undefined;
}

/** The released tags ORPHEUM_CROSS_RELEASES names; a run naming none, or a name not a tag's, fails. */
export function releasedTags(): readonly string[] {
  const tags = (process.env[releasesVariable] ?? "").split(/\s+/u).filter((tag) => tag !== "");
  if (tags.length === 0) {
    throw new Error(
      `${releasesVariable} names no release: give the tags still supported, "v0.8.17 v0.8.18"`,
    );
  }
  const unnamed = tags.filter((tag) => !tagPattern.test(tag));
  if (unnamed.length > 0) {
    throw new Error(`${releasesVariable} names what is not a release's tag: ${unnamed.join(", ")}`);
  }
  return tags;
}

/** The folder the built tags are kept in: ORPHEUM_CROSS_RELEASE_CACHE, or under the user's cache. */
function cacheFolder(): string {
  const named = process.env[cacheVariable];
  if (named !== undefined && named !== "") {
    return named;
  }
  const userCache = process.env["XDG_CACHE_HOME"] ?? path.join(homedir(), ".cache");
  return path.join(userCache, "orpheum", "released-web");
}

/** Where tag's built web client is kept: the folder a binary serves it from. */
export function releasedClient(tag: string): string {
  return path.join(cacheFolder(), tag, "dist");
}

/** Whether tag's client is built and kept. */
function isKept(tag: string): boolean {
  return existsSync(path.join(releasedClient(tag), "index.html"));
}

/**
 * Builds tag's web client into the cache, unless it is kept there already: in a detached worktree of
 * the tag, beside the cache, removed after however the build ends; its dist copied in under another
 * name and renamed into place, so a stopped build leaves nothing that is taken for a client.
 */
export function buildReleasedClient(tag: string): void {
  if (isKept(tag)) {
    return;
  }
  const kept = path.join(cacheFolder(), tag);
  const checkout = path.join(cacheFolder(), `${tag}.checkout-${String(process.pid)}`);
  mkdirSync(cacheFolder(), { recursive: true });
  rmSync(checkout, { recursive: true, force: true });
  const git = (...gitArguments: string[]): void => {
    execFileSync("git", ["-C", checkoutRoot, ...gitArguments], { stdio: "pipe" });
  };
  git("worktree", "add", "--detach", checkout, `${tag}^{commit}`);
  try {
    const web = path.join(checkout, "web");
    // Offline: a tag whose packages this machine lacks fails here, never reaches the network.
    execFileSync("npm", ["ci", "--offline", "--no-audit", "--no-fund"], {
      cwd: web,
      stdio: "pipe",
    });
    execFileSync("npm", ["run", "--silent", "build"], { cwd: web, stdio: "pipe" });
    const arriving = path.join(cacheFolder(), `${tag}.arriving-${String(process.pid)}`);
    rmSync(arriving, { recursive: true, force: true });
    cpSync(path.join(web, "apps", "web", "dist"), path.join(arriving, "dist"), { recursive: true });
    rmSync(kept, { recursive: true, force: true });
    renameSync(arriving, kept);
  } finally {
    git("worktree", "remove", "--force", checkout);
  }
}

/** Every tag the cross-release run names built, or found kept, each saying which. */
export function buildReleasedClients(): void {
  for (const tag of releasedTags()) {
    const started = Date.now();
    const wasKept = isKept(tag);
    buildReleasedClient(tag);
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    process.stdout.write(`${tag}'s web client: ${wasKept ? "kept" : `built in ${seconds} s`}\n`);
  }
}
