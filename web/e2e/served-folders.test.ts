// SPDX-License-Identifier: MPL-2.0

import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { packagesFolder, servedFolders } from "./served-folders.ts";

let made: string | undefined;

afterEach(() => {
  if (made !== undefined) {
    rmSync(made, { recursive: true, force: true });
  }
  made = undefined;
});

/** A checkout's web/ with its packages, and a worktree's web/ whose node_modules links into it. */
function checkoutAndWorktree(): { checkout: string; worktree: string } {
  made = realpathSync(mkdtempSync(join(tmpdir(), "served-folders-")));
  const checkout = join(made, "checkout", "web");
  mkdirSync(join(checkout, "node_modules", "vite"), { recursive: true });
  const worktree = join(made, "worktree", "web");
  mkdirSync(join(worktree, "node_modules"), { recursive: true });
  symlinkSync(join(checkout, "node_modules", "vite"), join(worktree, "node_modules", "vite"));
  return { checkout, worktree };
}

describe("servedFolders", () => {
  it("lets a worktree's tests be served the packages its node_modules links to", () => {
    const { checkout, worktree } = checkoutAndWorktree();
    expect(servedFolders(worktree)).toContain(join(checkout, "node_modules"));
  });

  it("in a checkout of its own, names its own node_modules", () => {
    const { checkout } = checkoutAndWorktree();
    expect(packagesFolder(checkout)).toBe(join(checkout, "node_modules"));
  });
});
