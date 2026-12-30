// SPDX-License-Identifier: MPL-2.0

// Network's Connect (D527 §2.3, D528 §1): one button that links the server to an account at
// the discovery, by the account page the core answers, which says itself that the server is linked
// (D528 §2).

import "./system-words.ts";

import type { components } from "@orpheum/sdk/gen/api";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { typedName } from "./discovery-connecting.ts";
import { ConfirmIdentity } from "./system-discovery-connecting.tsx";
import { StatusNote } from "./status-note.tsx";
import { TextField } from "./field.tsx";
import { missingText, useFormFields } from "./form-fields.ts";
import { PasswordField } from "./password-field.tsx";
import { SubmitButton } from "./submit-button.tsx";
import type { Linking } from "./system-discovery-connect-hooks.ts";

type Standing = components["schemas"]["DiscoveryStatusBody"];

/**
 * Connect, at the discovery part's top (D527 §2.1, §2.3): what a discovery is, beneath its own
 * heading and not the address at home's above it; where the server stands with its discovery, linked to an account or not, and until it is the discovery to link it at, the core's
 * suggestion to begin with, and Connect.
 */
export function ConnectSection(props: {
  readonly standing: Standing;
  readonly linking: Linking;
}): JSX.Element {
  const { t } = useTranslation();
  const { standing, linking } = props;
  return (
    <section aria-labelledby="system-discovery-connect">
      <h2 id="system-discovery-connect">{t("system.discovery.connectHeading")}</h2>
      <p>{t("system.discovery.what")}</p>
      {standing.issuer === "" ? (
        <p>{t("system.discovery.notLinked")}</p>
      ) : (
        <p>
          {standing.isSuggested
            ? t("system.discovery.atService", { issuer: standing.issuer })
            : t("system.discovery.at", { name: standing.name ?? "", issuer: standing.issuer })}
        </p>
      )}
      {standing.state === undefined ? null : <p>{t(`system.discovery.state.${standing.state}`)}</p>}
      {standing.account === undefined ? null : (
        <p>{t("system.discovery.account", { account: standing.account })}</p>
      )}
      {isLinkable(standing) ? (
        <>
          <NeedsInvitation />
          {linking.toConfirm === undefined ? (
            <LinkForm standing={standing} linking={linking} />
          ) : (
            <ConfirmIdentity
              toConfirm={linking.toConfirm}
              isBusy={linking.isBusy}
              onConfirm={linking.confirm}
              onCancel={linking.cancel}
            />
          )}
          {linking.problem === undefined ? null : (
            <StatusNote told={{ kind: "problem", text: linking.problem }} />
          )}
          <p>{t("system.discovery.connectHint")}</p>
        </>
      ) : null}
    </section>
  );
}

/** Whether the server is yet to be linked to an account: connected to no discovery, or waiting. */
function isLinkable(standing: Standing): boolean {
  return standing.issuer === "" || standing.state === undefined || standing.state === "pending";
}

/**
 * Connect's form: the discovery's name, as a person types it, the suggested one to begin with, while
 * the core is connected to none; the admin's password once the core asked for it; and Connect.
 */
function LinkForm(props: { readonly standing: Standing; readonly linking: Linking }): JSX.Element {
  const { t } = useTranslation();
  const { standing, linking } = props;
  const suggested = standing.suggestedIssuer ?? "";
  const isConnected = standing.issuer !== "";
  const [issuer, setIssuer] = useState(() => typedName(suggested));
  const [password, setPassword] = useState("");
  const fields = useFormFields(undefined, []);
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (
          fields.check([
            [
              "issuer",
              isConnected ? undefined : missingText(t, t("system.discovery.issuer"), issuer.trim()),
            ],
            [
              "password",
              linking.isPasswordAsked
                ? missingText(t, t("system.discovery.yourPassword"), password)
                : undefined,
            ],
          ])
        ) {
          linking.connect({ issuer: isConnected ? "" : issuer.trim(), password, suggested });
        }
      }}
    >
      {isConnected ? null : (
        <TextField
          {...fields.fieldOf("issuer")}
          label={t("system.discovery.issuer")}
          autoComplete="off"
          isVerbatim
          value={issuer}
          onChange={fields.editing("issuer", setIssuer)}
        />
      )}
      {linking.isPasswordAsked ? (
        <PasswordField
          {...fields.fieldOf("password")}
          label={t("system.discovery.yourPassword")}
          autoComplete="current-password"
          value={password}
          onChange={fields.editing("password", setPassword)}
        />
      ) : null}
      <SubmitButton label={t("system.discovery.connect")} isBusy={linking.isBusy} />
    </form>
  );
}

/**
 * That remote access needs an account made from an invitation, and whom to ask for one, until the
 * server is claimed: the first beta tester never claimed his, and nothing here said a step was left
 * or that it starts with an invitation (the install report, 2026-11-19).
 */
function NeedsInvitation(): JSX.Element {
  const { t } = useTranslation();
  return <p>{t("system.discovery.invitation")}</p>;
}
