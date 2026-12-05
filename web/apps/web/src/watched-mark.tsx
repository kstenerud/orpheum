// SPDX-License-Identifier: MPL-2.0

import "./poster-card.css";
import "./watched-mark.css";

import type { Api, components } from "@orpheum/sdk";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { ConfirmDialog } from "./confirm-button.tsx";
import { WatchedIcon } from "./icons.tsx";
import { dataOrThrow, problemText, throwIfRefused } from "./problem.ts";
import { useServices } from "./services.tsx";
import { useRequest } from "./use-request.ts";

/** A title's watched mark as it stood before a mark by hand, which Undo puts back (D370 §4). */
export type WatchedState = components["schemas"]["WatchedStateBody"];

/**
 * The check on a row of a list that is not posters, a season's or an episode's (D370 §2): on the
 * dark patch a poster's tray draws it on, named "Watched" for a screen reader.
 */
export function WatchedRowMark(): JSX.Element {
  const { t } = useTranslation();
  return (
    <span className="watched-row-mark">
      <WatchedIcon />
      <span className="poster-cue__name">{t("watched.watched")}</span>
    </span>
  );
}

/** The check on a title's page, with the word, among its status notes (D370 §2). */
export function WatchedNote(): JSX.Element {
  const { t } = useTranslation();
  return (
    <p className="status-note">
      <span className="watched-row-mark">
        <WatchedIcon />
      </span>
      <span>{t("watched.watched")}</span>
    </p>
  );
}

/**
 * What a person marks by hand on a page (D370 §4): one film, episode or other video; a whole series,
 * every episode it has now in the ordering they watch it in; or one season of it. A series' or a
 * season's name says, to a screen reader, what its button marks.
 */
export type WatchedTarget =
  | { readonly kind: "title"; readonly id: number }
  | { readonly kind: "series"; readonly id: number; readonly name: string }
  | {
      readonly kind: "season";
      readonly id: number;
      readonly season: number;
      readonly name: string;
    };

/** Marks target watched, or unwatched, and returns each title's mark as it stood before. */
export async function markWatched(
  api: Api,
  target: WatchedTarget,
  isWatched: boolean,
): Promise<readonly WatchedState[]> {
  switch (target.kind) {
    case "title":
    case "series": {
      // One route marks an item of either kind (D425 §8).
      const options = { params: { path: { id: target.id } } };
      const answer = isWatched
        ? await api.PUT("/items/{id}/watched", options)
        : await api.DELETE("/items/{id}/watched", options);
      return dataOrThrow(answer).previous ?? [];
    }
    case "season": {
      const options = { params: { path: { id: target.id, group: target.season } } };
      const answer = isWatched
        ? await api.PUT("/items/{id}/groups/{group}/watched", options)
        : await api.DELETE("/items/{id}/groups/{group}/watched", options);
      return dataOrThrow(answer).previous ?? [];
    }
  }
}

/** Puts marks back as a mark by hand's answer gave them: its Undo. */
export async function restoreWatched(api: Api, states: readonly WatchedState[]): Promise<void> {
  throwIfRefused(await api.PUT("/me/watched", { body: { states: [...states] } }));
}

/** What a screen reader says a series' or a season's button marks; undefined for one title's. */
function labelOf(
  t: ReturnType<typeof useTranslation>["t"],
  target: WatchedTarget,
  isWatched: boolean,
): string | undefined {
  switch (target.kind) {
    case "title":
      return undefined;
    case "series":
      return isWatched
        ? t("watched.markSeriesUnwatchedLabel", { name: target.name })
        : t("watched.markSeriesWatchedLabel", { name: target.name });
    case "season":
      return isWatched
        ? t("watched.markSeasonUnwatchedLabel", { name: target.name })
        : t("watched.markSeasonWatchedLabel", { name: target.name });
  }
}

/**
 * What a mark by hand did, said at once, and its Undo (D370 §4); none after a linked person's mark
 * unwatched, which removed the plays at their Trakt (D622 §3).
 */
function MarkedUndo(props: {
  readonly isMarkedWatched: boolean;
  readonly isBusy: boolean;
  readonly onUndo: (() => void) | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <output>
      {" "}
      {props.isMarkedWatched ? t("watched.markedWatched") : t("watched.markedUnwatched")}{" "}
      {props.onUndo === undefined ? null : (
        <button type="button" disabled={props.isBusy} onClick={props.onUndo}>
          {t("watched.undo")}
        </button>
      )}
    </output>
  );
}

