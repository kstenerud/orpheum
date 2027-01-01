// SPDX-License-Identifier: MPL-2.0

/**
 * The browser's local-network permission (webrtc-transport.md W2c item 1): whether a page on a public
 * origin may reach the core's LAN name. Firefox's Local Network Access and Chrome's ask the person
 * first; while the prompt waits Firefox holds the request that raised it, and fails it once the
 * prompt goes unanswered; a private window asks again each time (the owner's Firefox on staging,
 * 2026-10-20). A browser that has no such permission says "unknown", and the page tries the LAN name
 * as it always did.
 */

import { useEffect, useState } from "react";
import { isFireTv } from "./device-description.ts";

/** Where the permission stands. */
export type LocalNetworkState = "granted" | "denied" | "prompt" | "unknown";

/** The permission as the page reads it, and is told when it is granted. */
export interface LocalNetwork {
  readonly state: () => Promise<LocalNetworkState>;
  /** Tells listener each time the permission becomes granted; returns its removal. */
  readonly onGranted: (listener: () => void) => () => void;
  /**
   * Tells listener whether the browser is still to ask the person, once it is known and on each
   * change after; returns its removal. A browser with no such permission never asks.
   */
  readonly onAsking: (listener: (isAsking: boolean) => void) => () => void;
}

/**
 * The permission's names, newest first: "local-network" by the current draft, and
 * "local-network-access", which Chrome 142 to 144 named it and later browsers keep as an alias
 * (MDN's Local network access, 2026-10).
 */
const permissionNames = ["local-network", "local-network-access"];

/**
 * The part of the Permissions API the page reads, by any name: the browser's own types know no
 * local-network permission yet.
 */
export interface PermissionsByName {
  query(descriptor: { readonly name: string }): Promise<PermissionStatus>;
}

/** The browser's Permissions API, or none, as in a test's DOM or a browser without it. */
function browserPermissions(): PermissionsByName | undefined {
  return "permissions" in globalThis.navigator ? globalThis.navigator.permissions : undefined;
}

/**
 * Whether the page uses the core's LAN name in a browser of userAgent: never in Firefox, whose Local
 * Network Access fails the film's chunks a service worker fetches from it even once allowed, so the
 * prompt bought nothing; WebRTC reaches the core directly in the house instead (the owner's choice,
 * 2026-10-20, after three tests on staging and the production NAS). No feature tells it, so the browser is named.
 */
export function usesLanName(userAgent: string): boolean {
  return !/\bFirefox\//u.test(userAgent);
}

/** A permission that stands at state for good, and is never asked by a prompt. */
function standingAt(state: LocalNetworkState): LocalNetwork {
  return {
    state: () => Promise.resolve(state),
    onGranted: () => () => undefined,
    onAsking: (listener) => {
      listener(false);
      return () => undefined;
    },
  };
}

/** The permission as the page never asks for it: refused, and so never asked by a prompt. */
const declined = standingAt("denied");

/**
 * The permission on a Fire TV: none the page can read. Silk answers "prompt" for good, has no prompt
 * to show, and lets the request to the LAN name through all the same (the lead's Fire TV on staging,
 * 2026-12-03). Read as still to ask, the LAN name was left out of every race, and a stick at home
 * played over WebRTC (the owner's Fire TV, production, 2026-12-03).
 */
const neverAsked = standingAt("unknown");

/**
 * The permission as a browser's Permissions API answers it, or "unknown" where it has none; refused
 * where the page does not use the LAN name (usesLanName), so it is never tried and never prompts; and
 * "unknown" on a Fire TV, whose browser's answer says nothing (neverAsked).
 */
export function browserLocalNetwork(
  permissions: PermissionsByName | undefined = browserPermissions(),
  userAgent: string = globalThis.navigator.userAgent,
): LocalNetwork {
  if (!usesLanName(userAgent)) {
    return declined;
  }
  return isFireTv(userAgent) ? neverAsked : permissionOf(permissions);
}

/** The permission as permissions answers it, or "unknown" where there are none or it has none. */
function permissionOf(permissions: PermissionsByName | undefined): LocalNetwork {
  let status: Promise<PermissionStatus | undefined> | undefined;
  const statusOf = (): Promise<PermissionStatus | undefined> => {
    status ??= (async () => {
      for (const name of permissionNames) {
        try {
          // A name the browser does not know is a TypeError: the next is tried.
          return await permissions?.query({ name });
        } catch {
          // Unknown here.
        }
      }
      return undefined;
    })();
    return status;
  };
  /**
   * Tells listener the state once it is known, when shouldTellNow, and on each change after; returns its
   * removal.
   */
  const watch = (
    listener: (state: LocalNetworkState) => void,
    shouldTellNow: boolean,
  ): (() => void) => {
    let isRemoved = false;
    let remove = (): void => {
      isRemoved = true;
    };
    void statusOf().then((held) => {
      if (isRemoved) {
        return;
      }
      if (shouldTellNow) {
        listener(held?.state ?? "unknown");
      }
      if (held === undefined) {
        return;
      }
      const changed = (): void => {
        listener(held.state);
      };
      held.addEventListener("change", changed);
      remove = () => {
        held.removeEventListener("change", changed);
      };
    });
    return () => {
      remove();
    };
  };
  return {
    state: async () => (await statusOf())?.state ?? "unknown",
    onGranted: (listener) =>
      watch((state) => {
        if (state === "granted") {
          listener();
        }
      }, false),
    onAsking: (listener) =>
      watch((state) => {
        listener(state === "prompt");
      }, true),
  };
}

/**
 * Whether the browser is asking the person for the local-network permission now, as onAsking tells
 * it (a page's services' onLocalNetworkAsking); false until told, and always without onAsking.
 */
export function useIsLocalNetworkAsking(
  onAsking: ((listener: (isAsking: boolean) => void) => () => void) | undefined,
): boolean {
  const [isAsking, setIsAsking] = useState(false);
  useEffect(() => onAsking?.(setIsAsking), [onAsking]);
  return isAsking;
}
