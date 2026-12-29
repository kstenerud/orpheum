// SPDX-License-Identifier: MPL-2.0

import { useState, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { dangerousMark } from "./focus-navigation.ts";
import { ModalDialog } from "./modal-dialog.tsx";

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
    /** The action, told whether the option was ticked. */
    readonly onConfirm: (isOptionTicked: boolean) => void;
    readonly onClose: () => void;
  },
): JSX.Element {
  const { t } = useTranslation();
  const [isOptionTicked, setIsOptionTicked] = useState(props.isOptionTickedAtFirst === true);
  const isHarmless = props.isHarmless === true;
  return (
    <ModalDialog
      label={props.question}
      heading={props.question}
      isConfirm
      onClose={props.onClose}
      footer={
        <>
          <button type="button" onClick={props.onClose}>
            {props.cancelLabel ?? t("dialog.cancel")}
          </button>
          <button
            type="button"
            className={isHarmless ? undefined : "irreversible"}
            {...dangerousMark}
            onClick={() => {
              props.onClose();
              props.onConfirm(isOptionTicked);
            }}
          >
            {props.confirmLabel}
          </button>
        </>
      }
    >
      <p className={isHarmless ? undefined : "irreversible-words"}>{props.consequence}</p>
      {props.lines === undefined ? null : <ConfirmLines lines={props.lines} />}
      {props.children}
      {props.option === undefined ? null : (
        <p>
          <label>
            <input
              type="checkbox"
              checked={isOptionTicked}
              onChange={(event) => {
                setIsOptionTicked(event.target.checked);
              }}
            />{" "}
            {props.option}
          </label>
        </p>
      )}
    </ModalDialog>
  );
}
