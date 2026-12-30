// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of app-shell.tsx, kept apart from its view so that another view layer can take them (D895). */

import type { ReactNode } from "react";
import { firstPageOf, useOpensFirstPage } from "./listed-pages-start.ts";
import {
  isAdminScreen,
  isOwnScreen,
  type LibraryOrder,
  type NavigationForm,
} from "./navigation-places.ts";
import type { Route } from "./router.ts";
import { useShellPart } from "./shell-read.ts";

/** What the shell is drawn for. */
export interface AppShellProps {
  readonly isAdmin: boolean;
  readonly currentScreen: Route["screen"];
  /**
   * Whether the screen stands alone, with no navigation and no bar of what plays: a guest's page
   * while it asks them to answer their link (useIsTheJoinAsked).
   */
  readonly isAlone?: boolean | undefined;
  /**
   * Whether the device's rights lack browsing (rights.ts, D871 §12): a guest's in a Watch Together
   * session. Its navigation then leads to no library, and it reads none.
   */
  readonly isBrowsingMasked?: boolean | undefined;
  readonly onSignOut: () => void;
  /** Who is signed in, and on which device, once known: said in the navigation. */
  readonly signedInAs:
    { readonly name: string; readonly deviceName: string | undefined } | undefined;
  /** The realm the person signed in to the server by, when they did: shown in the navigation (D297 §5). */
  readonly realm?: string | undefined;
  /**
   * Whether the menu offers the pages for development, such as the UI gallery: a server setting the
   * admin turns on (the owner, 2026-10-17: "development items behind a setting").
   */
  readonly isShowingDeveloperPages?: boolean;
  /**
   * For an admin who does not administer here, away from home (D297 §6): the server's home address,
   * where they do, or "" when it has none ready; undefined for anyone else. Under Admin the menu
   * then says so, in place of places it cannot offer.
   */
  readonly administersFromHomeAt?: string | undefined;
  /** The person's order of their libraries and their favorites among them (D722 §4), once known. */
  readonly libraryOrder?: LibraryOrder | undefined;
  /** Writes the person's order as they changed it; a shell given none keeps no change. */
  readonly onLibraryOrderChange?: ((order: LibraryOrder) => Promise<void>) | undefined;
  readonly children: ReactNode;
}

/**
 * Whether the screen stands in Admin's frame, and opens the page a frame's own address stands for
 * by the one rule of both frames (listed-pages-start.ts's firstPageOf): Admin's list is drawn only
 * where its frame is, and is a note for an admin away from home; Manage's frame is always drawn.
 */
export function useAdminFramed(
  props: AppShellProps & { readonly form: NavigationForm; readonly hasAdmin: boolean },
  isListAlone: boolean,
): boolean {
  const isFramed = props.hasAdmin && isAdminScreen(props.currentScreen, props.hasAdmin);
  const isFrameDrawn = isFramed || isOwnScreen(props.currentScreen, props.hasAdmin);
  useOpensFirstPage(
    firstPageOf(props.currentScreen, {
      isListDrawnAlone: isFrameDrawn && isListAlone,
      isListANote: isFramed && !props.isAdmin,
    }),
  );
  return isFramed;
}

/**
 * The household said beside who is signed in: the realm the person signed in by, else the one the
 * server says it is found by in the shell's first read, so a page reached by a link or a kept
 * session says it too (the owner, 2026-12-16).
 */
export function useHousehold(signedInBy: string | undefined): string | undefined {
  const fromShell = useShellPart((shell) => shell.household);
  if (signedInBy !== undefined) {
    return signedInBy;
  }
  return fromShell === undefined || fromShell === "waiting" ? undefined : fromShell.value;
}
