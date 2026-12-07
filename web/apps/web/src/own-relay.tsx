// SPDX-License-Identifier: MPL-2.0

import "./system-words.ts";

import type { components } from "@orpheum/sdk";
import type { TFunction } from "i18next";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { ConfirmButton } from "./confirm-button.tsx";
import { FingerprintSentence } from "./fingerprint-sentence.tsx";
import { dateTimeText } from "./date-time-text.ts";
import { missingText, TextField, useFormFields, type FormFields } from "./field.tsx";
import { i18n } from "./i18n.ts";
import { idempotent } from "./idempotent.ts";
import {
  ApiProblem,
  dataOrThrow,
  failedFields,
  fieldProblemText,
  throwIfRefused,
  type FormWords,
} from "./problem.ts";
import { useServices } from "./services.tsx";
import { StatusNote } from "./status-note.tsx";
import { SubmitButton } from "./submit-button.tsx";
import { useRequest } from "./use-request.ts";
import { useResource } from "./use-resource.ts";

type OwnRelay = components["schemas"]["OwnRelayBody"];

/**
 * Your own relay, on the Network page (the household relay plan's §5): a relay the household runs
 * on a machine with a public address, which devices away from home are given to reach the server
 * through when no direct way works. The admin pairs it by its address and the code
 * `orpheum relay code` printed on it; the section then says where it is and how its last test went,
 * a failing relay in words, since devices are not given it until it passes. Nothing at all on a
 * server that keeps no own relay.
 */
export function OwnRelaySection(): JSX.Element | null {
  const { api } = useServices();
  const [relay, reload] = useResource(
    "own-relay",
    async (signal) => {
      try {
        return dataOrThrow(await api.GET("/system/own-relay", { signal: signal ?? null }));
      } catch (cause) {
        // A server that keeps no own relay says so with not found: show it no section.
        if (cause instanceof ApiProblem && cause.code === "notFound") {
          return undefined;
        }
        throw cause;
      }
    },
    { isKeptOnReload: true },
  );
  if (relay.state !== "loaded" || relay.value === undefined) {
    return null;
  }
  return <OwnRelayView relay={relay.value} onChanged={reload} />;
}

/** The section for the relay, read: where it stands, the pairing form, and unpairing it. */
function OwnRelayView(props: {
  readonly relay: OwnRelay;
  readonly onChanged: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { api } = useServices();
  const { relay } = props;
  const unpairing = useRequest((cause) => fieldProblemText(t, cause, pairingWords(t)));
  return (
    <section aria-labelledby="own-relay">
      <h2 id="own-relay">{t("system.ownRelay.heading")}</h2>
      <p>{t("system.ownRelay.what")}</p>
      {relay.isPaired ? <Paired relay={relay} /> : <p>{t("system.ownRelay.none")}</p>}
      <PairForm isPaired={relay.isPaired} onChanged={props.onChanged} />
      {relay.isPaired ? (
        <ConfirmButton
          label={t("system.ownRelay.unpair")}
          isDisabled={unpairing.isBusy}
          question={t("system.ownRelay.unpairQuestion")}
          consequence={t("system.ownRelay.unpairConsequence")}
          confirmLabel={t("system.ownRelay.unpairConfirm")}
          onConfirm={() => {
            unpairing.runRequest(async (idempotencyKey) => {
              throwIfRefused(await api.DELETE("/system/own-relay", idempotent(idempotencyKey)));
              props.onChanged();
            });
          }}
        />
      ) : null}
      {unpairing.problem === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: unpairing.problem }} />
      )}
    </section>
  );
}

