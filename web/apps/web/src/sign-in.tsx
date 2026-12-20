// SPDX-License-Identifier: MPL-2.0

import type { TFunction } from "i18next";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { ApiProblem } from "@orpheum/sdk/problem";

import { CodeSignIn } from "./code-sign-in.tsx";
import { CredentialsForm } from "./credentials-form.tsx";
import { TextField } from "./field.tsx";
import { missingText, useFormFields } from "./form-fields.ts";
import { PasswordField } from "./password-field.tsx";
import { failedFields, fieldProblemText, signedOutText, type FormWords } from "./problem.ts";
import { useServices } from "./services.ts";
import { SetUp } from "./set-up.tsx";
import { useSetupNeeded, useSigningIn } from "./signing-in.ts";
import { SubmitButton } from "./submit-button.tsx";
import { useRequest } from "./use-request.ts";
import { StatusNote } from "./status-note.tsx";

/** Why the last session ended, when the server ended it; nothing otherwise. */
export function SessionEndedNotice(props: {
  readonly reason: string | undefined;
}): JSX.Element | null {
  const { t } = useTranslation();
  if (props.reason === undefined) {
    return null;
  }
  return (
    <StatusNote
      told={{ kind: "problem", text: signedOutText(t, props.reason), isFromBefore: true }}
    />
  );
}

/**
 * How a refused sign-in is told: its fields, its codes in its own words, and a wrong name or
 * password marking both, since the server does not say which; after a name with an "@", that the
 * server asks for its own username, not an email address (D738 §4).
 */
function signInWords(t: TFunction, name: string): FormWords {
  return {
    fields: { "body.name": t("signIn.name"), "body.password": t("signIn.password") },
    overrides: {
      authRequired: name.includes("@") ? t("signIn.wrongEmail") : t("signIn.wrongNameOrPassword"),
      rateLimited: t("signIn.tooManyAttempts"),
      setupRequired: t("signIn.noAdminYet"),
    },
    codeFields: { authRequired: ["body.name", "body.password"] },
  };
}

/** The sign-in form, as it shows: what was typed, whether it is sending, and what went wrong. */
export function SignInForm(props: {
  readonly name: string;
  readonly password: string;
  readonly isSending: boolean;
  /** What went wrong with the last attempt, in the person's words. */
  readonly problem: string | undefined;
  /** What the last attempt failed with, which marks the fields it is about. */
  readonly failure?: unknown;
  /** Why the last session ended, when the server ended it: said first, so the person knows. */
  readonly lastEndReason?: string | undefined;
  readonly onNameChange: (name: string) => void;
  readonly onPasswordChange: (password: string) => void;
  readonly onSubmit: () => void;
  readonly onUseCode: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const fields = useFormFields(
    props.failure,
    failedFields(props.failure, signInWords(t, props.name)),
  );
  return (
    <CredentialsForm
      heading={t("signIn.heading")}
      onSubmit={() => {
        if (
          fields.check([
            ["body.name", missingText(t, t("signIn.name"), props.name)],
            ["body.password", missingText(t, t("signIn.password"), props.password)],
          ])
        ) {
          props.onSubmit();
        }
      }}
    >
      <SessionEndedNotice reason={props.lastEndReason} />
      <TextField
        {...fields.fieldOf("body.name")}
        label={t("signIn.name")}
        name="name"
        autoComplete="username"
        value={props.name}
        onChange={fields.editing("body.name", props.onNameChange)}
      />
      <PasswordField
        {...fields.fieldOf("body.password")}
        label={t("signIn.password")}
        value={props.password}
        onChange={fields.editing("body.password", props.onPasswordChange)}
        autoComplete="current-password"
      />
      {props.problem === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: props.problem, id: fields.problemId }} />
      )}
      <SubmitButton label={t("signIn.submit")} isBusy={props.isSending} />
      <button type="button" onClick={props.onUseCode}>
        {t("signIn.useCode")}
      </button>
    </CredentialsForm>
  );
}

/** Whether a sign-in went no further because the server needs setting up; other failures are thrown. */
async function needsSetUp(signingIn: Promise<void>): Promise<boolean> {
  try {
    await signingIn;
    return false;
  } catch (cause) {
    if (cause instanceof ApiProblem && cause.code === "setupRequired") {
      return true;
    }
    throw cause;
  }
}

/**
 * Signs in, or sets up a server no one can sign in to yet: the server is asked first, so a new one
 * opens on setting up rather than on a sign-in that cannot work (A31).
 */
export function SignIn(): JSX.Element {
  const setup = useSetupNeeded();
  const isRequired = setup.state === "loaded" && setup.value.isRequired;
  // The address at home to offer: none when it is known, which then needs no asking (D452 §4).
  const offered =
    setup.state === "loaded" && !setup.value.isAddressAtHomeKnown ? setup.value.addressAtHome : "";
  // Keyed by the answer, so a server that turns out to need setting up opens on it.
  return (
    <SignInScreen
      key={String(isRequired)}
      showsSetUpFirst={isRequired}
      offeredAddressAtHome={offered}
      isCodeInLogAlone={setup.state === "loaded" && setup.value.isSetupCodeInLogAlone}
    />
  );
}

/** The sign-in form, sent to the server, and the session kept on success; or setting up, or a code. */
function SignInScreen(props: {
  readonly showsSetUpFirst: boolean;
  readonly offeredAddressAtHome: string;
  readonly isCodeInLogAlone: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const { session } = useServices();
  const { signIn } = useSigningIn();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const {
    isBusy: isSending,
    problem,
    failure,
    runRequest,
  } = useRequest((cause) => fieldProblemText(t, cause, signInWords(t, name)));
  const [isUsingCode, setIsUsingCode] = useState(false);
  // A server no one can sign in to yet is set up here, rather than by a request typed by hand (A31).
  const [isSettingUp, setIsSettingUp] = useState(props.showsSetUpFirst);
  if (isUsingCode || isSettingUp) {
    const back = (): void => {
      setIsUsingCode(false);
      setIsSettingUp(false);
    };
    return isSettingUp ? (
      <SetUp
        onBack={back}
        offeredAddressAtHome={props.offeredAddressAtHome}
        isCodeInLogAlone={props.isCodeInLogAlone}
      />
    ) : (
      <CodeSignIn onBack={back} />
    );
  }
  const submit = (): void => {
    runRequest(async (idempotencyKey) => {
      if (await needsSetUp(signIn({ name, password }, idempotencyKey))) {
        setIsSettingUp(true);
      }
    });
  };
  return (
    <SignInForm
      name={name}
      password={password}
      isSending={isSending}
      problem={problem}
      failure={failure}
      onNameChange={setName}
      onPasswordChange={setPassword}
      onSubmit={submit}
      lastEndReason={session.lastEndReason()}
      onUseCode={() => {
        setIsUsingCode(true);
      }}
    />
  );
}
