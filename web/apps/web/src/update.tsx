// SPDX-License-Identifier: MPL-2.0

import type { components } from "@orpheum/sdk";
import { createContext, use, useMemo, type JSX, type ReactNode } from "react";

import type { StringStorage } from "./browser-storage.ts";
import { useKeptUpdateRead, useOwnUpdateRead, type UpdateRead } from "./update-read.ts";
import type { Resource } from "./use-resource.ts";

/** What the server knows of an update, for its admins (GET /system/update; security-updates.md). */
export type Update = components["schemas"]["UpdateBody"];

/**
 * The storage key holding until when, and for which fix, this browser's admin snoozed the security
 * banner (client-keys.ts): "<until, Unix ms> <fixedIn>".
 */
/** The command that pulls the release a compose-file server follows and starts it (D450 §2). */
export const composeUpdateCommand = "docker compose pull && docker compose up -d";

/**
 * The same, as Windows's Terminal takes it: Windows PowerShell 5.1, the one Windows ships, does not
 * read &&, so the two commands are two lines, run one after the other (D594).
 */
export const composeUpdateCommandWindows = "docker compose pull\ndocker compose up -d";

export const securityUpdateSnoozeKey = "orpheum.securityUpdate.snoozed";

/** How long a snooze hides the banner: a day (security-updates.md Part B). */
export const snoozeLastsMs: number = 24 * 60 * 60 * 1000;

/**
 * Whether this browser's admin snoozed the banner of the fix in fixedIn, and the day has not passed
 * at nowMs. A snooze of another fix hides nothing: a new fix is shown at once.
 */
export function isSnoozed(storage: StringStorage, fixedIn: string, nowMs: number): boolean {
  const [until = "", snoozedFix] = (storage.getItem(securityUpdateSnoozeKey) ?? "").split(" ");
  return snoozedFix === fixedIn && nowMs < Number(until);
}

/** Snoozes the banner of the fix in fixedIn, in this browser, for a day from nowMs. */
export function snooze(storage: StringStorage, fixedIn: string, nowMs: number): void {
  storage.setItem(securityUpdateSnoozeKey, `${String(nowMs + snoozeLastsMs)} ${fixedIn}`);
}

/** The update state the shell reads for an admin and keeps current, and how to read it again now. */
const SharedUpdateContext = createContext<UpdateRead | undefined>(undefined);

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

/**
 * What the server knows of an update, for an admin: the shell's (UpdateProvider) within it, else
 * read once; nothing is asked for anyone else, whom the server would refuse.
 */
export function useUpdate(isAdmin: boolean): Resource<Update | undefined> {
  const shared = use(SharedUpdateContext);
  const update = useOwnUpdateRead(isAdmin && shared === undefined);
  if (!isAdmin) {
    return update;
  }
  return shared?.update ?? update;
}

/** Has the shell read the update state again now, as after Check now; nothing outside a shell. */
export function useReadUpdateAgain(): () => void {
  return use(SharedUpdateContext)?.readAgain ?? noReadAgain;
}

const noReadAgain = (): void => undefined;

/** Whether update says a newer release is out, which the menu marks "! Update" (D462 §8). */
export function isUpdateKnown(update: Update | undefined): boolean {
  return update?.latest !== undefined || update?.security !== undefined;
}
