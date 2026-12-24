// SPDX-License-Identifier: MPL-2.0

import { realpathSync } from "node:fs";
import { dirname, join } from "node:path";

import { searchForWorkspaceRoot } from "vite";

/**
 * The folders Vite may serve a test from, both test configs' `server.fs.allow`: the workspace, as
 * Vite's own default, and the folder the web's packages really lie in. A revert-red worktree's
 * `node_modules` is a folder of links into another checkout's (revert_red_trees.py), outside the
 * worktree's root; Vite checks the root for a `?url`, `?raw` or `?worker&url` import alone, so
 * JASSUB's worker (subtitles.ts) was refused there ("Denied ID"), the player never loaded and every
 * test waiting on it timed out (check-pr, 2026-12-23). In a checkout of its own the folder is inside
 * the workspace, and nothing changes.
 */
export function servedFolders(webDirectory: string): string[] {
  return [searchForWorkspaceRoot(webDirectory), packagesFolder(webDirectory)];
}

/** Where the web's packages really lie: the folder holding `node_modules/vite`, followed through its link. */
export function packagesFolder(webDirectory: string): string {
  return dirname(realpathSync(join(webDirectory, "node_modules", "vite")));
}
