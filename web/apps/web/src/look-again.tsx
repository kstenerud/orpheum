// SPDX-License-Identifier: MPL-2.0

import type { JSX } from "react";
import type { useTranslation } from "react-i18next";

import type { MoreAction } from "./more-actions-model.ts";
import type { LookingAgain } from "./look-again-hooks.ts";

/** An admin's Look again in a film's or a series' ⋮ (D857), asked at once, as Needs a match's button. */
export function lookAgainAction(
  t: ReturnType<typeof useTranslation>["t"],
  lookingAgain: LookingAgain,
): MoreAction {
  return { key: "look-again", label: t("identify.refresh"), onChoose: lookingAgain.refresh };
}

/** What a page's Look again said, among its notes: that it was asked, or why it could not be. */
export function LookAgainNotes(props: { readonly lookingAgain: LookingAgain }): JSX.Element | null {
  const { note, refreshing } = props.lookingAgain;
  if (note === "" && refreshing.problem === undefined) {
    return null;
  }
  return (
    <p className="title-head__facts">
      {note === "" ? null : <output>{note}</output>}
      {refreshing.problem === undefined ? null : <output>{refreshing.problem}</output>}
    </p>
  );
}
