// SPDX-License-Identifier: MPL-2.0

import "./people-words.ts";

import type { TFunction } from "i18next";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { CredentialsForm } from "./credentials-form.tsx";
import { TextField } from "./field.tsx";
import { missingText, useFormFields, type FieldProblem, type FieldState } from "./form-fields.ts";
import { PasswordField } from "./password-field.tsx";
import { failedFields, fieldProblemText, type FormWords } from "./problem.ts";
import { preloadRestore, RestoreBackup } from "./restore-code.tsx";
import { LaterScreen } from "./screen-load.tsx";
import { useLinkedCode } from "./set-up-link.ts";
import { useServices } from "./services.ts";
import { useSigningIn } from "./signing-in.ts";
import { SubmitButton } from "./submit-button.tsx";
import { useRequest } from "./use-request.ts";
import { StatusNote } from "./status-note.tsx";

/**
 * Setting up a server no one can sign in to yet: the one-time setup code it printed, and the first
 * admin's name and password, which then sign this device in (cut-a §5.2's `POST /setup`; A29, A31).
 * The sign-in screen opens it when the server answers that it needs setting up. While the server
 * knows no address in the house, it offers its guess to confirm or correct; empty leaves it to be
 * learned from the first page opened at it (D452 §4). The link the server prints carries the code after
 * a # (D527 §1.2): the page fills it in, so a person types only a name and a password, and takes the
 * # out of the address at once, so the code is not left in the address bar or the history.
 *
 * Restore from a backup, beside it (file-picker.md §9.4, D864 §4), takes the setup code alone: it is
 * checked by the new server before the picker opens, a wrong one said at its field, and then the
 * admin's restore runs by the setup's calls, with no own password to ask.
 */
export function SetUp(props: {
  readonly onBack: () => void;
  readonly offeredAddressAtHome?: string;
  /** Whether the code is in the core's log alone, with no file of it to open: Windows (D594). */
  readonly isCodeInLogAlone?: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const { navigation } = useServices();
  const { setUp, signIn } = useSigningIn();
  const linkedCode = useLinkedCode();
  const [setupCode, setSetupCode] = useState(linkedCode ?? "");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const isAskingAddress = (props.offeredAddressAtHome ?? "") !== "";
  const [addressAtHome, setAddressAtHome] = useState(props.offeredAddressAtHome ?? "");
  const isCodeInLog = props.isCodeInLogAlone === true;
  const { isBusy, problem, failure, runRequest } = useSetUpRequest(isCodeInLog);
  const fields = useFormFields(failure, failedFields(failure, setUpWords(t, isCodeInLog)));
  const field = (key: string, value: string, onChange: (value: string) => void): Field => ({
    ...fields.fieldOf(`body.${key}`),
    value,
    onChange: fields.editing(`body.${key}`, onChange),
  });
  const { code: restoringCode, restore, stop } = useRestoreByCode(setupCode, fields, runRequest);
  const submit = (): void => {
    if (!fields.check(missingOf(t, { setupCode, name, password }))) {
      return;
    }
    runRequest(async (idempotencyKey) => {
      await setUp(
        { setupCode, name, password, ...(isAskingAddress ? { addressAtHome } : {}) },
        idempotencyKey,
      );
      await signIn({ name, password }, idempotencyKey);
      // The first admin's first pages: libraries, then posters, then discovery (D527 §3).
      navigation.replace({ screen: "welcome" });
    });
  };
  const form = (
    <CredentialsForm heading={t("setUp.heading")} onSubmit={submit}>
      <SetUpExplanation isLinked={linkedCode !== undefined} isCodeInLog={isCodeInLog} />
      <CodeAndAdmin
        setupCode={field("setupCode", setupCode, setSetupCode)}
        name={field("name", name, setName)}
        password={field("password", password, setPassword)}
      />
      {isAskingAddress ? (
        <AddressAtHomeField {...field("addressAtHome", addressAtHome, setAddressAtHome)} />
      ) : null}
      {problem === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: problem, id: fields.problemId }} />
      )}
      <SetUpActions isBusy={isBusy} onRestore={restore} onBack={props.onBack} />
    </CredentialsForm>
  );
  return (
    <>
      {form}
      <SetupRestore setupCode={restoringCode} onClose={stop} />
    </>
  );
}

/**
 * Restore from a backup's press: the setup code alone said at its field where it is empty, then
 * checked by the new server; the code the restore runs under once it is right (file-picker.md §9.4).
 */
function useRestoreByCode(
  setupCode: string,
  fields: ReturnType<typeof useFormFields>,
  runRequest: ReturnType<typeof useRequest>["runRequest"],
): { readonly code: string | undefined; readonly restore: () => void; readonly stop: () => void } {
  const { t } = useTranslation();
  const { checkRestoreCode } = useSigningIn();
  const [code, setCode] = useState<string>();
  return {
    code,
    restore: () => {
      if (!fields.check([codeMissing(t, setupCode)])) {
        return;
      }
      runRequest(async () => {
        await checkRestoreCode(setupCode);
        setCode(setupCode);
      });
    },
    stop: () => {
      setCode(undefined);
    },
  };
}

