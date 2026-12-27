// SPDX-License-Identifier: MPL-2.0

import type { Dispatch, JSX, RefObject, SetStateAction } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import type { AccountActions } from "./account-menu.tsx";
import { useAttentionCount } from "./attention-count.ts";
import { ButtonByRole } from "./button-by-role.tsx";
import { ExpandIcon, ServerIcon } from "./icons.tsx";
import { useLibrariesSorted, type LibraryBody } from "./libraries-reached.ts";
import type { LibraryOrderMoving } from "./library-order-moving.ts";
import type { NavigationPartOpen } from "./navigation-behaviour.ts";
import {
  currentPlace,
  navigationPlaces,
  type LibraryOrder,
  type NavigationForm,
  type NavigationPlace,
} from "./navigation-places.ts";
import { useRoute } from "./services.ts";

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
  /** How many things need the admin's attention; none for anyone else (D722 §8). */
  readonly attentionCount: number;
}

/**
 * A place's icon, with a small exclamation mark at its top right while anything needs the admin
 * (the owner, 2026-12-16): Server's, and a phone's You, whose list holds Server (D755 §1). The mark
 * is for the eye, the link says it in words (attentionNamed).
 */
export function AttentionBadged(props: {
  readonly attentionCount: number;
  readonly children: JSX.Element;
}): JSX.Element {
  return (
    <span className="navigation__badged">
      {props.children}
      {props.attentionCount > 0 ? (
        <span className="navigation__badge" aria-hidden="true">
          !
        </span>
      ) : null}
    </span>
  );
}

/** Server's icon, badged while anything needs the admin. */
export function ServerPlaceIcon(props: { readonly attentionCount: number }): JSX.Element {
  return (
    <AttentionBadged attentionCount={props.attentionCount}>
      <ServerIcon />
    </AttentionBadged>
  );
}

/** A place's name, and after it how many things need the admin while any do. */
export function attentionNamed(t: TFunction, name: string, attentionCount: number): string {
  return attentionCount > 0
    ? t("nav.menuWithAttention", { does: name, attention: attentionSaid(t, attentionCount) })
    : name;
}

/** Server's name, and after it how many things need the admin while any do. */
export function serverSaid(t: TFunction, attentionCount: number): string {
  return attentionNamed(t, t("nav.admin"), attentionCount);
}

/** What Attention says of count things: how many need attention, one in its own words. */
function attentionSaid(t: TFunction, count: number): string {
  return count === 1 ? t("nav.attentionCountOne") : t("nav.attentionCount", { count });
}

/**
 * The Menu button, the rail's first item (D725 §3): a chevron alone, which points the way the panel
 * goes, saying which it does, opening or closing, and whether the panel is open (the handoff's
 * rail). A phone has none, its tabs being Home, Libraries and You (D755 §1).
 */
export function MenuButton({
  ref,
  isOpen,
  onPress,
}: {
  readonly ref?: RefObject<HTMLDivElement | null>;
  readonly isOpen: boolean;
  readonly onPress: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const does = isOpen ? t("nav.closeMenu") : t("nav.openMenu");
  return (
    <ButtonByRole
      ref={ref}
      className="navigation__item navigation__menu-button"
      aria-label={does}
      title={does}
      aria-expanded={isOpen}
      onClick={onPress}
    >
      <ExpandIcon direction={isOpen ? "back" : "on"} />
    </ButtonByRole>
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
  /** Whether the device's rights lack browsing (AppShellProps' isBrowsingMasked, D871 §12). */
  readonly isBrowsingMasked?: boolean;
  /**
   * The person's order of their libraries as drawn now, and its changing, the shell's one
   * (library-order-moving.ts): Your libraries changes it, and the navigation follows at once.
   */
  readonly moving: LibraryOrderMoving;
  /** The person signed in, once known. */
  readonly signedInAs: string | undefined;
  /** The household signed in to, which is the realm (D722 §10). */
  readonly realm: string | undefined;
  readonly isShowingDeveloperPages: boolean;
  /** Whether the person has Admin, the page of an admin's pages (D722 §9, D725 §1). */
  readonly hasAdmin: boolean;
  readonly partOpen: NavigationPartOpen;
  /** Says which part is open now: a part, or what follows from the one open as it is heard. */
  readonly onPartOpenChange: Dispatch<SetStateAction<NavigationPartOpen>>;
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
): { readonly drawn: NavigationDrawn; readonly order: LibraryOrder } {
  const route = useRoute();
  const libraries = useLibrariesSorted();
  const { hasAdmin, moving } = props;
  const attentionCount = useAttentionCount(props.isAdmin && hasAdmin);
  const places = navigationPlaces(
    form,
    { isAdmin: hasAdmin, isBrowsingMasked: props.isBrowsingMasked === true },
    { order: moving.order, roomForFavorites },
  );
  const drawn = {
    places,
    current: currentPlace(places, route),
    libraries,
    attentionCount,
  };
  return { drawn, order: moving.order };
}
