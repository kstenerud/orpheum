// SPDX-License-Identifier: MPL-2.0

import "./status-note.css";

import type { TFunction } from "i18next";
import type { JSX, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { stillLoadingMark } from "./focus-navigation.ts";
import { WarningIcon, WatchedIcon } from "./icons.tsx";
import { Link } from "./link.tsx";
import type { SaveTold, StatusNoteTold, EmptyNext } from "./status-note-hooks.ts";

/**
 * A page's status, the one way a page shows one (D538): empty, where the list would be, plain text
 * and its next step; a problem, an alert, its warning sign, its words in the warning yellow, Try
 * again beside them, or under them in a narrow page; loading, muted, a polite status; success, a
 * polite status above its form's button with its tick, kept until the form is used again, and the
 * "Saved" beside a setting that saves itself (useSaveState). Focus stays on Try again as it is
 * pressed. Told nothing, it shows nothing: a form not yet sent, a setting not yet changed.
 */
export function StatusNote(props: {
  readonly told: StatusNoteTold | undefined;
}): JSX.Element | null {
  const { told } = props;
  if (told === undefined) {
    return null;
  }
  switch (told.kind) {
    case "empty": {
      return <EmptyNote told={told} />;
    }
    case "problem": {
      return <ProblemNote told={told} />;
    }
    case "loading": {
      return (
        <output
          className="status-line status-line--loading"
          aria-live="polite"
          {...stillLoadingMark}
        >
          {told.text}
        </output>
      );
    }
    case "success": {
      return (
        <output className="status-line status-line--success">
          <NoteIcon>
            <WatchedIcon />
          </NoteIcon>
          <span>{told.text}</span>
        </output>
      );
    }
  }
}

/** A status note's icon, decoration beside its words. */
function NoteIcon(props: { readonly children: ReactNode }): JSX.Element {
  return (
    <span className="status-line__icon" aria-hidden="true">
      {props.children}
    </span>
  );
}

/** An empty list's or panel's note: why, its detail, its next step (StatusNote). */
function EmptyNote(props: {
  readonly told: Extract<StatusNoteTold, { kind: "empty" }>;
}): JSX.Element {
  const { told } = props;
  return (
    <div className="status-line status-line--empty">
      <p className="status-line__sentence">{told.text}</p>
      {told.detail === undefined ? null : <p className="status-line__detail">{told.detail}</p>}
      {told.next === undefined ? null : <EmptyNextStep next={told.next} />}
    </div>
  );
}

/** An empty note's next step, a link where it leads to a page, else a button. */
function EmptyNextStep(props: { readonly next: EmptyNext }): JSX.Element {
  const { next } = props;
  return "to" in next ? (
    <Link to={next.to}>{next.label}</Link>
  ) : (
    <button type="button" onClick={next.onPress}>
      {next.label}
    </button>
  );
}

/** What could not be done, and Try again (StatusNote). */
function ProblemNote(props: {
  readonly told: Extract<StatusNoteTold, { kind: "problem" }>;
}): JSX.Element {
  const { t } = useTranslation();
  const { told } = props;
  const content = (
    <>
      <NoteIcon>
        <WarningIcon />
      </NoteIcon>
      <span className="status-line__words">{told.text}</span>
      {told.onTryAgain === undefined ? null : (
        <button type="button" className="status-line__again" onClick={told.onTryAgain}>
          {t("statusNote.tryAgain")}
        </button>
      )}
    </>
  );
  return told.isFromBefore === true ? (
    <output className="status-line status-line--problem" id={told.id}>
      {content}
    </output>
  ) : (
    <div className="status-line status-line--problem" role="alert" id={told.id}>
      {content}
    </div>
  );
}

/**
 * The note of a field whose page keeps its refusals and saves by name: the refusal where it has a
 * problem, "Saved" where its last change was, else nothing.
 */
export function shownSaveTold(t: TFunction, problem: string, isSaved: boolean): SaveTold {
  if (problem !== "") {
    return { kind: "problem", text: problem };
  }
  return isSaved ? { kind: "success", text: t("common.saved") } : undefined;
}
