// SPDX-License-Identifier: MPL-2.0

import "./what-happened.css";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { CopyButton } from "./copy-button.tsx";

/**
 * The text of what happened, to copy and send, and shown to read: a copy the browser refuses, as
 * one that may not use the clipboard does, still leaves it there to select.
 */
export function CopyWhatHappened(props: {
  readonly text: string | undefined;
  readonly copy: (text: string) => Promise<void>;
}): JSX.Element | null {
  const { t } = useTranslation();
  const { text } = props;
  if (text === undefined) {
    return null;
  }
  return (
    <div className="what-happened">
      <CopyButton
        text={text}
        copy={props.copy}
        className="quiet"
        label={t("whatHappened.copy")}
        copiedNote={t("whatHappened.copied")}
        refusedNote={t("whatHappened.refused")}
      />
      <details>
        <summary>{t("whatHappened.show")}</summary>
        <pre>{text}</pre>
      </details>
    </div>
  );
}
