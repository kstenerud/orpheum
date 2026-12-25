// SPDX-License-Identifier: MPL-2.0

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { useKeysHeard } from "./key-listening.ts";

/**
 * The Debug drawer's Keys heard (the owner, 2026-12-25): the latest keys the page heard, newest
 * first, each with its key, code and key code, whether the app acted on it, left it to the browser or
 * had it stopped on its way, and where focus was before and after; and whether the page has the keys
 * now. It tells a browser that never hands the page a key from one whose keys the app drops, as TV
 * Bro's Direct navigation on the TCL left unclear.
 */
export function KeysHeard(): JSX.Element {
  const { t } = useTranslation();
  const { heard, hasTheKeys } = useKeysHeard();
  return (
    <section aria-labelledby="keys-heard-heading">
      <h3 id="keys-heard-heading">{t("debugTools.keysHeard")}</h3>
      <p>{t(hasTheKeys ? "debugTools.hasTheKeys" : "debugTools.lacksTheKeys")}</p>
      {heard.length === 0 ? (
        <p>{t("debugTools.noKeysHeard")}</p>
      ) : (
        <ol className="keys-heard">
          {heard.map((each) => (
            <li key={each.number}>
              {t("debugTools.keyHeard", {
                key: each.key,
                code: each.code,
                keyCode: each.keyCode,
                outcome: t(`debugTools.keyOutcome.${each.outcome}`),
                before: each.focusBefore,
                after: each.focusAfter,
              })}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
