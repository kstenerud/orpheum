// SPDX-License-Identifier: MPL-2.0

import type { PlaybackFailure } from "@orpheum/player";
import type { Api } from "@orpheum/sdk/client";
import type { components } from "@orpheum/sdk/gen/api";
import { mediaBackAfterFailureMs } from "@orpheum/sdk/playback-reopen";
import { reportFailure } from "@orpheum/sdk/problem";
import { use, useCallback, useEffect, useEffectEvent, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { IsAdminContext } from "./is-admin.ts";
import { useLatest } from "./latest.ts";
import { dataOrThrow, unavailableText } from "./problem.ts";
import type { ReopenAt } from "./reopen.ts";
import { useServices } from "./services.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

/**
 * What the viewer is told when playback fails: what the player saw, at once, and, when the server
 * says the file cannot be read now, why instead: to an admin its machine away, or its folder or
 * disk missing, and to anyone else in plain words (D241 §7, R70). A file that can be read leaves the player's words. The server is told what the player saw,
 * and, for its log alone, the failure's code, what failed where the player says (whatFailed), the
 * file (D590 §2) and the playback, by the number its log lines name it by.
 * While the file cannot be read, the server is asked again, each ask held until it can
 * (useMediaBack), and once it can, onMediaBack is told where the video stood, to open the film
 * again from there (the owner, 2026-10-21: a player an outage stopped stayed stopped once the
 * films' NAS was back). A load that failed for good while the server says the file can be read (a
 * node that went silent and came back, a 503 nodeSilent) tells onMediaBack so at once, as
 * "loadFailed", for the page to ask its playback again there within its bound (the backstop,
 * playback-assembled-once.md phase 3c); the player's words stand meanwhile, and once it is spent.
 */
export function usePlaybackFailure(
  about: FailedPlayback,
  back?: MediaBack,
): [string | undefined, (seen: string, code: PlaybackFailure, whatFailed?: string) => void] {
  const { askAbout: fileId, playbackId } = about;
  const { api } = useServices();
  const { t } = useTranslation();
  const isAdmin = use(IsAdminContext);
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const [isUnreachable, setIsUnreachable] = useState(false);
  const backRef = useLatest(back);
  const fail = useCallback(
    (seen: string, code: PlaybackFailure, whatFailed?: string) => {
      setFailure(seen);
      // The server is told, beside the page's own words: a film that stopped for good said so
      // only on the person's screen (the owner's test, 2026-10-18); with what failed where the player
      // says, which the page's words alone never did ("the browser gave no reason", staging,
      // 2026-10-29); and its code and file apart, which the words in the viewer's language never
      // gave (D590 §2).
      reportFailure(
        new Error(
          `the player failed: ${seen}${whatFailed === undefined ? "" : ` (${whatFailed})`}`,
        ),
        "Orpheum: the player failed",
        // Within a bound nothing else spends: a page that froze often spent the failures' before
        // this came (the logging audit, 2026-12-01).
        { code, whatFailed, fileId, playbackId, bound: "fatal" },
      );
      if (fileId === undefined) {
        return;
      }
      fetchUnavailability(api, fileId).then(
        (unavailable) => {
          if (unavailable !== undefined) {
            setFailure(unavailableText(t, unavailable, isAdmin));
            setIsUnreachable(true);
          } else if (code === "network") {
            tellLoadFailed(backRef.current);
          }
        },
        () => undefined, // the player's own words stand
      );
    },
    [api, fileId, playbackId, t, isAdmin, backRef],
  );
  useMediaBack(fileId, isUnreachable, back);
  return [failure, fail];
}

/**
 * What a player's failure is about: the file it is explained by asking the server of (undefined asks
 * nothing, for a Watch Together guest, who may not ask of the host's files), and the playback, by the
 * number the core's log lines name it by, so a report of it finds it in the log; undefined where the
 * page holds none.
 */
export interface FailedPlayback {
  readonly askAbout: number | undefined;
  readonly playbackId?: number | undefined;
}

/**
 * Why a player tells that its film can be read: it could not be and is back (mediaBack), or a load
 * of it failed for good while the server said it could be (loadFailed).
 */
type MediaBackCause = "mediaBack" | "loadFailed";

/** Told, with where the video stood, that its film can be read, and why. */
export type TellMediaBack = (at: ReopenAt, why: MediaBackCause) => void;

/** What a player tells once its film can be read again, and the video it reads where it stood from. */
export interface MediaBack {
  readonly onMediaBack?: TellMediaBack | undefined;
  readonly videoRef: RefObject<HTMLVideoElement | null>;
}

/** Tells back, with where its video stood, that a load failed for good while its film could be read. */
function tellLoadFailed(back: MediaBack | undefined): void {
  back?.onMediaBack?.(whereItStood(back.videoRef.current), "loadFailed");
}

/**
 * Where video stood: its position once it had loaded enough to say, else the start, and whether it
 * was paused.
 */
function whereItStood(video: VideoElement | null | undefined): ReopenAt {
  const haveMetadata = 1; // HTMLMediaElement.HAVE_METADATA
  const isLoaded = video !== undefined && video !== null && video.readyState >= haveMetadata;
  return {
    positionMs: isLoaded ? video.currentTime * 1000 : 0,
    isPaused: video?.paused ?? false,
  };
}

/**
 * How long each ask of a player its film's being unreachable stopped asks the server to hold its
 * answer while the film cannot be read: the server asks the film's machine meanwhile, and answers as
 * soon as it can be read (D327 §3).
 */
export const mediaBackWaitSeconds = 20;

/** How long after an answer that it still cannot be read the player asks again. */
export const mediaBackAskAgainMs = 2_000;

// How long after an ask that failed the player asks again: the SDK's, which the player's backstop
// waits too before it asks again for a playback whose load failed again (LoadFailedAsks).
export { mediaBackAfterFailureMs };

/**
 * Asks whether the file can be read again while isUnreachable, each ask held by the server until it
 * can or for mediaBackWaitSeconds, and once it can tells onMediaBack, once, where the video stood: its
 * position once it had loaded enough to say, else the start, and whether it was paused. Asked every
 * ten seconds, a film resumed up to ten seconds after its share was back (staging, 2026-10-21).
 */
function useMediaBack(
  fileId: number | undefined,
  isUnreachable: boolean,
  back: MediaBack | undefined,
): void {
  const { api } = useServices();
  const onMediaBack = back?.onMediaBack;
  const canTellBack = onMediaBack !== undefined;
  // Told through an effect event, not a dependency: the page draws itself again as it opens the
  // film again, with a new onMediaBack, and a loop begun again for it asked again, was told at once
  // that the film could be read, and opened it a second time (staging, 2026-10-21).
  const tellBack = useEffectEvent((at: ReopenAt) => {
    onMediaBack?.(at, "mediaBack");
  });
  const videoRef = back?.videoRef;
  useEffect(() => {
    if (!isUnreachable || fileId === undefined || !canTellBack) {
      return undefined;
    }
    let isWaiting = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const askAfter = (ms: number): void => {
      timer = setTimeout(ask, ms);
    };
    const ask = (): void => {
      fetchUnavailability(api, fileId, mediaBackWaitSeconds).then(
        (unavailable) => {
          if (!isWaiting) {
            return;
          }
          if (unavailable !== undefined) {
            askAfter(mediaBackAskAgainMs);
            return;
          }
          isWaiting = false;
          tellBack(whereItStood(videoRef?.current));
        },
        () => {
          if (isWaiting) {
            askAfter(mediaBackAfterFailureMs);
          }
        },
      );
    };
    ask();
    return () => {
      isWaiting = false;
      clearTimeout(timer);
    };
  }, [api, fileId, isUnreachable, canTellBack, videoRef]);
}

/** Why a file cannot be read now, as the server says, or undefined when it can. */
async function fetchUnavailability(
  api: Api,
  fileId: number,
  waitSeconds = 0,
): Promise<components["schemas"]["UnavailableBody"] | undefined> {
  const answer = dataOrThrow(
    await api.GET("/files/{id}/availability", {
      params: { path: { id: fileId }, query: { waitSeconds } },
    }),
  );
  return answer.unavailable;
}
