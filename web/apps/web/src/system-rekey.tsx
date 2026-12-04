// SPDX-License-Identifier: MPL-2.0

import "./system-words.ts";

import { ApiProblem } from "@orpheum/sdk";
import type { TFunction } from "i18next";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { ConfirmButton } from "./confirm-button.tsx";
import { idempotent } from "./idempotent.ts";
import { problemText, throwIfRefused } from "./problem.ts";
import { useServices } from "./services.tsx";
import { StatusNote } from "./status-note.tsx";
import { useRequest } from "./use-request.ts";

/**
 * The admin's change of the server's identity key (D617, D618 §1): its button, what it does under
 * it, and the confirm, which says it cannot be undone. A change that did not complete says which way
 * it ended, the old key kept each time. Done, the page reads where the server stands again, its new
 * fingerprint among it.
 */
export function ChangeKey(props: { readonly onChanged: () => void }): JSX.Element {
  const { t } = useTranslation();
  const { api } = useServices();
  const changing = useRequest((cause) => rekeyProblemText(t, cause));
  const change = (): void => {
    changing.runRequest(async (idempotencyKey) => {
      throwIfRefused(await api.POST("/system/discovery/rekey", idempotent(idempotencyKey)));
      props.onChanged();
    });
  };
  return (
    <>
      <ConfirmButton
        label={t("system.discovery.rekey.button")}
        question={t("system.discovery.rekey.question")}
        consequence={t("system.discovery.rekey.consequence")}
        confirmLabel={t("system.discovery.rekey.confirm")}
        isDisabled={changing.isBusy}
        onConfirm={change}
      />
      <p>{t("system.discovery.rekey.what")}</p>
      {changing.problem === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: changing.problem }} />
      )}
    </>
  );
}

/**
 * Why a change of key did not complete, in the approved words (D618 §1): a discovery that does not
 * take one, one that refused it, and the discovery's failure otherwise. A failure of this server or
 * the network is problemText's.
 */
export function rekeyProblemText(t: TFunction, cause: unknown): string {
  if (!(cause instanceof ApiProblem)) {
    return problemText(t, cause);
  }
  const detail = cause.withCode("providerError")?.detail;
  if (detail === undefined) {
    return problemText(t, cause);
  }
  const { reason } = detail;
  return reason === "notSupported" || reason === "refused"
    ? t(`system.discovery.rekey.${reason}`)
    : t("system.discovery.rekey.unreached");
}
