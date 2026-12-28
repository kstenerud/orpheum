// SPDX-License-Identifier: MPL-2.0

import "./cast.css";
import "./cast-words.ts";

import type { CastSending } from "@orpheum/sdk/live-messages";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { useSettlesTheAsking } from "./cast-asking.ts";
import { useCastEnding } from "./cast-ending.ts";
import type { Asking } from "./cast-starts.ts";
import type { GuestCastWays } from "./google-cast.ts";
import { StatusNote } from "./status-note.tsx";

/*
 * A cast's asking as Local devices shows it (local-devices-list.tsx, D875): the cast this device asks a
 * receiver to take, which it does at once, asking nothing (D468 §1), this page saying it is asking
 * until it has; and Chrome's picker as the search button takes it.
 */

/** Chrome's picker as BrowserCastEntry takes it, where this page offers it (ways); none where not. */
export function chromecastOf(
  ways: GuestCastWays | undefined,
  isStale: boolean,
  cast: (ways: GuestCastWays, showsLog: boolean) => void,
): { readonly isStale: boolean; readonly onCast: (showsLog: boolean) => void } | undefined {
  if (ways === undefined) {
    return undefined;
  }
  return {
    isStale,
    onCast: (showsLog) => {
      cast(ways, showsLog);
    },
  };
}

/**
 * The cast this device is asking a receiver about: the one this page started (asking), or else one the
 * live connection says it sends unanswered and this page has not settled (settledCastId); onSettled
 * says which settled, and how it is said: undefined for taken.
 */
export function AskingNow(props: {
  readonly asking: Asking | undefined;
  readonly sending: CastSending | undefined;
  readonly settledCastId: number | undefined;
  readonly onSettled: (castId: number, said: string | undefined) => void;
}): JSX.Element | null {
  const { asking, onSettled } = props;
  if (asking !== undefined) {
    return (
      <AwaitingAnswer
        key={asking.cast.castId}
        asking={asking}
        onSettled={(said) => {
          onSettled(asking.cast.castId, said);
        }}
      />
    );
  }
  const unanswered = unansweredOf(props.sending, props.settledCastId);
  return unanswered === undefined ? null : (
    <AskingWithCancel
      key={unanswered.castId}
      castId={unanswered.castId}
      name={unanswered.receiverName}
      onCancelled={(said) => {
        onSettled(unanswered.castId, said);
      }}
    />
  );
}

/**
 * The sender waiting for its receiver to take the cast, which it does at once, asking nothing (D468
 * §1, §3): its taking is said by the live connection (sending, accepted), after which the casting
 * page shows the session's remote, the sender's playback handed off. A cast ended before, by a
 * receiver built before D468 whose person said Not now or nothing (D358 §3, §4), is said in a line;
 * taken or not, onSettled is told. A receiver that never takes it, its page gone, is given up on by the session store's
 * hand-over (startHandOver). Cancel casting request ends
 * it while it is asked, and a cast the live connection said this device sends, then no longer, is
 * over at once: the server lost it (a restart), and no answer will come (the owner, 2026-11-03: the
 * phone stayed asking).
 */
function AwaitingAnswer(props: {
  readonly asking: Asking;
  readonly onSettled: (said: string | undefined) => void;
}): JSX.Element {
  const { cast, name } = props.asking;
  const settle = useSettlesTheAsking(props.asking, props.onSettled);
  return (
    <AskingWithCancel
      castId={cast.castId}
      name={name}
      onCancelled={(said) => {
        settle(said);
      }}
    />
  );
}

/**
 * The cast this device sends whose receiver has not taken it, unless this page has settled it
 * (settledCastId): the live connection keeps saying it until the server ends it.
 */
export function unansweredOf(
  sending: CastSending | undefined,
  settledCastId: number | undefined,
): CastSending | undefined {
  return sending !== undefined && !sending.isAccepted && sending.castId !== settledCastId
    ? sending
    : undefined;
}

/**
 * "Asking ‹name›…" and Cancel casting request, which ends the cast, tried once more where the first
 * try fails (principles §28), and says a failure of both; a cast already gone is cancelled as well.
 * Shown for the cast this page started (AwaitingAnswer) and for one it did not start or no longer
 * waits on, which the live connection says this device sends unanswered: the sheet closed while
 * it asked and opened again, or the page loaded again (the owner, 2026-11-03: the phone stayed
 * asking, its dialog closed, with no way to cancel).
 */
function AskingWithCancel(props: {
  readonly castId: number;
  readonly name: string;
  readonly onCancelled: (said: string) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { castId, name, onCancelled } = props;
  const {
    isBusy,
    problem,
    end: cancel,
  } = useCastEnding(castId, "stopped", () => {
    onCancelled(t("cast.answered.stopped", { name }));
  });
  return (
    <div className="cast-to">
      <output>{t("cast.asking", { name })}</output>{" "}
      <button type="button" disabled={isBusy} onClick={cancel}>
        {t("cast.cancelRequest")}
      </button>
      {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
    </div>
  );
}