/** The setup page's buttons: Create the admin, Restore from a backup… beside it, and Back. */
function SetUpActions(props: {
  readonly isBusy: boolean;
  readonly onRestore: () => void;
  readonly onBack: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <>
      <SubmitButton label={t("setUp.submit")} isBusy={props.isBusy} />
      <button
        type="button"
        onPointerEnter={preloadRestoreAhead}
        onFocus={preloadRestoreAhead}
        onClick={props.onRestore}
      >
        {t("setUp.restore")}
      </button>
      <button type="button" onClick={props.onBack}>
        {t("setUp.back")}
      </button>
    </>
  );
}

/** Loads the restore's code as its button is pointed at or focused, as Updates and backups does. */
function preloadRestoreAhead(): void {
  void preloadRestore();
}

/**
 * A new server restored from a backup (file-picker.md §9.4, D864 §4): the admin's picker, question
 * and wait, by the setup's calls under the code checked, outside the setup form, as the question
 * holds a form of its own. Nothing until the code is checked.
 */
function SetupRestore(props: {
  readonly setupCode: string | undefined;
  readonly onClose: () => void;
}): JSX.Element | null {
  if (props.setupCode === undefined) {
    return null;
  }
  return (
    <LaterScreen resetKey="restore">
      <RestoreBackup setupCode={props.setupCode} onClose={props.onClose} />
    </LaterScreen>
  );
}

/**
 * What the setup page says first: where the code is, the core's log alone on Windows (D594), or that
 * the link the server printed filled it in.
 */
function SetUpExplanation(props: {
  readonly isLinked: boolean;
  readonly isCodeInLog: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const explanation = props.isCodeInLog ? "setUp.explainInLog" : "setUp.explain";
  return (
    <p>
      <output>{t(props.isLinked ? "setUp.explainLinked" : explanation)}</output>
    </p>
  );
}

/** The setup code, said at its field where it is left empty: all a restore from a backup asks here. */
function codeMissing(t: TFunction, setupCode: string): FieldProblem {
  return ["body.setupCode", missingText(t, t("setUp.code"), setupCode)];
}

/** What a setup sent now would lack: each field it needs left empty, to be said at that field. */
function missingOf(
  t: TFunction,
  typed: { readonly setupCode: string; readonly name: string; readonly password: string },
): readonly FieldProblem[] {
  return [
    codeMissing(t, typed.setupCode),
    ["body.name", missingText(t, t("signIn.name"), typed.name)],
    ["body.password", missingText(t, t("signIn.password"), typed.password)],
  ];
}

/** A field's value, its change handler, and where it stands: its id, its error and its mark. */
interface Field extends FieldState {
  readonly value: string;
  readonly onChange: (value: string) => void;
}

/** The setup code the server printed, and the first admin's name and password. */
function CodeAndAdmin(props: {
  readonly setupCode: Field;
  readonly name: Field;
  readonly password: Field;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <>
      <TextField
        label={t("setUp.code")}
        name="setupCode"
        autoComplete="one-time-code"
        {...props.setupCode}
      />
      <TextField
        label={t("signIn.name")}
        hint={t("setUp.adminIsOwn")}
        name="name"
        autoComplete="username"
        {...props.name}
      />
      <PasswordField label={t("signIn.password")} autoComplete="new-password" {...props.password} />
    </>
  );
}

/** How a refused setup is told: its fields, and a wrong code (forbidden) about the code's. */
function setUpWords(t: TFunction, isCodeInLogAlone: boolean): FormWords {
  return {
    fields: {
      "body.setupCode": t("setUp.code"),
      "body.name": t("signIn.name"),
      "body.password": t("signIn.password"),
      "body.addressAtHome": t("setUp.addressAtHome"),
    },
    overrides: {
      forbidden: t(isCodeInLogAlone ? "setUp.wrongCodeInLog" : "setUp.wrongCode"),
      conflict: t("setUp.alreadySetUp"),
    },
    codeFields: { forbidden: ["body.setupCode"] },
  };
}

/** The setup request, its refusals in words naming the field or saying what went wrong. */
function useSetUpRequest(isCodeInLogAlone: boolean): ReturnType<typeof useRequest> {
  const { t } = useTranslation();
  return useRequest((cause) => fieldProblemText(t, cause, setUpWords(t, isCodeInLogAlone)));
}

/**
 * The server's address in the house, its guess filled in to confirm or correct (D452 §4); left
 * empty, it is learned from the first page opened at it.
 */
function AddressAtHomeField(props: Field): JSX.Element {
  const { t } = useTranslation();
  return (
    <TextField
      {...props}
      label={t("setUp.addressAtHome")}
      hint={t("setUp.addressAtHomeHint")}
      name="addressAtHome"
      inputMode="decimal"
      isOptional
    />
  );
}
