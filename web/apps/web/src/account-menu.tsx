// SPDX-License-Identifier: MPL-2.0

import "./account-menu.css";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { AccountIcon, SortIcon, ThisDeviceIcon } from "./icons.tsx";
import type { AccountRow } from "./navigation-places.ts";
import type { Route } from "./router.ts";

/** What the rows of the person's own do that is no page: each asked of the shell, which answers. */
export interface AccountActions {
  readonly onSignOutAsked: () => void;
  readonly onReportProblem: () => void;
  /** Goes to the discovery's list of households (D308 §8); undefined where there is none to go to. */
  readonly onSwitchHousehold: (() => void) | undefined;
}

/** A row of the person's own as it is drawn: its name, its icon where it has one, and what it does. */
export interface AccountRowDrawn {
  readonly row: AccountRow;
  readonly name: string;
  readonly icon: JSX.Element | undefined;
  readonly does: { readonly to: Route } | { readonly onChoose: () => void };
}

/** The pages among the account's rows, each with its icon where the handoff drew one (D722 §10). */
const rowPages: Readonly<
  Record<
    "account" | "thisDevice" | "libraryOrdering" | "uiGallery",
    { readonly to: Route; readonly icon: (() => JSX.Element) | undefined }
  >
> = {
  account: { to: { screen: "account" }, icon: AccountIcon },
  thisDevice: { to: { screen: "this-device" }, icon: ThisDeviceIcon },
  libraryOrdering: { to: { screen: "your-libraries" }, icon: SortIcon },
  uiGallery: { to: { screen: "ui-gallery" }, icon: undefined },
};

/**
 * The account's rows (navigation-places.ts's accountRows) as they are drawn, the own pages' list's and
 * a phone's drawer's alike: one answer for both, so neither names a row the other does not.
 */
export function useAccountRowsDrawn(
  rows: readonly AccountRow[],
  actions: AccountActions,
): readonly AccountRowDrawn[] {
  const { t } = useTranslation();
  const names: Readonly<Record<AccountRow, string>> = {
    account: t("nav.account"),
    thisDevice: t("nav.thisDevice"),
    libraryOrdering: t("yourLibraries.heading"),
    uiGallery: t("nav.uiGallery"),
    reportProblem: t("problemReport.open"),
  };
  return rows.map((row): AccountRowDrawn => {
    if (row === "reportProblem") {
      return {
        row,
        name: names[row],
        icon: undefined,
        does: { onChoose: actions.onReportProblem },
      };
    }
    const { to, icon: PageIcon } = rowPages[row];
    return {
      row,
      name: names[row],
      icon: PageIcon === undefined ? undefined : <PageIcon />,
      does: { to },
    };
  });
}

/** Who the open rail says is signed in: the person and the household, which is the realm. */
export interface AccountMenuWho {
  readonly name: string | undefined;
  readonly realm: string | undefined;
}

/**
 * The person's circle: their initial, where a picture of them may later stand. It says nothing to a
 * screen reader, which is told the name beside it or its link's.
 */
export function AccountCircle(props: { readonly name: string }): JSX.Element {
  const [initial] = Array.from(props.name.trim());
  return (
    <span className="account-menu__initial" aria-hidden="true">
      {(initial ?? "").toLocaleUpperCase()}
    </span>
  );
}

/**
 * Who is signed in and to which household (D724, D725 §2): the person's initial in a circle, where
 * a picture of them may later stand, their name, and "at" the household under it. The open rail's
 * foot draws it as a row leading to Switch user or sign out, and that page draws it too.
 */
export function AccountWho(props: {
  readonly name: string;
  readonly realm: string | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <span className="account-menu__who">
      <AccountCircle name={props.name} />
      <span className="account-menu__names">
        <span className="account-menu__name">{props.name}</span>
        {props.realm === undefined ? null : (
          <span className="account-menu__realm">
            {t("nav.atHousehold", { household: props.realm })}
          </span>
        )}
      </span>
    </span>
  );
}

/**
 * What a row of the person's own shows, in the menu and the panel alike: its icon, or the room of
 * one where it has none, so the names stand in one column; then its name.
 */
export function AccountRowContent(props: { readonly drawn: AccountRowDrawn }): JSX.Element {
  const { drawn } = props;
  return (
    <span className="account-menu__row">
      {drawn.icon ?? <span className="account-menu__no-icon" />}
      <span>{drawn.name}</span>
    </span>
  );
}
