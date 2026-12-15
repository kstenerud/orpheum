// SPDX-License-Identifier: MPL-2.0

import type { JSX, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useAccountRowsDrawn, type AccountRowDrawn } from "./account-menu.tsx";
import { ManageFrame } from "./manage-frame.tsx";
import { ManageRow } from "./manage-place.tsx";
import type { NavigationProps } from "./navigation-parts.tsx";
import { accountRows } from "./navigation-places.ts";
import type { Route } from "./router.ts";

/**
 * The person's own pages, Manage (D724 §4, D725 §1), in the frame an admin's have (the owner,
 * 2026-12-15: "the account thing should open the same way as the manage thing"): the frame's name,
 * then the list of the person's own rows at the left, the pages first and what is no page after,
 * with the page chosen beside it.
 */
export function OwnFrame(props: {
  readonly navigation: NavigationProps;
  readonly hasAdmin: boolean;
  readonly currentScreen: Route["screen"];
  readonly children: ReactNode;
}): JSX.Element {
  const { t } = useTranslation();
  const { navigation } = props;
  const rows = useAccountRowsDrawn(
    accountRows("rail", {
      isAdmin: props.hasAdmin,
      showsDeveloperPages: navigation.showsDeveloperPages,
      canSwitchHousehold: navigation.onSwitchHousehold !== undefined,
      isSignedIn: navigation.signedInAs !== undefined,
    }),
    navigation,
  );
  return (
    <ManageFrame
      name={t("nav.manage")}
      places={rows.map((drawn) => (
        <OwnRow key={drawn.row} drawn={drawn} currentScreen={props.currentScreen} />
      ))}
      isListAlone={false}
    >
      {props.children}
    </ManageFrame>
  );
}

/** A row of the person's own in the list: a page, marked where it is shown, or what it does. */
function OwnRow(props: {
  readonly drawn: AccountRowDrawn;
  readonly currentScreen: Route["screen"];
}): JSX.Element {
  const { does, name } = props.drawn;
  if ("onChoose" in does) {
    return <ManageRow does={does} name={name} />;
  }
  // The timing of sound is a page beneath This device.
  const shown = props.currentScreen === "sound-timing" ? "this-device" : props.currentScreen;
  return <ManageRow does={{ to: does.to, isCurrent: does.to.screen === shown }} name={name} />;
}
