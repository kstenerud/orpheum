// SPDX-License-Identifier: MPL-2.0

import { useMemo, type JSX, type ReactNode } from "react";

import { useKeptUpdateRead } from "./update-read.ts";
import type { Update } from "./update-read.ts";
import { SharedUpdateContext } from "./update-hooks.ts";

/** The command that pulls the release a compose-file server follows and starts it (D450 §2). */
export const composeUpdateCommand = "docker compose pull && docker compose up -d";

/**
 * The same, as Windows's Terminal takes it: Windows PowerShell 5.1, the one Windows ships, does not
 * read &&, so the two commands are two lines, run one after the other (D594).
 */
export const composeUpdateCommandWindows = "docker compose pull\ndocker compose up -d";

/**
 * The folder the script's step names to show `--dir` written out, for a server that does not know its
 * own: one whose deployment was written before the core was told it.
 */
export const exampleFolder = "/srv/orpheum";

/**
 * The storage key holding until when, and for which fix, this browser's admin snoozed the security
 * banner (client-keys.ts): "<until, Unix ms> <fixedIn>".
 */
export const snoozedKey = "orpheum.securityUpdate.snoozed";

/**
 * The same for the banner of a withdrawn release (D852 §2): "<until, Unix ms> <the version withdrawn>".
 */
export const withdrawnSnoozedKey = "orpheum.update.withdrawnSnoozed";

/**
 * Reads the update state once for everything within, for an admin: again each time the page is
 * shown and every ten minutes, so the menu's mark comes without a page change (D462 §10.9). A read
 * that fails keeps what was read before, so a moment offline takes no mark away; the page's Check
 * now says a failure itself. Nothing is asked for anyone else, whom the server would refuse. The
 * shell's read says it first (D476).
 */
export function UpdateProvider(props: {
  readonly isAdmin: boolean;
  readonly children: ReactNode;
}): JSX.Element {
  const { update, readAgain } = useKeptUpdateRead(props.isAdmin);
  const shared = useMemo(() => ({ update, readAgain }), [update, readAgain]);
  return <SharedUpdateContext value={shared}>{props.children}</SharedUpdateContext>;
}

/** Whether update says a newer release is out, which Manage's list marks with its "Update" pill (D462 §8, D722 §9). */
export function isUpdateKnown(update: Update | undefined): boolean {
  return update?.latest !== undefined || update?.security !== undefined;
}
