// SPDX-License-Identifier: MPL-2.0

import type { TFunction } from "i18next";
import { useState, type JSX } from "react";
import { Trans, useTranslation } from "react-i18next";

import { secretFromHash, type LinkKind } from "./accounts.ts";
import { CredentialsForm, CredentialsNotice } from "./credentials-form.tsx";
import { TextField } from "./field.tsx";
import { missingText, useFormFields, type FieldState } from "./form-fields.ts";
import { Link } from "./link.tsx";
import { PasswordField } from "./password-field.tsx";
import { ApiProblem } from "./problem.ts";
import type { ProblemCode } from "@orpheum/sdk/problem";
import { useServices } from "./services.ts";
import { useWhoIsHere } from "./who-is-here.ts";
import { useGoesHomeInTheLinksPlace, useLinkKind } from "./signing-in.ts";
import { SubmitButton } from "./submit-button.tsx";
import { StatusNote } from "./status-note.tsx";
import { useRegistration } from "./register-hooks.ts";

/**
 * Registration from a one-time link: an invitation, from which the person chooses their own name
 * and password (D246 §2), or a registration link, from which they choose a new password (D218 §5);
 * either signs this device in as theirs. The link's secret is after #, so no request carried it
 * here.
 */
export function Register(): JSX.Element {
  const { t } = useTranslation();
  const { navigation } = useServices();
  const [secret] = useState(() => secretFromHash(navigation.fragment()));
  if (secret === undefined) {
    return (
      <CredentialsNotice heading={t("register.heading")}>
        <p>{t("register.noLink")}</p>
      </CredentialsNotice>
    );
  }
  return <RegisterLink secret={secret} />;
}

/**
 * The page for the link whose secret is given, once the server has said what it is for: a link
 * that no longer works, used, cancelled, replaced or expired, says so as the page opens, with
 * nothing to fill in (D466), rather than at the form's sending. The invitation link that made an
 * account, kept as a bookmark, sends its person to sign in instead (linkUsed), or, on a device
 * still signed in, Home with no page between (the owner, 2026-12-04). A read that failed otherwise
 * still offers the form, whose sending tells why it does not go through.
 */
function RegisterLink(props: { readonly secret: string }): JSX.Element {
  const { t } = useTranslation();
  const link = useLinkKind(props.secret);
  const isSignedIn = useWhoIsHere() === "signedIn";
  if (link.state === "loading") {
    return <CredentialsNotice heading={t("common.loading")}>{null}</CredentialsNotice>;
  }
  if (link.state === "failed" && isLinkUsed(link.cause)) {
    return isSignedIn ? <HomeInPlace /> : <UsedLink />;
  }
  if (link.state === "failed" && isLinkRefused(link.cause)) {
    // One set of words for every link that does not work, as the discovery's gate says it (D778 §3).
    return (
      <CredentialsNotice heading={t("discovery.notFound.heading")}>
        <p>{t("discovery.notFound.text")}</p>
      </CredentialsNotice>
    );
  }
  return (
    <RegisterForm secret={props.secret} kind={link.state === "loaded" ? link.value : undefined} />
  );
}

/**
 * The page of the invitation link that made an account: its person has registered, and signs in,
 * by either link to the sign-in page, which is the one to bookmark. It says nothing else of the
 * account (the owner, 2026-12-03).
 */
function UsedLink(): JSX.Element {
  const { t } = useTranslation();
  const signIn = { screen: "home" } as const;
  return (
    <CredentialsNotice heading={t("register.usedHeading")}>
      <p>
        <Trans
          t={t}
          i18nKey="register.used"
          components={{
            signIn: <Link to={signIn}>{null}</Link>,
            signInPage: <Link to={signIn}>{null}</Link>,
          }}
        />
      </p>
    </CredentialsNotice>
  );
}

/**
 * Home in the used link's place, for a device still signed in: its person has nothing to do with
 * the link, whose secret leaves the address and the history as at a registration.
 */
function HomeInPlace(): JSX.Element {
  const { t } = useTranslation();
  useGoesHomeInTheLinksPlace();
  return <CredentialsNotice heading={t("common.loading")}>{null}</CredentialsNotice>;
}

/** The server's code for the invitation link that made an account, checked against its API document. */
const linkUsedCode = "linkUsed" satisfies ProblemCode;

/** Whether the server said the link is the invitation link that made an account. */
function isLinkUsed(cause: unknown): boolean {
  return cause instanceof ApiProblem && cause.code === linkUsedCode;
}

/**
 * Whether the server refused the link itself: unknown to it, no longer working, or asked for too
 * soon after a wrong one, a 404 that does not say which (D778 §1).
 */
function isLinkRefused(cause: unknown): boolean {
  return cause instanceof ApiProblem && cause.code === "notFound";
}

/** The registration form for the link whose secret is given, and what it is for if known. */
function RegisterForm(props: {
  readonly secret: string;
  readonly kind: LinkKind | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const { secret, kind } = props;
  const isInvitation = kind?.isInvitation === true;
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const registration = useRegistration(secret);
  const fields = useFormFields(registration.failure, registration.failure?.fields ?? []);
  return (
    <CredentialsForm
      heading={headingText(t, kind)}
      onSubmit={() => {
        const isFilled = fields.check([
          ["body.name", isInvitation ? missingText(t, t("register.name"), name) : undefined],
          ["body.password", missingText(t, t("register.password"), password)],
        ]);
        if (isFilled) {
          registration.submit({ name: isInvitation ? name : undefined, password });
        }
      }}
    >
      <p>{explainText(t, kind)}</p>
      {isInvitation ? <p>{t("register.invitedNoBookmark")}</p> : null}
      {isInvitation ? (
        <NameField
          {...fields.fieldOf("body.name")}
          value={name}
          onChange={fields.editing("body.name", setName)}
        />
      ) : null}
      <PasswordField
        {...fields.fieldOf("body.password")}
        label={t("register.password")}
        autoComplete="new-password"
        value={password}
        onChange={fields.editing("body.password", setPassword)}
      />
      {registration.refusalText === undefined ? null : (
        <StatusNote
          told={{ kind: "problem", text: registration.refusalText, id: fields.problemId }}
        />
      )}
      <SubmitButton label={t("register.submit")} isBusy={registration.isBusy} />
    </CredentialsForm>
  );
}

/**
 * The page's heading by what the link is for: an invitation makes an account, a reset link a new
 * password for a person who has one (D466), and a first registration's link their first.
 */
function headingText(t: TFunction, kind: LinkKind | undefined): string {
  if (kind?.isInvitation === true) {
    return t("register.invitedHeading");
  }
  return t(kind?.isReset === true ? "register.resetHeading" : "register.heading");
}

/**
 * What the page says the link is for: an invitation, to the household by its name where the page
 * knows it, a person's new password, or a link.
 */
function explainText(t: TFunction, kind: LinkKind | undefined): string {
  if (kind?.isInvitation === true) {
    const household = kind.realm;
    return household === undefined || household === ""
      ? t("register.invitedExplainUnnamed")
      : t("register.invitedExplain", { household });
  }
  return kind?.name === undefined
    ? t("register.explain")
    : t("register.explainFor", { name: kind.name });
}

/** The name an invitation's person chooses, which the others see and they sign in with. */
function NameField(
  props: FieldState & { readonly value: string; readonly onChange: (name: string) => void },
): JSX.Element {
  const { t } = useTranslation();
  return (
    <TextField
      {...props}
      label={t("register.name")}
      hint={t("register.nameHint")}
      maxLength={100}
      autoComplete="username"
    />
  );
}
