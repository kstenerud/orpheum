// SPDX-License-Identifier: MPL-2.0

import type { JSX } from "react";

import { Banners } from "./banner.tsx";
import { useLinkCapNotice } from "./link-debug-tools-hooks.ts";
import { useLocalNetworkNotice } from "./local-network-note.tsx";
import { usePlainHttpNotice } from "./plain-http-note.tsx";
import { useSecurityUpdateNotice } from "./security-update-note.tsx";
import { useWithdrawnNotice } from "./withdrawn-note.tsx";
import { useWorkerBypassedNotice } from "./worker-bypassed-note.ts";
import type { BannerNotice } from "./banner-notice.ts";

/**
 * The shell's banners, at the top of its main area under the top bar (D538 §1): every notice the
 * page has about the server or the browser, in the player spec's order (the server's version
 * withdrawn, D852 §2, and a security update pending; then for testers, the worker bypassed and the
 * tab's rate capped; then the page over plain http, and the browser asking for the local network),
 * at most two at once (Banners). While a film fills the window they wait until it leaves it, hidden
 * with the page beneath the film (player-overlay.css); the loader's Lost the connection is the one
 * that shows over a film (loader-path-refused.css).
 */
export function ShellBanners(props: { readonly isAdmin: boolean }): JSX.Element | null {
  return bannersOf([
    useWithdrawnNotice(props.isAdmin),
    useSecurityUpdateNotice(props.isAdmin),
    useWorkerBypassedNotice(),
    useLinkCapNotice(),
    usePlainHttpNotice(),
    useLocalNetworkNotice(),
  ]);
}

/**
 * A guest by link's banners, in the same place in the same shell (D816): only the browser asking
 * for the local network, which a guest can answer; the server's security update, the testers' and
 * the plain http notice are for those who run it or sign in to it (the owner, 2026-12-24).
 */
export function LinkGuestsBanners(): JSX.Element | null {
  return bannersOf([useLocalNetworkNotice()]);
}

/** The notices the page has, the absent dropped, drawn as the shell's banners. */
function bannersOf(notices: readonly (BannerNotice | undefined)[]): JSX.Element {
  return (
    <Banners notices={notices.filter((notice): notice is BannerNotice => notice !== undefined)} />
  );
}
