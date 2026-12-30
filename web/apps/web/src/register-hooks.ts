// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of register.tsx, kept apart from its view so that another view layer can take them (D895). */

import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { failedFields, fieldProblemText, type FormWords } from "./problem.ts";
import { useServices } from "./services.ts";
import { useSigningIn } from "./signing-in.ts";
import { useRequest } from "./use-request.ts";

/**
 * How a refused registration is told: its fields, a link that does not work (notFound, D778 §3),
 * which is about no field, and a name taken (conflict), which is about the name.
 */
function registerWords(t: TFunction): FormWords {
  return {
    fields: { "body.password": t("register.password"), "body.name": t("register.name") },
    overrides: { notFound: t("discovery.notFound.text"), conflict: t("register.nameTaken") },
    codeFields: { conflict: ["body.name"] },
  };
}

/** Sending the registration, and why it did not go through. */
export function useRegistration(secret: string): {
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
  const { navigation } = useServices();
  const signingIn = useSigningIn();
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
        await signingIn.register(
          name === undefined ? { secret, password } : { secret, name, password },
          idempotencyKey,
        );
        // The secret rode in the fragment so no request carried it (D218 §1, the one exception
        // to D154's rule). It is spent now, and Films takes its page's place, so it stays in
        // neither the address nor the history, and Back leaves the app.
        navigation.replace({ screen: "home" });
      } catch (cause: unknown) {
        setRefusalText(fieldProblemText(t, cause, registerWords(t)));
        setFailure({ fields: failedFields(cause, registerWords(t)) });
      }
    });
  };
  return { submit, refusalText, failure, isBusy: registering.isBusy };
}
