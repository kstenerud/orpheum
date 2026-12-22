// SPDX-License-Identifier: MPL-2.0

import "./share.css";

import type { components } from "@orpheum/sdk/gen/api";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { CopyButton } from "./copy-button.tsx";
import { dateTimeText } from "./date-time-text.ts";

/**
 * A registration invitation to pass on: selectable to copy, with Copy, and when it stops working. A
 * copy the browser refuses, as one that may not use the clipboard does, says so, the link still there
 * to select. A Watch Together link has its own (together-link.tsx, D740's slice 5).
 */
export function Share(props: {
  readonly text: string;
  /** What was issued, with its expiry. */
  readonly invitation: components["schemas"]["IssuedSecretBody"];
}): JSX.Element {
  const { t, i18n } = useTranslation();
  return (
    <div className="share">
      <output className="share__link">{props.text}</output>
      <p>
        {t("share.link", {
          expires: dateTimeText(props.invitation.expiresAtMs, i18n.language),
        })}
      </p>
      <p>
        <CopyButton
          text={props.text}
          label={t("share.copy")}
          copiedNote={t("share.copied")}
          refusedNote={t("share.copyRefused")}
          isNoteSpaced
        />
      </p>
    </div>
  );
}
