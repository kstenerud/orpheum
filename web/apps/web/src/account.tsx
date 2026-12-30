// SPDX-License-Identifier: MPL-2.0

import { useState, type JSX } from "react";
import { Page } from "./page.tsx";
import { useTranslation } from "react-i18next";

import { AccountWho } from "./account-menu.tsx";
import { useHousehold } from "./app-shell-hooks.ts";
import { AutoplaySetting } from "./autoplay-setting.tsx";
import { FormRow } from "./form-row.tsx";
import { useFormFields } from "./form-fields.ts";
import { failedFields, fieldProblemText, type FormWords } from "./problem.ts";
import { useOwnAccountChanges } from "./own-account.ts";
import { useMe } from "./signed-in-me.ts";
import { PasswordField } from "./password-field.tsx";
import { SignInFailures } from "./sign-in-failures.tsx";
import { TraktCard } from "./trakt-card.tsx";
import { useServices } from "./services.ts";

/**
 * A person's own account (D838 K71): who is signed in and at which household (the owner,
 * 2026-10-30: "nothing anywhere to tell me who I'm logged in as"), with Switch household beside it
 * where a discovery's loader runs the page (D308 §8); how their episodes play on (plans/up-next.md);
 * their password behind a row that opens it (D218, D221); and the Trakt card (D610) for a person
 * whose role may link Trakt. Their devices and the ways to add one are on Devices (D838 K72). A
 * session that may not change the account's security (a device a code activated, D292 §4) is told
 * so, where what it may not do would stand.
 */
export function Account(): JSX.Element {
  const { t } = useTranslation();
  const { me } = useMe();
  const canManage = me.state === "loaded" && me.value.canManageAccount;
  return (
    <Page heading={t("account.heading")}>
      {me.state === "loaded" ? <WhoIsSignedIn name={me.value.name} /> : null}
      <NotOnThisDevice isShown={me.state === "loaded" && !canManage} />
      {me.state === "loaded" ? <SignInFailures account={me.value} /> : null}
      <AutoplaySetting />
      {canManage ? <ChangePasswordRow /> : null}
      <TraktCardIfAllowed />
    </Page>
  );
}

/** The Trakt card (D610), for a person whose role may link Trakt. */
function TraktCardIfAllowed(): JSX.Element | null {
  const { me } = useMe();
  return me.state === "loaded" && me.value.canLinkTrakt ? <TraktCard /> : null;
}

/**
 * Who is signed in, drawn as the rail's foot draws them, and Switch household where there is a
 * discovery's list to go to (D308 §8, D838 K71).
 */
function WhoIsSignedIn(props: { readonly name: string }): JSX.Element {
  const { t } = useTranslation();
  const { realm, switchHousehold } = useServices();
  const household = useHousehold(realm);
  return (
    <div className="account__who">
      <AccountWho name={props.name} realm={household} />
      {switchHousehold === undefined ? null : (
        <button type="button" onClick={switchHousehold}>
          {t("nav.switchHousehold")}
        </button>
      )}
    </div>
  );
}

/** What a device a code activated cannot do here, said once the page knows it is one. */
function NotOnThisDevice(props: { readonly isShown: boolean }): JSX.Element | null {
  const { t } = useTranslation();
  return props.isShown ? <p>{t("account.notOnThisDevice")}</p> : null;
}

/** Change your password: a row that opens the form, a thing a person seldom does (D838 K71). */
function ChangePasswordRow(): JSX.Element {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  return (
    <section aria-label={t("account.changePassword")}>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => {
          setIsOpen(!isOpen);
        }}
      >
        {t("account.changePasswordOpen")}
      </button>
      {isOpen ? <ChangePassword /> : null}
    </section>
  );
}

/** Changes this person's password; nobody is signed out (D218 §6). */
function ChangePassword(): JSX.Element {
  const { t } = useTranslation();
  const { changePassword } = useOwnAccountChanges();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [outcome, setOutcome] = useState<string | undefined>(undefined);
  const [failure, setFailure] = useState<unknown>(undefined);
  const words: FormWords = {
    fields: {
      "body.currentPassword": t("account.currentPassword"),
      "body.newPassword": t("account.newPassword"),
    },
    overrides: { forbidden: t("account.wrongPassword") },
    codeFields: { forbidden: ["body.currentPassword"] },
  };
  const fields = useFormFields(failure, failedFields(failure, words));
  const submit = (): void => {
    setFailure(undefined);
    changePassword(currentPassword, newPassword).then(
      () => {
        setCurrentPassword("");
        setNewPassword("");
        setOutcome(t("account.passwordChanged"));
      },
      (cause: unknown) => {
        setOutcome(fieldProblemText(t, cause, words));
        setFailure(cause);
      },
    );
  };
  return (
    <FormRow onSubmit={submit}>
      <h2>{t("account.changePassword")}</h2>
      <PasswordField
        {...fields.fieldOf("body.currentPassword")}
        label={t("account.currentPassword")}
        value={currentPassword}
        onChange={fields.editing("body.currentPassword", setCurrentPassword)}
        autoComplete="current-password"
      />
      <PasswordField
        {...fields.fieldOf("body.newPassword")}
        label={t("account.newPassword")}
        value={newPassword}
        onChange={fields.editing("body.newPassword", setNewPassword)}
        autoComplete="new-password"
      />
      <button type="submit">{t("account.changePassword")}</button>
      {outcome === undefined ? null : <output id={fields.problemId}>{outcome}</output>}
    </FormRow>
  );
}
