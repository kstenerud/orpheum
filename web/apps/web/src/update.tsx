// SPDX-License-Identifier: MPL-2.0

import { createContext, use, useMemo, type JSX, type ReactNode } from "react";

import type { StringStorage } from "./browser-storage.ts";
import { useKeptUpdateRead, useOwnUpdateRead, type UpdateRead } from "./update-read.ts";
import type { Resource } from "./use-resource.ts";
import type { Update } from "./update-read.ts";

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
export const withdrawnSnoozedKey = "orpheum.withdrawnRelease.snoozed";

/** How long a snooze hides a banner: a day (security-updates.md Part B, D852 §2). */
export const snoozeLastsMs: number = 24 * 60 * 60 * 1000;

/** A banner that can be snoozed: the storage key it is kept at, and what it names, a fix or a version. */
export interface SnoozedBanner {
  readonly key: string;
  readonly what: string;
}

/**
 * Whether this browser's admin snoozed banner for what it names, and the day has not passed at
 * nowMs. A snooze of another hides nothing: a new one is shown at once.
 */
export function isSnoozed(storage: StringStorage, banner: SnoozedBanner, nowMs: number): boolean {
  const [until = "", snoozedWhat] = (storage.getItem(banner.key) ?? "").split(" ");
  return snoozedWhat === banner.what && nowMs < Number(until);
}

/** Snoozes banner for what it names, in this browser, for a day from nowMs. */
export function snooze(storage: StringStorage, banner: SnoozedBanner, nowMs: number): void {
  storage.setItem(banner.key, `${String(nowMs + snoozeLastsMs)} ${banner.what}`);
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

/** Whether update says a newer release is out, which Manage's list marks with its "Update" pill (D462 §8, D722 §9). */
export function isUpdateKnown(update: Update | undefined): boolean {
  return update?.latest !== undefined || update?.security !== undefined;
}
