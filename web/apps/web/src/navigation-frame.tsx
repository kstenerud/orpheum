// SPDX-License-Identifier: MPL-2.0

import { use, type JSX, type ReactNode, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { LibrariesList } from "./libraries-list.tsx";
import type { NavigationDrawn, NavigationProps } from "./navigation-parts-hooks.ts";
import type { LibraryOrder, NavigationForm } from "./navigation-places.ts";
import { useRoute } from "./services.ts";
import { ShellReadContext } from "./shell-read.ts";

/**
 * The navigation's classes under each form, and those while the shell's first read is waited for,
 * each written whole so that what reads the stylesheets against the code finds it
 * (e2e/shell.spec.ts).
 */
const frameClasses: Readonly<
  Record<NavigationForm, { readonly drawn: string; readonly waiting: string }>
> = {
  rail: { drawn: "navigation", waiting: "navigation navigation--waiting" },
  tabs: {
    drawn: "navigation navigation--tabs",
    waiting: "navigation navigation--tabs navigation--waiting",
  },
  television: {
    drawn: "navigation navigation--television",
    waiting: "navigation navigation--television navigation--waiting",
  },
};

/**
 * The element every form of the navigation is drawn in, the one `nav` of the app
 * (navigation-duplications.test.ts). Until the shell's first read has answered it keeps its room,
 * hidden and inert, as the banner did (D476), so an admin's places come in one draw with the rest.
 */
export function NavigationFrame({
  ref,
  form,
  children,
}: {
  readonly ref: RefObject<HTMLElement | null>;
  readonly form: NavigationForm;
  readonly children: ReactNode;
}): JSX.Element {
  const { t } = useTranslation();
  const isFirstReadWaited = use(ShellReadContext).state === "waiting";
  const classes = frameClasses[form];
  return (
    <nav
      ref={ref}
      className={isFirstReadWaited ? classes.waiting : classes.drawn}
      aria-label={t("nav.label")}
      inert={isFirstReadWaited}
    >
      {children}
    </nav>
  );
}

/**
 * The list of the person's libraries as every form's navigation shows it (libraries-list.tsx): open
 * while the navigation's open part is the list, of the libraries the form drew, in the person's
 * order, the library the person is in marked.
 */
export function NavigationLibrariesList(props: {
  readonly navigation: NavigationProps;
  /** What the form drew (useNavigationDrawn). */
  readonly shown: { readonly drawn: NavigationDrawn; readonly order: LibraryOrder };
  readonly onClose: () => void;
  /** What opened the list, where focus returns as it closes. */
  readonly openerRef: RefObject<HTMLElement | null>;
}): JSX.Element {
  const route = useRoute();
  return (
    <LibrariesList
      isOpen={props.navigation.partOpen === "libraries"}
      onClose={props.onClose}
      openerRef={props.openerRef}
      libraries={props.shown.drawn.libraries}
      order={props.shown.order}
      currentLibraryId={route.screen === "browse" ? route.library : undefined}
    />
  );
}
