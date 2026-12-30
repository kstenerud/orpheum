// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of set-up.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./people-words.ts";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { useFormFields } from "./form-fields.ts";
import { missingText, type FieldProblem } from "./form-fields.ts";
import { fieldProblemText, type FormWords } from "./problem.ts";
import { useSigningIn } from "./signing-in.ts";
import { useRequest } from "./use-request.ts";

/**
 * Restore from a backup's press: the setup code alone said at its field where it is empty, then
 * checked by the new server; the code the restore runs under once it is right (file-picker.md §9.4).
 */
export function useRestoreByCode(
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

/** The setup code, said at its field where it is left empty: all a restore from a backup asks here. */
export function codeMissing(t: TFunction, setupCode: string): FieldProblem {
  return ["body.setupCode", missingText(t, t("setUp.code"), setupCode)];
}

/** How a refused setup is told: its fields, and a wrong code (forbidden) about the code's. */
export function setUpWords(t: TFunction, isCodeInLogAlone: boolean): FormWords {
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
export function useSetUpRequest(isCodeInLogAlone: boolean): ReturnType<typeof useRequest> {
  const { t } = useTranslation();
  return useRequest((cause) => fieldProblemText(t, cause, setUpWords(t, isCodeInLogAlone)));
}
