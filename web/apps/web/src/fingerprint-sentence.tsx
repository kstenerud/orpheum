// SPDX-License-Identifier: MPL-2.0

import type { JSX } from "react";
import { Trans, useTranslation } from "react-i18next";

/**
 * A sentence of the catalogue that shows a key's fingerprint, or an identity made of one, inside the
 * words' `<code>`, so it is drawn in monospace, to compare by eye a character at a time (the owner,
 * 2026-12-07).
 */
export function FingerprintSentence(props: {
  readonly i18nKey: string;
  readonly values: Readonly<Record<string, string>>;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <Trans
      t={t}
      i18nKey={props.i18nKey}
      values={props.values}
      components={{ code: <code>{null}</code> }}
    />
  );
}
