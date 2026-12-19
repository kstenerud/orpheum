// SPDX-License-Identifier: MPL-2.0

/*
 * The session's two chips (R13; components.md's SessionChip): the output chip, where the film plays,
 * and the company chip, who watches with this person. Each reads its state aloud and lights in the
 * status blue away from its default, since either way the film is live beyond this screen (D740 §2's
 * colour roles; D752 §3). Either opens the session's sheet at its own section. The bar, the pad's
 * chip row and full screen draw them; they read the session from what is passed in.
 */

import "./session-chip.css";
import "./now-playing-words.ts";

import type { TFunction } from "i18next";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { ButtonByRole } from "./button-by-role.tsx";

/** Where the film plays: here, handing it to a screen, or on another screen. */
type OutputState =
  | { readonly where: "here" }
  | { readonly where: "handingOver"; readonly screen: string }
  | { readonly where: "another"; readonly screen: string };

/** Who watches: no one else, others (a count), invited and not here yet, or a host's guest. */
type CompanyState =
  | { readonly who: "alone" }
  | { readonly who: "with"; readonly count: number }
  | { readonly who: "invited" }
  | { readonly who: "guest"; readonly host: string };

/** A chip's state: the output's or the company's. */
export type SessionChipState =
  | { readonly kind: "output"; readonly output: OutputState }
  | { readonly kind: "company"; readonly company: CompanyState };

/** What a chip says, and whether it is lit: away from here, and away from alone (R13). */
function chipShown(
  state: SessionChipState,
  t: TFunction,
): { readonly label: string; readonly isLit: boolean } {
  if (state.kind === "output") {
    const { output } = state;
    switch (output.where) {
      case "here":
        return { label: t("nowPlaying.chip.here"), isLit: false };
      case "handingOver":
        return { label: t("nowPlaying.chip.handingOver", { screen: output.screen }), isLit: true };
      case "another":
        return { label: output.screen, isLit: true };
    }
  }
  return companyShown(state.company, t);
}

/** The company chip's words and light. */
function companyShown(
  company: CompanyState,
  t: TFunction,
): { readonly label: string; readonly isLit: boolean } {
  switch (company.who) {
    case "alone":
      return { label: t("nowPlaying.chip.alone"), isLit: false };
    case "with":
      return { label: t("nowPlaying.chip.with", { count: company.count }), isLit: true };
    case "invited":
      return { label: t("nowPlaying.chip.invited"), isLit: true };
    case "guest":
      return { label: t("nowPlaying.chip.withHost", { host: company.host }), isLit: true };
  }
}

/**
 * One chip: a dot and its words, a pill 36 px tall on a computer, 30 px on a phone (isCompact),
 * pressed over 44 px either way (ui.md rule 2). onPress opens the sheet at the chip's section. A lit
 * chip only as the server last said it (isLastHeard), the live connection down, is drawn faint and
 * says so (VQ477): a cast perhaps long over is not vouched for.
 */
export function SessionChip(props: {
  readonly state: SessionChipState;
  readonly isCompact?: boolean | undefined;
  readonly isLastHeard?: boolean | undefined;
  readonly onPress: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { label, isLit } = chipShown(props.state, t);
  const isAsLastHeard = isLit && props.isLastHeard === true;
  const classes = ["session-chip"];
  if (isLit) {
    classes.push("session-chip--lit");
  }
  if (isAsLastHeard) {
    classes.push("session-chip--as-last-heard");
  }
  if (props.isCompact === true) {
    classes.push("session-chip--compact");
  }
  const name =
    props.state.kind === "output" ? "nowPlaying.chip.outputName" : "nowPlaying.chip.companyName";
  return (
    <ButtonByRole
      className={classes.join(" ")}
      aria-label={t(name, { label })}
      title={isAsLastHeard ? t("nowPlaying.asLastHeard") : undefined}
      onClick={props.onPress}
    >
      <span className="session-chip__face">
        <span className="session-chip__dot" aria-hidden="true" />
        <span className="session-chip__label">{label}</span>
      </span>
    </ButtonByRole>
  );
}
