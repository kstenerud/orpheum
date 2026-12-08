// SPDX-License-Identifier: MPL-2.0

// The identity a discovery not the suggested one shows, confirmed before connecting to it (D393 §4);
// the connecting itself is discovery-connecting.ts's.

import "./system-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { typedName, type ToConfirm } from "./discovery-connecting.ts";

/**
 * The identity a discovery's issuer showed, for the admin to compare with what its operator shows,
 * and connecting to it only when they confirm.
 */
export function ConfirmIdentity(props: {
  readonly toConfirm: ToConfirm;
  readonly isBusy: boolean;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { toConfirm } = props;
  return (
    <>
      <p>
        {t("system.discovery.compareIdentity", {
          name: toConfirm.name,
          issuer: typedName(toConfirm.asked.issuer),
        })}
      </p>
      <p>
        <code>{toConfirm.identity}</code>
      </p>
      <button type="button" disabled={props.isBusy} onClick={props.onConfirm}>
        {t("system.discovery.identityMatches")}
      </button>{" "}
      <button type="button" disabled={props.isBusy} onClick={props.onCancel}>
        {t("system.discovery.identityCancel")}
      </button>
    </>
  );
}
