// SPDX-License-Identifier: MPL-2.0

/**
 * A cast's receiver in its cast's session (cast-receiver.tsx, and its ready page, cast-ready.tsx):
 * how it started, told the server's log (D358 §2), and its end, which sends the receiver home (D384
 * §1).
 */

import "./cast-words.ts";

import type { TogetherEndReason } from "@orpheum/sdk/together";
import type { TogetherConnection } from "@orpheum/sdk/together-connection";
import { pageActivation } from "@orpheum/sdk/together-sound";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import type { CastAnswer } from "./cast-start-press.ts";
import { showNotice } from "./notice.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

/**
 * Ends receiving as the cast ends, however it ends, sending the receiver home (onLeave, D384 §1):
 * control taken back here (D385 §1), Stop casting on the sender, its session's end or its controller
 * gone (as its receiver was gone too long). No other cast takes it over (D386 §1). A cast the server
 * no longer knows ("gone", as after a restart) is said in a pop-up there (D386 §2).
 */
export function useEndsAsTheCastDoes(
  endReason: TogetherEndReason | undefined,
  onLeave: () => void,
): void {
  const { t } = useTranslation();
  useEffect(() => {
    if (endReason === undefined || endReason === "castMoved") {
      return; // moved into its person's part elsewhere, no end: the cast is handed again there
    }
    onLeave();
    if (endReason === "gone") {
      showNotice(t("cast.over.lost")); // after onLeave's way home, the screen it stays on
    }
  }, [endReason, onLeave, t]);
}

/**
 * Tells the server's log how the cast started here (D358 §2): what the browser answered the full
 * screen the press that started it asked for, and by what press, once the session is connected; and whether the
 * film started with its sound on, as it first plays (a refusal is told by playOrPlayMuted).
 */
export function useToldHowItStarted(started: {
  readonly connection: Pick<TogetherConnection, "note"> | undefined;
  readonly isWelcomed: boolean;
  readonly video: VideoElement | null;
  readonly answer: CastAnswer | undefined;
}): void {
  const { connection, isWelcomed, video, answer } = started;
  const hasToldFullScreenRef = useRef(false);
  useEffect(() => {
    if (
      connection === undefined ||
      !isWelcomed ||
      answer?.fullScreen === undefined ||
      hasToldFullScreenRef.current
    ) {
      return;
    }
    hasToldFullScreenRef.current = true;
    const { by } = answer;
    answer.fullScreen
      .then((why) => {
        connection.note({ kind: "fullScreen", why, by });
      })
      .catch(() => undefined);
  }, [connection, isWelcomed, answer]);
  useEffect(() => {
    if (video === null || connection === undefined) {
      return undefined;
    }
    const playing = (): void => {
      video.removeEventListener("playing", playing);
      if (!video.muted) {
        const page = pageActivation();
        connection.note({
          kind: "playedWithSound",
          positionMs: video.currentTime * 1000,
          ...(page === undefined ? {} : { page }),
        });
      }
    };
    video.addEventListener("playing", playing);
    return () => {
      video.removeEventListener("playing", playing);
    };
  }, [video, connection]);
}
