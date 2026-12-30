// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { StatusNote } from "./status-note.tsx";
import { Switch } from "./switch.tsx";

import type { OwnChoiceState } from "./own-sound-keeping.ts";

/** The dialogue boost's switch, held by whoever holds the choice. */
export function BoostBox(props: { readonly state: OwnChoiceState }): JSX.Element {
  const { t } = useTranslation();
  return <OwnChoiceBox label={t("play.boost")} state={props.state} />;
}

/**
 * The switch of one of the person's own choices (switch.tsx: it applies at once), whoever holds the
 * choice, and what failed.
 */
function OwnChoiceBox(props: {
  readonly label: string;
  readonly state: OwnChoiceState;
}): JSX.Element {
  const { isOn, switchTo, problem } = props.state;
  return (
    <>
      <Switch label={props.label} isOn={isOn} onSwitch={switchTo} />
      {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
    </>
  );
}
