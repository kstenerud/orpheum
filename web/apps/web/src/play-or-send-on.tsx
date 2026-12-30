// SPDX-License-Identifier: MPL-2.0

import "./cast-words.ts";

import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { ChromecastConnectingOverTheFilm } from "./chromecast-connecting.tsx";
import { useSendsOn } from "./film-sent-on.ts";
import { CasteePlay } from "./play-castee.tsx";
import type { PlayStart } from "./router.ts";
import { useLive } from "./page-live.ts";
import type { PlayedHereFrom } from "./play-opened.ts";

import { playHereFrom, useSessionOutput } from "./session-store.ts";
import { useFirstWhere, useHereFrom } from "./play-or-send-on-hooks.ts";

/**
 * Where a Play page's film plays, the page keeping its place throughout (D364 §3, D384 §2): on a
 * device that casts, it goes on to the receiver, from where start says (PlayStart),
 * and the Play page draws its controls over the castee (CasteePlay, D555 §8); a cast started from
 * the session sheet's Playing on over the page, moving its film, does the same. One played here on purpose
 * (shouldPlayHere), once the server says the device casts nothing, or not within
 * sendingKnownWithinMs, plays here (playHere), as it does again as the cast ends, however it ends,
 * from where the receiver stood (D555 §5): the session store's output says where it plays, and the
 * page only what it does with that. Nothing plays while a cast the tab received before the
 * page loaded again is in doubt (Live's isReceivingInDoubt, D383 §2), nor while a Chromecast picked
 * before the page opened is connecting, which the page says with its Cancel and then sends the film
 * to (D854 §1). A cast with no film made while the film plays here takes it over from where it
 * stands (D854 §2).
 */
export function PlayOrSendOn(props: {
  readonly fileId: number;
  readonly start: PlayStart;
  /** Whether the film played here waits paused at its start (PlayedHereFrom). */
  readonly isPaused?: boolean | undefined;
  readonly shouldPlayHere: boolean;
  readonly playHere: (from: PlayedHereFrom) => ReactNode;
}): ReactNode {
  const { t } = useTranslation();
  const output = useSessionOutput();
  const { isDecided, sendOnCastId, remoteCastId, takenFrom, onSent, onFailed } = useFirstWhere(
    props,
    output,
  );
  const page = takenFrom ?? props; // where the page's film stands, as a cast took it over or not
  const sent = { fileId: props.fileId, start: page.start };
  useSendsOn({ castId: sendOnCastId, isRemote: remoteCastId !== undefined }, sent, {
    onSent,
    onFailed,
  });
  const from = useHereFrom(page, output);
  const { isReceivingInDoubt } = useLive();
  if (isReceivingInDoubt || !isDecided) {
    // A cast this tab received before it loaded again, which may be over (D383 §2), or a Chromecast
    // still connecting (D854 §1).
    return <ChromecastConnectingOverTheFilm />;
  }
  const { where } = output;
  const castId = where.kind === "another" ? where.cast.castId : undefined;
  if (castId !== undefined && castId === remoteCastId) {
    return (
      <CasteePlay
        key={castId}
        castId={castId}
        fileId={props.fileId}
        onPlayHere={(positionMs, isPaused = false, isTakenBack = false) => {
          playHereFrom(castId, { positionMs, isPaused, isTakenBack });
        }}
      />
    );
  }
  if (castId !== undefined && castId === sendOnCastId) {
    return <p>{t("cast.sendingOn")}</p>;
  }
  return props.playHere(from); // being handed over too: it plays on here until taken (D752 §12)
}
