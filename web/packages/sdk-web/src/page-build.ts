// SPDX-License-Identifier: MPL-2.0

/**
 * The meta element naming the build the page is from, and /llms.txt's last line naming it too: an
 * agent whose fetch tool handed it a copy older than the site's can tell, and a check after a deploy
 * can see the new build is served (an agent's install, 2026-11-20). The page reads it back to name
 * its build in its service worker's address (serviceWorkerUrlOf), and says it as its release in each
 * hello (D675 §6). The web client and the cast receiver both name theirs so, which is why it is here.
 */
export const buildMetaName = "orpheum-build";

/** The build the page is from, as its meta element names it; undefined where none does (the dev loop). */
export function buildOfPage(page: Document): string | undefined {
  const content = page.querySelector(`meta[name="${buildMetaName}"]`)?.getAttribute("content");
  return content === null || content === undefined || content === "" ? undefined : content;
}

/** A build's name as the marker takes it: a version, a commit or both, never markup. */
const buildName = /^[\w.+-]+$/u;

/**
 * The build the client is built as: ORPHEUM_BUILD where the build is given it (orpheum-connect's
 * package, built from a copy without git's history), else what describe names, the version tag
 * and any commits after it; undefined when neither names one.
 */
export function buildOf(
  given: string | undefined,
  describe: () => string | undefined,
): string | undefined {
  const build = given === undefined || given === "" ? describe()?.trim() : given;
  if (build === undefined || build === "") {
    return undefined;
  }
  if (!buildName.test(build)) {
    throw new Error(`the build's name ${JSON.stringify(build)} is not a version or a commit`);
  }
  return build;
}

/** How a build runs a program and takes its output: node's execFileSync, which a page has not. */
export type RunProgram = (
  file: string,
  arguments_: readonly string[],
  options: { readonly encoding: "utf8"; readonly stdio: ["ignore", "pipe", "ignore"] },
) => string;

/** What git names the checkout at repoRoot, or undefined where there is no git: buildOf's describe. */
export function describedCheckout(repoRoot: string, run: RunProgram): string | undefined {
  try {
    return run("git", ["-C", repoRoot, "describe", "--tags", "--always"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return undefined;
  }
}
