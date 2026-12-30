// SPDX-License-Identifier: MPL-2.0

import type { JSX, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useAccountRowsDrawn, type AccountRowDrawn } from "./account-menu.tsx";
import { ListedPagesFrame } from "./listed-pages-frame.tsx";
import { AttentionPlace, ListedPageRow } from "./listed-page.tsx";
import type { NavigationProps } from "./navigation-parts-hooks.ts";
import {
  accountRows,
  isListedByManage,
  underThisDevice,
  type NavigationForm,
} from "./navigation-places.ts";
import type { Route } from "./router.ts";

/**
 * The person's own pages, You (D724 §4, D725 §1, R82), in the frame an admin's have (the owner,
 * 2026-12-15: "the account thing should open the same way as the manage thing"): the frame's name,
 * then You's list at the left, the pages first and what is no page after, with the page chosen
 * beside it. The list is the form's (accountRows): a phone's holds Server and About as well.
 */
export function OwnFrame(props: {
  readonly form: NavigationForm;
  readonly navigation: NavigationProps;
  readonly hasAdmin: boolean;
  readonly currentScreen: Route["screen"];
  /** Whether the window is a phone's: the list alone at Manage's own address, each page whole. */
  readonly isListAlone: boolean;
  readonly children: ReactNode;
}): JSX.Element {
  const { t } = useTranslation();
  const { navigation } = props;
  const rows = useAccountRowsDrawn(
    accountRows(props.form, {
      isAdmin: props.hasAdmin,
      isShowingDeveloperPages: navigation.isShowingDeveloperPages,
      isSignedIn: navigation.signedInAs !== undefined,
      isBrowsingMasked: navigation.isBrowsingMasked === true,
    }),
    navigation,
  );
  return (
    <ListedPagesFrame
      name={t("nav.own")}
      places={rows.map((drawn) => (
        <OwnRow key={drawn.row} drawn={drawn} currentScreen={props.currentScreen} />
      ))}
      isListAlone={props.isListAlone}
      list={{ at: "manage", names: isListedByManage }}
    >
      {props.children}
    </ListedPagesFrame>
  );
}

/**
 * A row of the person's own in the list: a page, marked where it is shown, or what it does. Server, a
 * phone's admin's, carries how many things need them, as Overview does in its list: You's
 * badge on the tabs is Server's, and the list it opens said nothing of where (the owner, 2026-12-22).
 */
function OwnRow(props: {
  readonly drawn: AccountRowDrawn;
  readonly currentScreen: Route["screen"];
}): JSX.Element {
  const { does, name } = props.drawn;
  if ("onChoose" in does) {
    return <ListedPageRow does={does} name={name} />;
  }
  if (props.drawn.row === "server") {
    return <AttentionPlace route={does.to} name={name} isCurrent={false} />;
  }
  // The timing of sound and Calibrate display are pages beneath This device.
  const shown = underThisDevice.includes(props.currentScreen) ? "this-device" : props.currentScreen;
  return <ListedPageRow does={{ to: does.to, isCurrent: does.to.screen === shown }} name={name} />;
}
