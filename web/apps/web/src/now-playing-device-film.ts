// SPDX-License-Identifier: MPL-2.0

/**
 * The film this device played (device-film.ts, D787 §1–§2), with its title as the server reads it,
 * for This device's row in Local devices (local-devices-here.ts, D880); the bar no longer shows it
 * (D913 §1). Dropped when drawn once the server says it was finished, here or elsewhere, or that it
 * can no longer play (D787 §1), but kept while its node is away (D787 §13); kept after a failed
 * start. On a Play page the page's way back stands in its place (P1–P3), whatever the server says of
 * the film (usePageWayBack).
 */

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { emptyDeviceFilm, useDeviceFilm, type DeviceFilm } from "./device-film.ts";
import { readTitle, titleKey } from "./item-detail.ts";
import "./now-playing-words.ts";
import { useOpenPlayWayBack, type PlayWayBack } from "./play-way-back.ts";
import { ApiProblem } from "./problem.ts";
import type { Resource } from "./resource.ts";
import { useServices } from "./services.ts";
import { useTitleReadIfAny, type TitleDetail } from "./title-read.ts";
import { readAgain } from "./use-resource.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

/** The film this device played, as Local devices draws it. */
export interface ShownDeviceFilm {
  readonly film: DeviceFilm;
  readonly title: TitleDetail;
}

/** The open Play page's way back, as Local devices draws it, with the title it plays as where read. */
export interface ShownPageWayBack {
  readonly wayBack: PlayWayBack;
  /** The title as the server last answered, playable or not; undefined while unread or unreadable. */
  readonly title: TitleDetail | undefined;
}

/**
 * The open Play page's way back, where isWanted: drawn whatever the server says of the film or the
 * bar's film, so no state of the player is left without one (D787 §12, "Who has no ‹ in the bar").
 * The owner, 2026-12-24: a server restarting under a playing film said its node was away, the bar
 * dropped the film (D787 §1) and took the page's one way back with it. The title's poster and name
 * are drawn once it is read, and come back with the read that answers after a failed one.
 */
export function usePageWayBack(isWanted: boolean): ShownPageWayBack | undefined {
  const open = useOpenPlayWayBack();
  const wayBack = isWanted ? open : undefined;
  const title = useTitleReadIfAny(wayBack?.itemId);
  if (wayBack === undefined) {
    return undefined;
  }
  const isRead = title.state === "loaded" && title.value?.id === wayBack.itemId;
  return { wayBack, title: isRead ? title.value : undefined };
}

/**
 * Whether the server's answer on film's title says the bar drops it: finished, or unplayable for any
 * reason but its node away, which a server just restarted says of every node (D787 §13).
 */
function isDroppedBy(film: DeviceFilm, title: TitleDetail): boolean {
  if (title.unavailable !== undefined && title.unavailable.reason !== "nodeAway") {
    return true;
  }
  return film.playCountAtStart !== undefined && (title.playCount ?? 0) > film.playCountAtStart;
}

/**
 * The film this device played, where isWanted and there is one the server still plays and has not
 * seen finished since it started: read afresh each time a film's last report lands in the tab.
 */
export function useShownDeviceFilm(isWanted: boolean): ShownDeviceFilm | undefined {
  const { film, reportsLanded } = useDeviceFilm();
  const itemId = isWanted ? film?.itemId : undefined;
  const title = useTitleReadIfAny(itemId);
  useReadAgainAsReportsLand(itemId, reportsLanded);
  const verdict = film === undefined ? "unread" : verdictOn(film, title);
  const droppedFileId = isWanted && verdict === "dropped" ? film?.fileId : undefined;
  useEffect(() => {
    if (droppedFileId !== undefined) {
      emptyDeviceFilm(droppedFileId);
    }
  }, [droppedFileId]);
  if (film === undefined || typeof verdict === "string") {
    return undefined;
  }
  return { film, title: verdict };
}

/**
 * The server's verdict on film from its title's read: the title where the bar keeps it, "dropped"
 * where it was finished, can no longer play or is gone, "unread" while it is read or could not be.
 */
function verdictOn(
  film: DeviceFilm,
  title: Resource<TitleDetail | undefined>,
): TitleDetail | "dropped" | "unread" {
  if (title.state === "failed") {
    const isGone = title.cause instanceof ApiProblem && title.cause.code === "notFound";
    return isGone ? "dropped" : "unread";
  }
  if (title.state !== "loaded" || title.value?.id !== film.itemId) {
    return "unread";
  }
  return isDroppedBy(film, title.value) ? "dropped" : title.value;
}

/** Reads the title again as each of a film's last reports lands (deviceFilmReported). */
function useReadAgainAsReportsLand(itemId: number | undefined, reportsLanded: number): void {
  const { api } = useServices();
  useEffect(() => {
    if (itemId === undefined || reportsLanded === 0) {
      return;
    }
    readAgain(titleKey(itemId), async () => await readTitle(api, itemId));
  }, [api, itemId, reportsLanded]);
}

/** Where the film's file stands, as the server last heard; 0 where it holds none. */
export function resumeOf(title: TitleDetail, fileId: number): number {
  for (const version of title.versions ?? []) {
    for (const file of version.files ?? []) {
      if (file.id === fileId) {
        return file.resumePositionMs ?? 0;
      }
    }
  }
  return 0;
}

/** The video's place and length, live: following its play and a seek at once (P5). */
export function useVideoTimes(video: VideoElement | undefined): {
  readonly positionMs: number;
  readonly durationMs: number;
} {
  const [times, setTimes] = useState({ positionMs: 0, durationMs: 0 });
  useEffect(() => {
    if (video === undefined) {
      return undefined;
    }
    const follow = (): void => {
      const durationMs = Number.isFinite(video.duration) ? video.duration * 1000 : 0;
      setTimes({ positionMs: video.currentTime * 1000, durationMs });
    };
    follow();
    const events = ["timeupdate", "seeking", "durationchange", "loadedmetadata"] as const;
    for (const event of events) {
      video.addEventListener(event, follow);
    }
    return () => {
      for (const event of events) {
        video.removeEventListener(event, follow);
      }
    };
  }, [video]);
  return times;
}

/** The bar's name of the title: a film's own, an episode's as its show, season and number. */
export function useTitleName(): (title: TitleDetail) => string {
  const { t } = useTranslation();
  return (title) =>
    title.episode === undefined
      ? title.name
      : t("nowPlaying.wayBackEpisode", {
          show: title.episode.seriesName,
          season: title.episode.seasonNumber,
          episode: title.episode.episodeNumber,
        });
}
