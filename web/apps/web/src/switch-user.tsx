// SPDX-License-Identifier: MPL-2.0

import type { JSX } from "react";
import { Page } from "./page.tsx";
import { useTranslation } from "react-i18next";

import { AccountWho } from "./account-menu.tsx";
import { dangerousMark } from "./focus-navigation.ts";
import { Cluster } from "./layout.tsx";
import "./switch-user.css";

/**
 * Switch user or sign out (D725 §2): who is signed in, the name and the household, then Switch
 * household where the discovery has another to go to (D726 §2) and Sign out, which asks first as
 * every Sign out does. The people of this device to switch to stand above Sign
 * out once there are any; there are none yet. A page of the shell's own, in no frame and at no
 * navigation's place, reached from who is signed in at the rail's foot, open or not. Its arrival is its first
 * control that is no dangerous action, as any page's is (focus-navigation.ts): Switch household where
 * it is offered, and Sign out only where it stands alone (D733).
 */
export function SwitchUser(props: {
  readonly name: string | undefined;
  readonly realm: string | undefined;
  readonly onSignOutAsked: () => void;
  /** Leaves for the discovery's list of households (D308 §8); undefined where there is none to go to. */
  readonly onSwitchHousehold: (() => void) | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <Page heading={t("switchUser.heading")}>
      <div className="switch-user">
        {props.name === undefined ? null : <AccountWho name={props.name} realm={props.realm} />}
        <Cluster space="2">
          {props.onSwitchHousehold === undefined ? null : (
            <button type="button" onClick={props.onSwitchHousehold}>
              {t("nav.switchHousehold")}
            </button>
          )}
          <button type="button" {...dangerousMark} onClick={props.onSignOutAsked}>
            {t("nav.signOut")}
          </button>
        </Cluster>
      </div>
    </Page>
  );
}
