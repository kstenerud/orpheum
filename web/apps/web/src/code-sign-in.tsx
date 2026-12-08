// SPDX-License-Identifier: MPL-2.0

import "./code-sign-in.css";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { usePairingShown, type PairingShown } from "./pairing.ts";
import { CredentialsForm } from "./credentials-form.tsx";
import type { Poller } from "./polling.ts";
import { problemText } from "./problem.ts";
import { StatusNote } from "./status-note.tsx";

/**
 * Signs this device in by a code it shows (D288): a person signed in on another device enters it
 * under Activate a device, both devices then show a check code, and once the person confirms they
 * match, this device is signed in as them. A reload in this tab keeps the same code.
 */
export function CodeSignIn(props: {
  readonly onBack: () => void;
  /** How it looks at its pairing again: every 2 s, unless a test runs it by hand. */
  readonly poller?: Poller;
}): JSX.Element {
  const { t } = useTranslation();
  const shown = usePairingShown(props.poller);
  return (
    <CredentialsForm heading={t("codeSignIn.heading")} onSubmit={props.onBack}>
      {shown.state === "loaded" ? <PairingView shown={shown.value} /> : null}
      {shown.state === "failed" ? (
        <StatusNote told={{ kind: "problem", text: problemText(t, shown.cause) }} />
      ) : null}
      <button type="submit">{t("codeSignIn.back")}</button>
    </CredentialsForm>
  );
}

/** The device's code while no one has entered it, then the check code to compare. */
function PairingView(props: { readonly shown: PairingShown }): JSX.Element | null {
  const { t } = useTranslation();
  const { shown } = props;
  if (shown.kind === "signingIn") {
    return <p>{t("codeSignIn.signingIn")}</p>;
  }
  if (shown.state.state === "checking") {
    return (
      <>
        <p>{t("codeSignIn.checkExplain")}</p>
        <output className="code-sign-in__code" aria-label={t("codeSignIn.checkCode")}>
          {shown.state.checkCode}
        </output>
      </>
    );
  }
  return (
    <>
      {shown.isRenewed ? <p>{t("codeSignIn.renewed")}</p> : null}
      <p>{t("codeSignIn.explain")}</p>
      <output className="code-sign-in__code" aria-label={t("codeSignIn.code")}>
        {shown.pairing.code}
      </output>
    </>
  );
}
