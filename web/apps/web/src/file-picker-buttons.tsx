// SPDX-License-Identifier: MPL-2.0

/** The file picker's buttons (file-picker.md §3.1): Use, its look following the evidence, and Cancel. */

import "./file-picker-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { ButtonByRole } from "./button-by-role.tsx";
import { confidenceOf, type EvidenceShown } from "./file-picker-evidence.ts";
import { actsAtOnceMark } from "./file-picker-focus.ts";
import type { PickerWants } from "./file-picker-hooks.ts";
import type { PathDraft } from "./file-picker-model.ts";
import type { PickerPlace } from "./file-picker-path.ts";
import { pickerChoice } from "./file-picker-rows.ts";
import type { PickerState } from "./file-picker-state.ts";
import { Spinner } from "./spinner.tsx";

/**
 * The one main button, drawn disabled where there is no place to use or the field is blank (D883),
 * then Cancel: Use next to the path field, Cancel to its right (D885 §2). It says
 * "Use" beside the path field, the place it uses written there; at a phone's foot, away from it,
 * "Use this path". Both words are drawn and the width shows one, so its name is what it shows.
 */
export function PickerButtons(props: {
  readonly state: PickerState;
  readonly wants: PickerWants;
  /** The path field: emptied by hand, it names no place, so there is none to use (D883 §3). */
  readonly path: PathDraft;
  /** The page's evidence on the folder open: the main button's look follows it (file-picker.md §3.1). */
  readonly evidence: EvidenceShown;
  readonly onUse: (place: PickerPlace) => void;
  readonly onCancel: () => void;
  /** What Use says, with a spinner, while the page asks about the place chosen: "Reading the backup…". */
  readonly busyUseLabel: string | undefined;
  /**
   * Whether Cancel stays pressable while the page asks, and stops it: a button by role, which the
   * busy fieldset does not disable (file-picker.md §9.1).
   */
  readonly canCancelWhileBusy: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const { path } = props;
  const isFieldBlank = path.text.trim() === "";
  const choice =
    isFieldBlank || path.isOpening ? undefined : pickerChoice(props.state, props.wants);
  // A typed path not yet opened is opened first, and used once it is (D884 §4).
  const isUsable = path.toOpen !== undefined || choice !== undefined;
  // The evidence is the open folder's: a typed path, not yet opened, has none yet.
  const confidence = path.toOpen === undefined ? confidenceOf(props.evidence) : "checking";
  return (
    <div className="file-picker__buttons">
      {confidence === "refused" ? (
        <p className="file-picker__cannot">{t("filePicker.cannotUse")}</p>
      ) : (
        <UseButton
          isMain={confidence === "good" || confidence === "none"}
          isUsable={isUsable}
          label={props.wants === "folder" ? undefined : props.wants.useLabel}
          busyLabel={props.busyUseLabel}
          onUse={() => {
            if (path.toOpen !== undefined) {
              path.openToUse();
            } else if (choice !== undefined) {
              props.onUse(choice);
            }
          }}
        />
      )}
      {props.canCancelWhileBusy ? (
        <ButtonByRole className="file-picker__cancel" onClick={props.onCancel} {...actsAtOnceMark}>
          {t("filePicker.cancel")}
        </ButtonByRole>
      ) : (
        <button
          type="button"
          className="file-picker__cancel"
          onClick={props.onCancel}
          {...actsAtOnceMark}
        >
          {t("filePicker.cancel")}
        </button>
      )}
    </div>
  );
}

/**
 * Use: coral where the evidence is good or none was asked, plain and working where it is unsure,
 * doubtful or still checking (file-picker.md §3.1). Its words are the page's where it gives them; while
 * the page asks, given its busy words, those, with a spinner (aria-busy).
 */
function UseButton(props: {
  readonly isMain: boolean;
  readonly isUsable: boolean;
  readonly onUse: () => void;
  readonly label: string | undefined;
  /** Given only while the page asks: the busy fieldset disables the button then. */
  readonly busyLabel: string | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const isBusy = props.busyLabel !== undefined;
  const label = props.busyLabel ?? props.label;
  return (
    <button
      type="button"
      className={props.isMain ? "main file-picker__use" : "file-picker__use"}
      disabled={!props.isUsable}
      aria-busy={isBusy ? "true" : undefined}
      onClick={props.onUse}
      // Pressed, it opens what is typed itself: the field's leaving must not open it first.
      {...actsAtOnceMark}
    >
      {isBusy ? <Spinner className="file-picker__use-spinner" /> : null}
      {label ?? (
        <>
          <span className="file-picker__use-wide">{t("filePicker.use")}</span>
          <span className="file-picker__use-narrow">{t("filePicker.useThisPath")}</span>
        </>
      )}
    </button>
  );
}
