// SPDX-License-Identifier: MPL-2.0

/*
 * The note of a hand-over to a screen (R33, R34; components.md's CastHandOverNote). While the screen
 * is asked, the film keeps playing here and the note says whom it waits for, the seconds left of the
 * 30 s it waits (the session store's), what to press there and where it will pick up, with Cancel.
 * Unanswered or refused, it says so on the same card, and that this person still watches here, with
 * Try again and Pick another. It is a view: the phase and the presses are its caller's.
 */

import "./cast-hand-over-note.css";
import "./now-playing-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { ActionRow } from "./action-row.tsx";
import { clockText } from "./date-time-text.ts";
import { Stack } from "./layout.tsx";
import { Spinner } from "./spinner.tsx";

/**
 * Where a hand-over stands: asked, with the time left and where it picks up (undefined: at the film's
 * kept place, not said); unanswered; refused.
 */
export type HandOverPhase =
  | {
      readonly phase: "waiting";
      readonly screen: string;
      readonly leftMs: number;
      readonly atMs: number | undefined;
    }
  | { readonly phase: "noAnswer"; readonly screen: string }
  | { readonly phase: "declined"; readonly screen: string };

/** The whole seconds left to show of leftMs: 30 at the start, 1 in the last second, never below 0. */
export function secondsLeft(leftMs: number): number {
  return Math.max(0, Math.ceil(leftMs / 1000));
}

/** The note: the phase's words, and its buttons. */
export function CastHandOverNote(props: {
  readonly state: HandOverPhase;
  readonly onCancel: () => void;
  readonly onTryAgain: () => void;
  readonly onPickAnother: () => void;
}): JSX.Element {
  const { state } = props;
  return state.phase === "waiting" ? (
    <WaitingNote state={state} onCancel={props.onCancel} />
  ) : (
    <OutcomeNote state={state} onTryAgain={props.onTryAgain} onPickAnother={props.onPickAnother} />
  );
}

/**
 * Asked and waiting: a spinner, the screen and the seconds, the hint, Cancel. Not a live region:
 * the countdown would be read aloud each second. An outcome is one, an output, said once.
 */
function WaitingNote(props: {
  readonly state: Extract<HandOverPhase, { phase: "waiting" }>;
  readonly onCancel: () => void;
}): JSX.Element {
  const { t, i18n } = useTranslation();
  const { screen, leftMs, atMs } = props.state;
  return (
    <section className="cast-hand-over-note">
      <div className="cast-hand-over-note__head">
        <Spinner className="cast-hand-over-note__spinner" />
        <strong className="cast-hand-over-note__title">
          {t("nowPlaying.handOver.waiting", { screen, seconds: secondsLeft(leftMs) })}
        </strong>
      </div>
      {atMs === undefined ? null : (
        <p className="cast-hand-over-note__detail">
          {t("nowPlaying.handOver.hint", { screen, at: clockText(atMs, i18n.language) })}
        </p>
      )}
      <ActionRow
        main={
          <button type="button" onClick={props.onCancel}>
            {t("nowPlaying.handOver.cancel")}
          </button>
        }
      />
    </section>
  );
}

/** Unanswered or refused: what happened, that the film is still here, Pick another and Try again. */
function OutcomeNote(props: {
  readonly state: Extract<HandOverPhase, { phase: "noAnswer" | "declined" }>;
  readonly onTryAgain: () => void;
  readonly onPickAnother: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { phase, screen } = props.state;
  const isDeclined = phase === "declined";
  return (
    <section className="cast-hand-over-note">
      <Stack space="2" element="output">
        <strong className="cast-hand-over-note__title">
          {t(isDeclined ? "nowPlaying.handOver.declined" : "nowPlaying.handOver.noAnswer", {
            screen,
          })}
        </strong>
        <span className="cast-hand-over-note__detail">
          {t(
            isDeclined ? "nowPlaying.handOver.stillHereDeclined" : "nowPlaying.handOver.stillHere",
          )}
        </span>
      </Stack>
      <ActionRow
        secondary={
          <button type="button" onClick={props.onPickAnother}>
            {t("nowPlaying.handOver.pickAnother")}
          </button>
        }
        main={
          <button type="button" onClick={props.onTryAgain}>
            {t("nowPlaying.handOver.tryAgain")}
          </button>
        }
      />
    </section>
  );
}