/** What a mark by hand did, with its Undo where it has one, or why it failed. */
function MarkingSaid(props: {
  readonly undoable: Undoable | undefined;
  readonly problem: string | undefined;
  readonly isBusy: boolean;
  readonly onUndo: (previous: readonly WatchedState[]) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { undoable, problem } = props;
  return (
    <>
      {undoable === undefined ? null : (
        <MarkedUndo
          isMarkedWatched={undoable.isMarkedWatched}
          isBusy={props.isBusy}
          onUndo={
            undoable.canUndo
              ? () => {
                  props.onUndo(undoable.previous);
                }
              : undefined
          }
        />
      )}
      {problem === undefined ? null : (
        <span className="watched-marking__failed"> {t("watched.failed", { why: problem })}</span>
      )}
    </>
  );
}

/** The quiet line by a title's watched state while a change of it waits to reach Trakt (D622 §8). */
function TraktWaitingNote(props: { readonly isWaiting: boolean | undefined }): JSX.Element | null {
  const { t } = useTranslation();
  return props.isWaiting === true ? (
    <p className="status-note">{t("watched.traktWaiting")}</p>
  ) : null;
}

/** What a mark by hand did, kept for its Undo: the marks as they stood before, and which way it went. */
interface Undoable {
  readonly previous: readonly WatchedState[];
  readonly isMarkedWatched: boolean;
  /** Whether Undo is offered: not after a linked person's mark unwatched (D622 §3). */
  readonly canUndo: boolean;
}

/** A mark by hand of a target (useWatchedMarking): what does it, and what it says once done. */
export interface WatchedMarking {
  /** Marks it watched where it is not, else unwatched. */
  readonly mark: () => void;
  readonly isBusy: boolean;
  /** What the mark did, with its Undo, or why it failed; nothing before a mark. */
  readonly said: JSX.Element | null;
  /**
   * The question a linked person's mark unwatched asks first (D622 §3), while it is asked: shown
   * beside said, never inside its paragraph.
   */
  readonly asking: JSX.Element | null;
}

/** The question before a linked person's mark unwatched, which removes the plays at their Trakt too. */
function UnwatchLinkedDialog(props: {
  readonly onConfirm: () => void;
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <ConfirmDialog
      question={t("watched.unwatchLinkedAsked")}
      consequence={t("watched.unwatchLinkedConsequence")}
      confirmLabel={t("watched.unwatchLinkedConfirm")}
      onConfirm={props.onConfirm}
      onClose={props.onClose}
    />
  );
}

/**
 * A mark by hand of target (D370 §4), and no question: the change shows at once, with an Undo that
 * puts every mark back as it was, as Continue Watching's Hide does (D188). A season's or a series'
 * Mark as watched button (MarkWatched) and a title page's entry under its "…"
 * (plans/info-page-revamp.md) each mark by it.
 */
export function useWatchedMarking(
  target: WatchedTarget,
  isWatched: boolean,
  told: {
    /** Told the marks changed: the page reads them again. */
    readonly onChanged: () => void;
    /** Whether the person's Trakt is linked: a mark unwatched then asks first, with no Undo. */
    readonly isTraktLinked: boolean;
  },
): WatchedMarking {
  const { onChanged, isTraktLinked } = told;
  const { t } = useTranslation();
  const { api } = useServices();
  const { isBusy, problem, runRequest } = useRequest((cause) => problemText(t, cause));
  const [undoable, setUndoable] = useState<Undoable | undefined>(undefined);
  const [isAsking, setIsAsking] = useState(false);
  // A linked person's mark unwatched removes the plays at their Trakt too: asked first, no Undo.
  const isFinal = isWatched && isTraktLinked;
  const markNow = (): void => {
    runRequest(async () => {
      try {
        const previous = await markWatched(api, target, !isWatched);
        setUndoable({ previous, isMarkedWatched: !isWatched, canUndo: !isFinal });
      } finally {
        onChanged();
      }
    });
  };
  const mark = (): void => {
    if (isFinal) {
      setIsAsking(true);
    } else {
      markNow();
    }
  };
  const undo = (previous: readonly WatchedState[]): void => {
    runRequest(async () => {
      try {
        await restoreWatched(api, previous);
        setUndoable(undefined);
      } finally {
        onChanged();
      }
    });
  };
  const said =
    undoable === undefined && problem === undefined ? null : (
      <MarkingSaid undoable={undoable} problem={problem} isBusy={isBusy} onUndo={undo} />
    );
  const asking = isAsking ? (
    <UnwatchLinkedDialog
      onConfirm={markNow}
      onClose={() => {
        setIsAsking(false);
      }}
    />
  ) : null;
  return { mark, isBusy, said, asking };
}

/**
 * Among a title's notes: the quiet line while a change waits to reach Trakt (D622 §8), what a mark by
 * hand did, and the question a linked person's mark unwatched asks first.
 */
export function MarkingNotes(props: {
  readonly marking: WatchedMarking;
  readonly isTraktWaiting: boolean | undefined;
}): JSX.Element {
  const { marking } = props;
  return (
    <>
      <TraktWaitingNote isWaiting={props.isTraktWaiting} />
      {marking.said === null ? null : <p className="watched-marking">{marking.said}</p>}
      {marking.asking}
    </>
  );
}

/** What a mark by hand is called, its button's or its "…" entry's: Mark as watched, or unwatched. */
export function markWatchedLabel(
  t: ReturnType<typeof useTranslation>["t"],
  isWatched: boolean,
): string {
  return isWatched ? t("watched.markUnwatched") : t("watched.markWatched");
}

/**
 * "Mark as watched", or "Mark as unwatched" once it is, on a season's or a series' page (D370 §4): a
 * button like any other, reached by a remote's arrows, marking by useWatchedMarking.
 */
export function MarkWatched(props: {
  readonly target: WatchedTarget;
  /** Whether it is watched now, as the page has it. */
  readonly isWatched: boolean;
  /** Told the marks changed: the page reads them again. */
  readonly onChanged: () => void;
  /** Whether the person's Trakt is linked: a mark unwatched then asks first, with no Undo. */
  readonly isTraktLinked?: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const { target, isWatched, onChanged } = props;
  const marking = useWatchedMarking(target, isWatched, {
    onChanged,
    isTraktLinked: props.isTraktLinked === true,
  });
  const { mark, isBusy, said } = marking;
  return (
    <>
      <p className="watched-marking">
        <button
          type="button"
          disabled={isBusy}
          aria-label={labelOf(t, target, isWatched)}
          onClick={mark}
        >
          {markWatchedLabel(t, isWatched)}
        </button>
        {said}
      </p>
      {marking.asking}
    </>
  );
}