/** The paired relay: where, its key, and its last test; a failing one said as needing fixing. */
function Paired(props: { readonly relay: OwnRelay }): JSX.Element {
  const { t } = useTranslation();
  const { relay } = props;
  const at = dateTimeText(relay.testedAt, i18n.language);
  return (
    <>
      <p>
        {t("system.ownRelay.paired", {
          address: relay.address,
          at: dateTimeText(relay.pairedAt, i18n.language),
        })}
      </p>
      <p>
        <FingerprintSentence
          i18nKey="system.ownRelay.fingerprint"
          values={{ fingerprint: relay.fingerprint ?? "" }}
        />
      </p>
      {relay.test === "failed" ? (
        <p className="needs-fixing">
          <output>{t("system.ownRelay.failed", { at })}</output>
        </p>
      ) : (
        <p>
          <output>
            {relay.test === "passed"
              ? t("system.ownRelay.passed", { at })
              : t("system.ownRelay.untested")}
          </output>
        </p>
      )}
    </>
  );
}

/** How a refused pairing is told, at the field to mend: a relay not reached is about its address. */
function pairingWords(t: TFunction): FormWords {
  return {
    fields: {
      "body.address": t("system.ownRelay.address"),
      "body.code": t("system.ownRelay.code"),
    },
    overrides: { providerError: t("system.ownRelay.unreached") },
    codeFields: { providerError: ["body.address"] },
  };
}

/** The pairing form: the relay's address and the code it printed, sent by Pair. */
function PairForm(props: {
  readonly isPaired: boolean;
  readonly onChanged: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { api } = useServices();
  const [address, setAddress] = useState("");
  const [code, setCode] = useState("");
  const [isPaired, setIsPaired] = useState(false);
  const { isBusy, problem, failure, runRequest } = useRequest((cause) => refusalText(t, cause));
  const fields = useFormFields(failure, failedFields(failure, pairingWords(t)));
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setIsPaired(false);
        if (
          !fields.check([
            ["body.address", missingText(t, t("system.ownRelay.address"), address.trim())],
            ["body.code", missingText(t, t("system.ownRelay.code"), code.trim())],
          ])
        ) {
          return;
        }
        runRequest(async (idempotencyKey) => {
          dataOrThrow(
            await api.POST("/system/own-relay", {
              body: { address: address.trim(), code: code.trim() },
              ...idempotent(idempotencyKey),
            }),
          );
          setCode("");
          setIsPaired(true);
          props.onChanged();
        });
      }}
    >
      <PairFields
        fields={fields}
        address={address}
        code={code}
        onAddress={setAddress}
        onCode={setCode}
      />
      {problem === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: problem, id: fields.problemId }} />
      )}
      {isPaired && problem === undefined ? (
        <StatusNote told={{ kind: "success", text: t("system.ownRelay.pairedNow") }} />
      ) : null}
      <SubmitButton
        label={props.isPaired ? t("system.ownRelay.pairAgain") : t("system.ownRelay.pair")}
        isBusy={isBusy}
      />
    </form>
  );
}

function PairFields(props: {
  readonly fields: FormFields;
  readonly address: string;
  readonly code: string;
  readonly onAddress: (value: string) => void;
  readonly onCode: (value: string) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { fields } = props;
  return (
    <>
      <TextField
        {...fields.fieldOf("body.address")}
        label={t("system.ownRelay.address")}
        hint={t("system.ownRelay.addressHint")}
        autoComplete="off"
        inputMode="decimal"
        isVerbatim
        value={props.address}
        onChange={fields.editing("body.address", props.onAddress)}
      />
      <TextField
        {...fields.fieldOf("body.code")}
        label={t("system.ownRelay.code")}
        hint={t("system.ownRelay.codeHint")}
        autoComplete="off"
        isVerbatim
        value={props.code}
        onChange={fields.editing("body.code", props.onCode)}
      />
    </>
  );
}

/**
 * Why the relay did not pair, in plain words: by the field the server placed the refusal at, then
 * as any other failure, a relay not reached said as such.
 */
function refusalText(t: TFunction, cause: unknown): string {
  if (failedFields(cause, { fields: { "body.code": "" } }).length > 0) {
    return t("system.ownRelay.refusedCode");
  }
  if (failedFields(cause, { fields: { "body.address": "" } }).length > 0) {
    return t("system.ownRelay.refusedAddress");
  }
  return fieldProblemText(t, cause, pairingWords(t));
}
