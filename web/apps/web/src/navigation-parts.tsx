// SPDX-License-Identifier: MPL-2.0

import type { JSX, RefObject } from "react";
import { useTranslation } from "react-i18next";

import type { AccountRowDrawn } from "./account-menu.tsx";
import { ButtonByRole } from "./button-by-role.tsx";
import { MenuIcon } from "./icons.tsx";
import type { LibraryBody } from "./libraries-reached.ts";
import type { NavigationPlace } from "./navigation-places.ts";

/*
 * What the navigation's rail (navigation-rail.tsx) and its open panel (navigation-panel.tsx) share:
 * the one answer both draw, and the Menu button each has.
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
 * The Menu button, the rail's and the open panel's: it says which it does, opening or closing, and
 * whether the panel is open (the handoff's rail).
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
      <MenuIcon />
      <span className="navigation__name">{t("nav.menu")}</span>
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
