// SPDX-License-Identifier: MPL-2.0

import type { TFunction } from "i18next";
import { useEffect, useState, type JSX } from "react";
import { Trans, useTranslation } from "react-i18next";

import { linkKind, register, secretFromHash, type LinkKind } from "./accounts.ts";
import { CredentialsForm, CredentialsNotice } from "./credentials-form.tsx";
import { missingText, TextField, useFormFields, type FieldState } from "./field.tsx";
import { Link } from "./link.tsx";
import { PasswordField } from "./password-field.tsx";
import { ApiProblem, failedFields, fieldProblemText, type FormWords } from "./problem.ts";
import type { ProblemCode } from "@orpheum/sdk";
import { thisDevice } from "./device.ts";
import { useServices, useToken } from "./services.tsx";
import { SubmitButton } from "./submit-button.tsx";
import { useRequest } from "./use-request.ts";
import { useResource, type Resource } from "./use-resource.ts";
import { StatusNote } from "./status-note.tsx";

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
  const isSignedIn = useToken() !== undefined;
  if (link.state === "loading") {
    return <CredentialsNotice heading={t("common.loading")}>{null}</CredentialsNotice>;
  }
  if (link.state === "failed" && isLinkUsed(link.cause)) {
    return isSignedIn ? <HomeInPlace /> : <UsedLink />;
  }
  if (link.state === "failed" && isLinkRefused(link.cause)) {
    return (
      <CredentialsNotice heading={t("register.badLinkHeading")}>
        <p>{t("register.badLink")}</p>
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
  const { navigation } = useServices();
  useEffect(() => {
    navigation.replace({ screen: "home" });
  }, [navigation]);
  return <CredentialsNotice heading={t("common.loading")}>{null}</CredentialsNotice>;
}

/** The server's code for the invitation link that made an account, checked against its API document. */
const linkUsedCode = "linkUsed" satisfies ProblemCode;

/** Whether the server said the link is the invitation link that made an account. */
function isLinkUsed(cause: unknown): boolean {
  return cause instanceof ApiProblem && cause.code === linkUsedCode;
}

/** Whether the server refused the link itself: unknown to it, or no longer working. */
function isLinkRefused(cause: unknown): boolean {
  return cause instanceof ApiProblem && cause.code === "authRequired";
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

/** What the link is for, as the server says, read as its page opens. */
function useLinkKind(secret: string): Resource<LinkKind> {
  const { api } = useServices();
  const [kind] = useResource("link-kind", async () => await linkKind(api, secret));
  return kind;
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
    <TextField {...props} label={t("register.name")} maxLength={100} autoComplete="username" />
  );
}

/**
 * How a refused registration is told: its fields, a bad link (authRequired), which is about no
 * field, and a name taken (conflict), which is about the name.
 */
function registerWords(t: TFunction): FormWords {
  return {
    fields: { "body.password": t("register.password"), "body.name": t("register.name") },
    overrides: { authRequired: t("register.badLink"), conflict: t("register.nameTaken") },
    codeFields: { conflict: ["body.name"] },
  };
}

/** Sending the registration, and why it did not go through. */
function useRegistration(secret: string): {
  readonly submit: (entered: {
    readonly name: string | undefined;
    readonly password: string;
  }) => void;
  /** Why the server refused the last registration, in the person's words; undefined for none. */
  readonly refusalText: string | undefined;
  /** The last failure, each a new one, and the fields it is about (useFormFields). */
  readonly failure: { readonly fields: readonly string[] } | undefined;
  readonly isBusy: boolean;
} {
  const { t } = useTranslation();
  const { api, session, navigation } = useServices();
  const [failure, setFailure] = useState<{ readonly fields: readonly string[] } | undefined>(
    undefined,
  );
  const [refusalText, setRefusalText] = useState<string | undefined>(undefined);
  // The refusal is told by the form's own words; the request only makes the button wait.
  const registering = useRequest(() => "");
  const submit = ({
    name,
    password,
  }: {
    readonly name: string | undefined;
    readonly password: string;
  }): void => {
    setRefusalText(undefined);
    setFailure(undefined);
    registering.runRequest(async (idempotencyKey) => {
      try {
        const device = thisDevice(session);
        const { token, deviceSecret, locator, user } = await register(
          api,
          name === undefined ? { secret, password, device } : { secret, name, password, device },
          idempotencyKey,
        );
        // The secret rode in the fragment so no request carried it (D218 §1, the one exception
        // to D154's rule). It is spent now, and Films takes its page's place, so it stays in
        // neither the address nor the history, and Back leaves the app.
        session.signIn(token, { deviceId: user.device?.id, deviceSecret, locator, user });
        navigation.replace({ screen: "home" });
      } catch (cause: unknown) {
        setRefusalText(fieldProblemText(t, cause, registerWords(t)));
        setFailure({ fields: failedFields(cause, registerWords(t)) });
      }
    });
  };
  return { submit, refusalText, failure, isBusy: registering.isBusy };
}
