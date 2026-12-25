// SPDX-License-Identifier: MPL-2.0

import "./system-words.ts";

import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { fieldProblemText } from "./problem.ts";
import { useOwnAccountChanges } from "./own-account.ts";
import { useMe } from "./signed-in-me.ts";
import { SettingLine } from "./setting-line.tsx";
import { Switch } from "./switch.tsx";

/** Whether an admin administers from away from home too (D302). */
type AdminAway = "never" | "always";

/**
 * The signed-in admin's own choice of administering from away from home (D302), on Network (K43): on
 * unless they turn it off (D606), and said with what it risks. Nothing for anyone but an admin.
 */
export function AdminAwaySetting(): JSX.Element | null {
  const { t } = useTranslation();
  const { me, readMeAgain } = useMe();
  const { setAdminAway } = useOwnAccountChanges();
  const [problem, setProblem] = useState<string | undefined>(undefined);
  if (me.state !== "loaded" || me.value.adminAway === undefined) {
    return null;
  }
  return (
    <AdminAwayView
      adminAway={me.value.adminAway}
      isFromHome={me.value.isFromHome === true}
      homeAddress={me.value.homeAddresses?.[0] ?? ""}
      problem={problem}
      onChange={(adminAway) => {
        setProblem(undefined);
        setAdminAway(adminAway).then(readMeAgain, (cause: unknown) => {
          setProblem(
            fieldProblemText(t, cause, {
              fields: {},
              overrides: { forbidden: t("system.adminAway.atHome") },
            }),
          );
        });
      }}
    />
  );
}

/**
 * The switch, as drawn, on a setting's line as every setting is (D844): changed from home alone, so away it is disabled and says so before it is
 * pressed, with the way home when the server's home address is ready (plan answer 3.3), as the
 * rail's note does for an admin who administers from home alone.
 */
export function AdminAwayView(props: {
  readonly adminAway: AdminAway;
  readonly isFromHome: boolean;
  /** The server's address at home, "" while none is ready. */
  readonly homeAddress: string;
  readonly problem: string | undefined;
  readonly onChange: (adminAway: AdminAway) => void;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="admin-away-heading">
      <h2 id="admin-away-heading">{t("system.adminAway.heading")}</h2>
      <p>{t("system.adminAway.text")}</p>
      <SettingLine
        control={
          <Switch
            label={t("system.adminAway.always")}
            isOn={props.adminAway === "always"}
            isDisabled={!props.isFromHome}
            onSwitch={(isOn) => {
              props.onChange(isOn ? "always" : "never");
            }}
          />
        }
        notes={
          <>
            {props.isFromHome ? null : <ChangeAtHome homeAddress={props.homeAddress} />}
            {props.problem === undefined ? null : <output>{props.problem}</output>}
          </>
        }
      />
    </section>
  );
}

/** That the switch is changed at home, with the server's home address when one is ready. */
function ChangeAtHome(props: { readonly homeAddress: string }): JSX.Element {
  const { t } = useTranslation();
  return (
    <p>
      {props.homeAddress === "" ? (
        t("system.adminAway.atHome")
      ) : (
        <>
          {t("system.adminAway.atHomeAt")} <a href={props.homeAddress}>{props.homeAddress}</a>
        </>
      )}
    </p>
  );
}
