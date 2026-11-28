// SPDX-License-Identifier: MPL-2.0

import "./warning-sign.css";

import { createContext, use, type Context, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { NoteButton } from "./help-button.tsx";
import { WarningIcon } from "./icons.tsx";
/**
 * Whether the person signed in runs the server, so a warning sign says what is wrong and how to fix
 * it, or only that something is and to tell whoever does (D278 §3). Anyone not known to be one is
 * not.
 */
export const IsAdminContext: Context<boolean> = createContext(false);

/**
 * The sign beside something with a problem that affects it (D278 §1): the warning triangle, which
 * opens what is wrong (§2) in the help button's pop-up at it (NoteButton), as every ⓘ opens, laid
 * inside the screen and never cut by the box the sign sits in (the owner, 2026-11-28, the UI audit's
 * duplication finding 5). An administrator is told what is wrong and how to fix it; anyone else
 * only that something is, and to tell whoever runs the server (§3).
 */
export function WarningSign(props: {
  /** What is wrong, in a few words: the sign's name and the detail's heading. */
  readonly summary: string;
  /** What an administrator is told: what is wrong, and how to fix it when that is known. */
  readonly forAdmin: ReactNode;
  /** What anyone else is told, before being asked to tell the administrator; the summary when absent. */
  readonly forViewer?: ReactNode;
  /** The sign's icon: the warning triangle unless another cue's (an uncertain match's, D301 §4). */
  readonly icon?: ReactNode;
}): JSX.Element {
  const { t } = useTranslation();
  const isAdmin = use(IsAdminContext);
  return (
    <span className="warning-sign">
      <NoteButton
        buttonLabel={t("warning.show", { summary: props.summary })}
        label={props.summary}
        icon={props.icon ?? <WarningIcon />}
        openerClassName="warning-sign__button"
        noteClassName="warning-sign__detail"
      >
        <strong className="help-note__title">{props.summary}</strong>
        {isAdmin ? (
          <p>{props.forAdmin}</p>
        ) : (
          <>
            {props.forViewer === undefined ? null : <p>{props.forViewer}</p>}
            <p>{t("warning.tellAdmin")}</p>
          </>
        )}
      </NoteButton>
    </span>
  );
}
