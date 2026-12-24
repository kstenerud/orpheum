// SPDX-License-Identifier: MPL-2.0

import "./system-words.ts";

import type { TFunction } from "i18next";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { dateTimeText } from "./date-time-text.ts";
import { i18n } from "./i18n.ts";
import { useAddressAtHomeSetting, type AddressAtHome } from "./address-at-home.ts";
import { problemText } from "./problem.ts";
import { StatusNote } from "./status-note.tsx";
import { TextField } from "./field.tsx";
import { missingText, useFormFields } from "./form-fields.ts";
import { SubmitButton } from "./submit-button.tsx";

/**
 * The server's address in the house, which devices at home reach it at (D452 §3, §4), at the top of
 * Network (D834 §5): the address, every way it came to be known beside it, and a form for the admin
 * to change it.
 */
export function SystemAddressAtHome(props: {
  readonly addressAtHome: AddressAtHome;
  /** The admin set the address: read the report again. */
  readonly onChanged?: (() => void) | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="system-address-at-home">
      <h2 id="system-address-at-home">{t("system.addressAtHome.heading")}</h2>
      <AddressFacts addressAtHome={props.addressAtHome} />
      <details className="system__fold" open={props.addressAtHome.address === ""}>
        <summary>{t("system.addressAtHome.change")}</summary>
        <AddressForm onChanged={props.onChanged} />
      </details>
    </section>
  );
}

/**
 * The address, or that none is known yet, and how it was known; and, beside a guess a browser at home
 * contradicted by naming an address the server does not hold, that it may be wrong (D588 §2).
 */
function AddressFacts(props: { readonly addressAtHome: AddressAtHome }): JSX.Element {
  const { t } = useTranslation();
  const { address, isGuessDoubted } = props.addressAtHome;
  if (address === "") {
    return <p>{t("system.addressAtHome.none")}</p>;
  }
  return (
    <>
      <p>
        {t("system.addressAtHome.address", { address })}{" "}
        {originText(t, props.addressAtHome, i18n.language)}
      </p>
      {isGuessDoubted ? <p>{t("system.addressAtHome.guessMayBeWrong")}</p> : null}
    </>
  );
}

/** How the address was known, in words: learned from a device, set by an admin, guessed. */
function originText(t: TFunction, known: AddressAtHome, language: string): string {
  const at =
    known.learnedOrSetAtMs === undefined ? "" : dateTimeText(known.learnedOrSetAtMs, language);
  switch (known.origin) {
    case "learned":
      return t("system.addressAtHome.learned", { device: known.learnedFrom ?? "", at });
    case "set":
      return setText(t, known.setByName, at);
    case "guessed":
      return t("system.addressAtHome.guessed");
    case "":
      return "";
  }
}

/** Who set the address and when; a removed admin's name is no longer known. */
function setText(t: TFunction, name: string | undefined, at: string): string {
  return name === undefined || name === ""
    ? t("system.addressAtHome.setByRemoved", { at })
    : t("system.addressAtHome.set", { name, at });
}

/** The admin's form setting the address, saying in plain words why the server refused one. */
function AddressForm(props: { readonly onChanged?: (() => void) | undefined }): JSX.Element {
  const { t } = useTranslation();
  const [address, setAddress] = useState("");
  const {
    isBusy,
    problem,
    setAddress: keepAddress,
  } = useAddressAtHomeSetting((cause) =>
    problemText(t, cause, {
      conflict: t("system.addressAtHome.refusedNotKept"),
      invalidRequest: t("system.addressAtHome.refusedNotPrivate"),
    }),
  );
  const save = (): void => {
    keepAddress(address, () => {
      setAddress("");
      props.onChanged?.();
    });
  };
  const fields = useFormFields(undefined, []);
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (
          fields.check([
            ["address", missingText(t, t("system.addressAtHome.field"), address.trim())],
          ])
        ) {
          save();
        }
      }}
    >
      <TextField
        {...fields.fieldOf("address")}
        label={t("system.addressAtHome.field")}
        inputMode="decimal"
        value={address}
        onChange={fields.editing("address", setAddress)}
      />
      <SubmitButton label={t("system.addressAtHome.save")} isBusy={isBusy} />
      {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
    </form>
  );
}
