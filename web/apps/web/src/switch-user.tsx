// SPDX-License-Identifier: MPL-2.0

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { AccountWho } from "./account-menu.tsx";
import { Page } from "./page.tsx";

/**
 * Switch user or sign out (D725 §2): who is signed in, the name and the household, then Sign out,
 * which asks first as every Sign out does. The people of this device to switch to stand above Sign
 * out once there are any; there are none yet. A page of the shell's own, in no frame and at no
 * navigation's place, reached from who is signed in at the open rail's foot. Its arrival is its one
 * control, as any page's is its first (focus-navigation.ts).
 */
export function SwitchUser(props: {
  readonly name: string | undefined;
  readonly realm: string | undefined;
  readonly onSignOutAsked: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <Page heading={t("switchUser.heading")}>
      {props.name === undefined ? null : <AccountWho name={props.name} realm={props.realm} />}
      <div>
        <button type="button" onClick={props.onSignOutAsked}>
          {t("nav.signOut")}
        </button>
      </div>
    </Page>
  );
}
