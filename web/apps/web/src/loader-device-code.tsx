// SPDX-License-Identifier: MPL-2.0

/**
 * A device that knows no core signs in by a code from the discovery's service (D293 §2): a
 * television at the loader's origin shows the code and a QR code of the link that activates it,
 * carrying its key's hash (D321). Scanned, the person's phone activates it with one tap, and no check
 * code is shown. Typed under Activate a device, the page is told the core's nonce, reveals the one it
 * committed to, and both show the check code made of its key and the two nonces. Once the person says
 * yes, this page opens what the core sealed to its key and goes on to the core's client origin as a
 * realm sign-in does, with the hand-off's code. Nothing the service passes on is readable to it.
 */

import { useRef, type JSX } from "react";
import { useTranslation } from "react-i18next";

import "./code-sign-in.css";
import { CredentialsForm } from "./credentials-form.tsx";
import { QrCode } from "./qr-code.tsx";
import { StatusNote } from "./status-note.tsx";
import {
  useDeviceCodeShown,
  useFocusedAsDrawn,
  type DeviceCodeParts,
  type Shown,
} from "./device-code-run.ts";

/**
 * The page a television signs in on by a code: the code, then the check code to compare, and back
 * to the realm sign-in.
 */
export function DeviceCodeSignIn(props: {
  readonly parts: DeviceCodeParts;
  readonly onBack: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const shown = useDeviceCodeShown(props.parts);
  return (
    <CredentialsForm heading={t("loader.code.heading")} onSubmit={props.onBack}>
      <CodeView shown={shown} />
      <button type="submit">{t("loader.code.back")}</button>
    </CredentialsForm>
  );
}

/** The code while no one has entered it, then the check code, or what happened. */
function CodeView(props: { readonly shown: Shown }): JSX.Element | null {
  const { t } = useTranslation();
  const { shown } = props;
  switch (shown.kind) {
    case "asking":
      return null;
    case "failed":
      return <StatusNote told={{ kind: "problem", text: t("loader.code.failed") }} />;
    case "signingIn":
      return <p>{t("loader.code.signingIn")}</p>;
    case "refused":
      return <p>{t("loader.code.refused")}</p>;
    case "confirm":
      return <Confirm shown={shown} />;
    case "scanned":
      return (
        <>
          <p>{t("loader.code.enteredBy", { household: shown.household })}</p>
          <p>{t("loader.code.scannedExplain")}</p>
        </>
      );
    case "check":
      return (
        <>
          <p>{t("loader.code.enteredBy", { household: shown.household })}</p>
          <p>{t("loader.code.checkExplain")}</p>
          <output className="code-sign-in__code" aria-label={t("loader.code.checkCode")}>
            {shown.checkCode}
          </output>
        </>
      );
    case "code":
      return (
        <>
          {shown.isRenewed ? <p>{t("loader.code.renewed")}</p> : null}
          <p>{t("loader.code.scan")}</p>
          <QrCode text={shown.link} label={t("loader.code.qr")} />
          <p>{t("loader.code.explain")}</p>
          <output className="code-sign-in__code" aria-label={t("loader.code.code")}>
            {shown.code}
          </output>
        </>
      );
  }
}

/** The question before the TV goes on: this household, as this person? No has the focus. */
function Confirm(props: { readonly shown: Extract<Shown, { kind: "confirm" }> }): JSX.Element {
  const { t } = useTranslation();
  const { shown } = props;
  const notMineRef = useRef<HTMLButtonElement>(null);
  useFocusedAsDrawn(notMineRef);
  return (
    <fieldset className="loader-code__confirm">
      <legend>
        {shown.person === ""
          ? t("loader.code.confirm", { household: shown.household })
          : t("loader.code.confirmAs", { household: shown.household, person: shown.person })}
      </legend>
      <button
        ref={notMineRef}
        type="button"
        onClick={() => {
          shown.onAnswer(false);
        }}
      >
        {t("loader.code.notMine")}
      </button>
      <button
        type="button"
        onClick={() => {
          shown.onAnswer(true);
        }}
      >
        {t("loader.code.join")}
      </button>
    </fieldset>
  );
}

/** The code page's parts and link, for the files that took them from here (device-code-run.ts). */
export { activateLink, type DeviceCodeParts } from "./device-code-run.ts";
