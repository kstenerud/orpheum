// SPDX-License-Identifier: MPL-2.0

import type { Dispatch, JSX, RefObject, SetStateAction } from "react";
import { useTranslation } from "react-i18next";

import { useAccountRowsDrawn, type AccountActions, type AccountRowDrawn } from "./account-menu.tsx";
import { ButtonByRole } from "./button-by-role.tsx";
import { MenuIcon } from "./icons.tsx";
import { sortedLibraries, useLibrariesReached, type LibraryBody } from "./libraries-reached.ts";
import { useLibraryOrderMoving, type LibraryOrderMoving } from "./library-order-moving.ts";
import type { NavigationPartOpen } from "./navigation-behaviour.ts";
import {
  accountRows,
  currentPlace,
  navigationPlaces,
  type LibraryOrder,
  type NavigationForm,
  type NavigationPlace,
} from "./navigation-places.ts";
import { useRoute } from "./services.ts";
import { StatusTray } from "./status-tray.tsx";
import { useTrayDialog } from "./tray-dialog.ts";

/*
 * What the navigation's rail (navigation-rail.tsx), a phone's tabs (navigation-tabs.tsx) and the
 * open panel (navigation-panel.tsx) share: what each is drawn for, the one answer they draw
 * (navigation-places.ts's for their form, over the person's order as it is drawn now), and the Menu
 * button each has.
 */

/** What the rail and its panel both draw: the places, where the person is, and the libraries by id. */
export interface NavigationDrawn {
  readonly places: readonly NavigationPlace[];
  readonly current: NavigationPlace | undefined;
  /** The libraries the person reaches, by name; none until they are read. */
  readonly libraries: readonly LibraryBody[];
  readonly accountRows: readonly AccountRowDrawn[];
}

/**
 * The Menu button, the rail's, the open panel's and a phone's first tab: it says which it does,
 * opening or closing, and whether the panel is open (the handoff's rail). It is a rail's item
 * unless told its classes.
 */
export function MenuButton({
  ref,
  isOpen,
  onPress,
  className = "navigation__item navigation__menu-button",
}: {
  readonly ref?: RefObject<HTMLDivElement | null>;
  readonly isOpen: boolean;
  readonly onPress: () => void;
  readonly className?: string;
}): JSX.Element {
  const { t } = useTranslation();
  const does = isOpen ? t("nav.closeMenu") : t("nav.openMenu");
  return (
    <ButtonByRole
      ref={ref}
      className={className}
      aria-label={does}
      title={does}
      aria-expanded={isOpen}
      onClick={onPress}
    >
      <MenuIcon />
      <span className="navigation__name">{t("nav.menu")}</span>
    </ButtonByRole>
  );
}

/**
 * The Cast and Watch Together signs, and an admin's warning, at the head of a panel that opens over
 * the content with no rail's foot to keep them, a phone's drawer and a television's panel, until
 * the bar for what plays elsewhere takes them (D722 §7). They stand over the panel, not in it: a
 * sign's dialog is drawn beside the sign, and a press in the panel closes it, which would take the
 * dialog with it. Hidden with the panel, but for a dialog of theirs open then
 * (old-address-leaving.ts opens Watch Together's from a page). className is where the form's
 * stylesheet stands them.
 */
export function PanelSigns(props: {
  readonly className: string;
  readonly isPanelOpen: boolean;
  readonly isAdmin: boolean;
  readonly canHostWatchTogether: boolean;
}): JSX.Element {
  const hasDialogOpen = useTrayDialog() !== undefined;
  return (
    <div className={props.className} hidden={!props.isPanelOpen && !hasDialogOpen}>
      <StatusTray isAdmin={props.isAdmin} canHostWatchTogether={props.canHostWatchTogether} />
    </div>
  );
}

/** The libraries among places, each with what the libraries read says of it. */
export function librariesShown(drawn: NavigationDrawn): readonly LibraryBody[] {
  return drawn.places.flatMap((place) => {
    const library =
      place.kind === "library"
        ? drawn.libraries.find((reached) => reached.id === place.libraryId)
        : undefined;
    return library === undefined ? [] : [library];
  });
}

/** Whether the person is at library's own place. */
export function isAtLibrary(drawn: NavigationDrawn, library: LibraryBody): boolean {
  return drawn.current?.kind === "library" && drawn.current.libraryId === library.id;
}

/** What the navigation is drawn for, whatever its form. */
export interface NavigationProps extends AccountActions {
  readonly isAdmin: boolean;
  readonly canHostWatchTogether: boolean;
  /** The person's order of their libraries, once their own answer has it (D722 §4). */
  readonly libraryOrder: LibraryOrder | undefined;
  /** The person signed in, once known. */
  readonly signedInAs: string | undefined;
  /** The household signed in to, which is the realm (D722 §10). */
  readonly realm: string | undefined;
  readonly showsDeveloperPages: boolean;
  /**
   * Manage's places as a list's entries, the pages for development after them: none for someone
   * with no Manage. They stand under Manage until its page takes them (D722 §9).
   */
  readonly managePlaces: readonly JSX.Element[];
  /** Writes the person's order as they changed it; a navigation given none keeps no change. */
  readonly onLibraryOrderChange: ((order: LibraryOrder) => Promise<void>) | undefined;
  readonly partOpen: NavigationPartOpen;
  /** Says which part is open now: a part, or what follows from the one open as it is heard. */
  readonly onPartOpenChange: Dispatch<SetStateAction<NavigationPartOpen>>;
}

/** The libraries the person reaches, in the order the server names them; none until they are read. */
function useLibraries(): readonly LibraryBody[] {
  const libraries = useLibrariesReached();
  return libraries.state === "loaded" ? sortedLibraries(libraries.value) : [];
}

/** A shell given no way to write the order keeps no change: the row goes back, and says so. */
function keepNoChange(): Promise<void> {
  return Promise.reject(new Error("this shell was given no way to write the order"));
}

/**
 * What a form's bar, the panel and the list of libraries draw: the places of the person's order as
 * it is drawn now (library-order-moving.ts), so a favorite follows a move at once. A person whose
 * answer carries no order yet has no favorites: on a rail their libraries are then reached through
 * Libraries alone. roomForFavorites is a rail's, measured; tabs take no heed of it.
 */
export function useNavigationDrawn(
  form: NavigationForm,
  props: NavigationProps,
  roomForFavorites: number,
): { readonly drawn: NavigationDrawn; readonly moving: LibraryOrderMoving } {
  const route = useRoute();
  const libraries = useLibraries();
  const hasManage = props.managePlaces.length > 0;
  const moving = useLibraryOrderMoving(
    props.libraryOrder,
    libraries.map((library) => library.id),
    props.onLibraryOrderChange ?? keepNoChange,
  );
  const places = navigationPlaces(
    form,
    { isAdmin: hasManage, needsAttention: false },
    { order: moving.order, roomForFavorites },
  );
  const rows = accountRows(form, {
    isAdmin: hasManage,
    showsDeveloperPages: props.showsDeveloperPages,
    canSwitchHousehold: props.onSwitchHousehold !== undefined,
    isSignedIn: props.signedInAs !== undefined,
  });
  const drawn = {
    places,
    current: currentPlace(places, route),
    libraries,
    accountRows: useAccountRowsDrawn(rows, props),
  };
  return { drawn, moving };
}
