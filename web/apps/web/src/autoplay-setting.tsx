// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { useAutoplayChoice } from "./autoplay-choice.ts";
import { problemText } from "./problem.ts";
import { SettingLine } from "./setting-line.tsx";
import { Switch } from "./switch.tsx";

/**
 * The person's own Playing settings on their account: whether the next episode plays by itself as
 * one ends, after Up next's countdown (plans/up-next.md), on until they turn it off. It shows the
 * person's choices as who is signed in carries them (GET /me's preferences, D480 §2), reading none
 * of its own; a change is kept on the server at once, who is signed in read again after it, and a
 * refusal said beside it.
 */
export function AutoplaySetting(): JSX.Element | null {
  const { t } = useTranslation();
  const { isAutoplayOn, choose, refusal } = useAutoplayChoice();
  if (isAutoplayOn === undefined) {
    return null;
  }
  return (
    <section aria-labelledby="playing-heading">
      <h2 id="playing-heading">{t("upNext.settingHeading")}</h2>
      <p>{t("upNext.autoplayText")}</p>
      <SettingLine
        control={<Switch label={t("upNext.autoplay")} isOn={isAutoplayOn} onSwitch={choose} />}
        notes={refusal === undefined ? undefined : <output>{problemText(t, refusal)}</output>}
      />
    </section>
  );
}
