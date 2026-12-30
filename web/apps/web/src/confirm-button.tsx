// SPDX-License-Identifier: MPL-2.0

import "./confirm-button.css";

import { useId, useState, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { dangerousMark } from "./focus-navigation.ts";
import { ModalDialog } from "./modal-dialog.tsx";
import { Spinner } from "./spinner.tsx";

/** What a confirm says and does, ConfirmButton's and ConfirmDialog's alike. */
interface ConfirmWords {
  /** The question, its heading: "Delete the library?". */
  readonly question: string;
  /** What will happen, in one sentence, said before the person confirms. */
  readonly consequence: string;
  /** What the confirming button says, a verb: "Delete it", never "OK". */
  readonly confirmLabel: string;
  /**
   * Whether the action is disruptive but harmless, as restarting the server or a new link is: its
   * button plain, not in the irreversible red (ui.md rule 8). Its focus still starts on Cancel.
   */
  readonly isHarmless?: boolean;
}

/**
 * A button for what cannot be undone, or is disruptive (ui.md rule 8, D538 §4): pressed, it sends
 * nothing and opens the confirm, ConfirmDialog, whose action alone acts. Outlined in the irreversible
 * red (D278 §4) unless the action is harmless. The confirm opened from a dialog stacks over that dialog,
 * darkening it, and as it closes focus comes back to this button (D885 §1).
 */
export function ConfirmButton(
  props: ConfirmWords & {
    /** What the button says. */
    readonly label: string;
    /** What a screen reader says of the button, where its label alone does not name what it acts on. */
    readonly labelForReader?: string;
    /** Whether it cannot be pressed now, as a role some people hold. */
    readonly isDisabled?: boolean;
    /** What the button that changes nothing says, where Cancel is not the word: "Keep watching". */
    readonly cancelLabel?: string;
    readonly onConfirm: () => void;
  },
): JSX.Element {
  const [isAsking, setIsAsking] = useState(false);
  return (
    <>
      <button
        type="button"
        className={props.isHarmless === true ? undefined : "irreversible-outline"}
        aria-label={props.labelForReader}
        aria-haspopup="dialog"
        disabled={props.isDisabled}
        onClick={() => {
          setIsAsking(true);
        }}
      >
        {props.label}
      </button>
      {isAsking ? (
        <ConfirmDialog
          question={props.question}
          consequence={props.consequence}
          confirmLabel={props.confirmLabel}
          {...(props.isHarmless === undefined ? {} : { isHarmless: props.isHarmless })}
          {...(props.cancelLabel === undefined ? {} : { cancelLabel: props.cancelLabel })}
          onConfirm={props.onConfirm}
          onClose={() => {
            setIsAsking(false);
          }}
        />
      ) : null}
    </>
  );
}

/** The Dialog's props a confirm's named options set: its width, first focus and description. */
function confirmDialogShape(
  props: {
    readonly isWide?: boolean;
    readonly hasFields?: boolean;
    readonly isDescribedByConsequence?: boolean;
  },
  consequenceId: string,
): { isWide?: true; shouldFocusFirstField?: false; descriptionId?: string } {
  return {
    ...(props.isWide === true ? { isWide: true as const } : {}),
    ...(props.hasFields === true ? { shouldFocusFirstField: false as const } : {}),
    ...(props.isDescribedByConsequence === true ? { descriptionId: consequenceId } : {}),
  };
}

/**
 * A confirm's foot: Cancel, then the action, marked a dangerous action. Busy, Cancel does nothing
 * (aria-disabled, so it keeps its place in the order), and the action shows a spinner and sends
 * nothing again; kept open, the action leaves the closing to its owner.
 */
function ConfirmFooter(props: {
  readonly confirmLabel: string;
  readonly cancelLabel: string | undefined;
  readonly isHarmless: boolean;
  readonly isBusy: boolean;
  readonly isKeptOpen: boolean;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { isBusy } = props;
  return (
    <>
      <button type="button" aria-disabled={isBusy ? "true" : undefined} onClick={props.onCancel}>
        {props.cancelLabel ?? t("dialog.cancel")}
      </button>
      <button
        type="button"
        className={props.isHarmless ? undefined : "irreversible"}
        aria-busy={isBusy ? "true" : undefined}
        {...dangerousMark}
        onClick={() => {
          if (isBusy) {
            return;
          }
          if (!props.isKeptOpen) {
            props.onClose();
          }
          props.onConfirm();
        }}
      >
        {isBusy ? <Spinner className="confirm-button__spinner" /> : null}
        {props.confirmLabel}
      </button>
    </>
  );
}

/** A confirm's lines under its consequence, a loud one in the irreversible red (D671 §6). */
function ConfirmLines(props: {
  readonly lines: readonly { readonly text: string; readonly isLoud: boolean }[];
}): JSX.Element {
  return (
    <ul>
      {props.lines.map((line) => (
        <li key={line.text} className={line.isLoud ? "irreversible-words" : undefined}>
          {line.text}
        </li>
      ))}
    </ul>
  );
}

/**
 * The confirm, the one way the app asks before an action (ui.md rule 8, D538 §4): the Dialog's
 * confirm (modal-dialog.tsx), the question its heading, what will happen, in the irreversible red
 * unless the action is harmless, and at its foot "Cancel", first and focused as it opens, then the
 * action, filled red and marked a dangerous action, so a remote's OK pressed once too often, or a held
 * Enter, does nothing (the owner, 2026-11-22: "the confirmation defaults to not doing it"). Cancel,
 * Escape, Back or a press outside close it, sending nothing. ConfirmButton opens it; an action under
 * a "…" (more-actions.tsx) opens it itself. It is the one component for every confirm (the owner,
 * 2026-12-24: "confirm destructive action. It has one normal button that aborts the operation, and
 * one red button that confirms the operation"; "Make all destructive confirm dialogs the same
 * component, and have a test for that"): confirm-button.test.tsx holds its two buttons, and
 * dangerous-actions.test.ts that no other part uses the Dialog's confirm, the irreversible red, or a
 * dangerous action's mark in a dialog.
 */
export function ConfirmDialog(
  props: ConfirmWords & {
    /**
     * What the action would do, line by line, under its consequence; a loud line in the irreversible
     * red, its own words saying why (D671 §6).
     */
    readonly lines?: readonly { readonly text: string; readonly isLoud: boolean }[];
    /**
     * What the action would do, as a part of its own draws it under the consequence, where lines
     * cannot say it: a folder's move, its dry run's report (repoint-root.tsx).
     */
    readonly children?: ReactNode;
    /** A choice to tick with the action, unticked as the dialog opens unless said: the box's words. */
    readonly option?: string;
    /** Whether the option is ticked as the dialog opens: Advanced settings' "Ask me each time". */
    readonly isOptionTickedAtFirst?: boolean;
    /** What the safe choice says where "Cancel" is not it: the bar's "Keep watching" (D766 §B12). */
    readonly cancelLabel?: string;
    /**
     * Given, it stays open as its action is pressed, until the action answers: its owner closes it, or
     * keeps it open with what went wrong said at a field (a restore's wrong password, file-picker.md
     * §9.1). While true, the action shows a spinner and says so (aria-busy), a second press sends
     * nothing, and Cancel, Escape, Back and a press outside do nothing: what is typed is never lost to
     * a stray press while the answer is on its way.
     */
    readonly isBusy?: boolean;
    /**
     * Whether its body holds fields to type in (a restore's passwords): focus still starts on Cancel
     * as it opens, never in a field, and no keyboard rises over the question (D538 §4).
     */
    readonly hasFields?: boolean;
    /** Whether it is wide, a wide dialog's 40rem, not a confirm's 24rem: a table of what it brings back. */
    readonly isWide?: boolean;
    /**
     * Whether a screen reader is told its consequence alone as it opens, not its whole body: where the
     * body holds a table and fields, read out at once they bury the question (a restore's).
     */
    readonly isDescribedByConsequence?: boolean;
    /** The action, told whether the option was ticked. */
    readonly onConfirm: (isOptionTicked: boolean) => void;
    readonly onClose: () => void;
  },
): JSX.Element {
  const consequenceId = useId();
  const [isOptionTicked, setIsOptionTicked] = useState(props.isOptionTickedAtFirst === true);
  const isHarmless = props.isHarmless === true;
  const isBusy = props.isBusy === true;
  // Busy, Cancel, Escape, Back and a press outside do nothing.
  const close = isBusy ? doNothing : props.onClose;
  return (
    <ModalDialog
      label={props.question}
      heading={props.question}
      isConfirm
      {...confirmDialogShape(props, consequenceId)}
      onClose={close}
      footer={
        <ConfirmFooter
          confirmLabel={props.confirmLabel}
          cancelLabel={props.cancelLabel}
          isHarmless={isHarmless}
          isBusy={isBusy}
          isKeptOpen={props.isBusy !== undefined}
          onCancel={close}
          onConfirm={() => {
            props.onConfirm(isOptionTicked);
          }}
          onClose={props.onClose}
        />
      }
    >
      <p id={consequenceId} className={isHarmless ? undefined : "irreversible-words"}>
        {props.consequence}
      </p>
      {props.lines === undefined ? null : <ConfirmLines lines={props.lines} />}
      {props.children}
      {props.option === undefined ? null : (
        <ConfirmOption
          option={props.option}
          isTicked={isOptionTicked}
          onTicked={setIsOptionTicked}
        />
      )}
    </ModalDialog>
  );
}

/** What a close does while the confirm is busy. */
function doNothing(): void {
  // Nothing: what is typed is never lost to a stray press while the answer is on its way.
}

/** A confirm's choice to tick with the action. */
function ConfirmOption(props: {
  readonly option: string;
  readonly isTicked: boolean;
  readonly onTicked: (isTicked: boolean) => void;
}): JSX.Element {
  return (
    <p>
      <label>
        <input
          type="checkbox"
          checked={props.isTicked}
          onChange={(event) => {
            props.onTicked(event.target.checked);
          }}
        />{" "}
        {props.option}
      </label>
    </p>
  );
}
