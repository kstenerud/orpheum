// SPDX-License-Identifier: MPL-2.0

import type { JSX, RefObject } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import { ButtonByRole } from "./button-by-role.tsx";
import { ExpandIcon, ServerIcon } from "./icons.tsx";
import type { LibraryBody } from "./libraries-reached.ts";
import type { NavigationDrawn } from "./navigation-parts-hooks.ts";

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
