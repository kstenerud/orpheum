// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of navigation-parts.tsx, kept apart from its view so that another view layer can take them (D895). */

import type { Dispatch, SetStateAction } from "react";
import type { AccountActions } from "./account-menu-model.ts";
import { useAttentionCount } from "./attention-count.ts";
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
