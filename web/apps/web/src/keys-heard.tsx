// SPDX-License-Identifier: MPL-2.0

import type { JSX } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import { useKeysHeard } from "./key-listening.ts";
import { usePadsHeard, type HeardPadInput } from "./pads-heard.ts";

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

/** One controller input's line: its button, its stick's direction or its axis's lean. */
function padInputLine(t: TFunction, input: HeardPadInput): string {
  switch (input.kind) {
    case "button":
      return t("debugTools.padButton", { index: input.index, button: input.button });
    case "stick":
      return t("debugTools.padStick", { index: input.index, direction: input.direction });
    case "axis":
      return t("debugTools.padAxis", { index: input.index, axis: input.axis, value: input.value });
  }
}

/**
 * The Debug drawer's Controllers seen (the owner, 2026-12-25): each controller the page's Gamepad
 * API gives, with its name, mapping, axes and the buttons it holds now, and its latest inputs,
 * newest first. It tells a remote whose arrows reach the page as a controller's buttons, as
 * Chromium on Android makes of some (pads-heard.ts), from one whose arrows reach nothing.
 */
export function ControllersSeen(): JSX.Element {
  const { t } = useTranslation();
  const { seen, heard } = usePadsHeard();
  return (
    <section aria-labelledby="controllers-seen-heading">
      <h3 id="controllers-seen-heading">{t("debugTools.controllersSeen")}</h3>
      {seen.length === 0 ? (
        <p>{t("debugTools.noControllerSeen")}</p>
      ) : (
        <ul className="controllers-seen">
          {seen.map((pad) => (
            <li key={pad.index}>
              {t("debugTools.controllerSeen", {
                index: pad.index,
                id: pad.id,
                mapping: pad.mapping === "" ? t("debugTools.noMapping") : pad.mapping,
                axes: pad.axes,
                held: pad.held.length === 0 ? t("debugTools.holdsNothing") : pad.held.join(", "),
              })}
            </li>
          ))}
        </ul>
      )}
      {heard.length > 0 && (
        <ol className="controller-inputs-heard">
          {heard.map((input) => (
            <li key={input.number}>{padInputLine(t, input)}</li>
          ))}
        </ol>
      )}
    </section>
  );
}
