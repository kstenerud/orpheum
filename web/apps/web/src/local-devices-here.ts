// SPDX-License-Identifier: MPL-2.0

/**
 * What this device knows of itself for Local devices (D875; plans/local-devices.md §1): This device's
 * row is drawn from it, not from the core's list, which can leave it out while a film is open here.
 * Its film is the one it casts, else the Play page's, else the one it takes a cast of, else the one
 * the core lists it with, else, Idle, the one the bar shows it last played (D880); and the film a
 * Cast to sends is the Play page's, as Play on sent it (cast-dialog.tsx).
 */

import type { CastSending, CastToReceive } from "@orpheum/sdk/live-messages";
import { useTranslation } from "react-i18next";

import { useIsOnAirPlay } from "./airplay-here.ts";
import type { CastFilm } from "./cast.ts";
import { isCasteeWaitingForOKIn } from "./castee-target.ts";
import type { Here, ShownFilm } from "./local-devices.ts";
import type { LocalDevice } from "./my-playing.ts";
import {
  resumeOf,
  usePageWayBack,
  useShownDeviceFilm,
  useTitleName,
  useVideoTimes,
  type ShownPageWayBack,
} from "./now-playing-device-film.ts";
import { useLive } from "./page-live.ts";
import { isPausedHere, isTheGroupsFilmShown, positionPlayedHere } from "./playing-here.ts";
import { startAtOrResume } from "./router.ts";
import { useMyCastsRead } from "./my-casts-read.ts";
import { useRoute, useToken } from "./services.ts";
import { othersShown } from "./session-store.ts";
import { useCompany, useSessionHere } from "./together-membership.ts";
import { useTogether } from "./use-together.ts";

/** The film a listed device has open, as a row draws it; none for none. */
function listedFilmOf(device: LocalDevice | undefined): ShownFilm | undefined {
  const film = device?.film;
  return film === undefined
    ? undefined
    : {
        fileId: film.fileId,
        title: film.filmName,
        posterSha256: film.posterSha256,
        stillSha256: film.stillSha256,
        positionMs: film.positionMs,
        durationMs: film.durationMs,
        isPlaying: film.isPlaying,
      };
}

/**
 * The film this device casts, where its receiver has one: named and shown in a poster's place as the
 * cast names it (D876), standing and playing or paused where the receiver's listed entry says
 * (listed.receiver), else where the core lists this device with it (listed.own: a Chromecast is
 * listed nowhere, and its sender reports for it), else at its start.
 */
function sentFilmOf(
  sending: CastSending | undefined,
  listed: { readonly receiver: LocalDevice | undefined; readonly own: LocalDevice | undefined },
): ShownFilm | undefined {
  if (sending === undefined || sending.fileId === 0) {
    return undefined;
  }
  const own = listedFilmOf(listed.own);
  const there: ShownFilm = listedFilmOf(listed.receiver) ??
    (own?.fileId === sending.fileId ? own : undefined) ?? {
      fileId: sending.fileId,
      title: sending.itemName,
      positionMs: 0,
      durationMs: 0,
      isPlaying: true,
    };
  return {
    ...there,
    fileId: sending.fileId,
    title: sending.itemName,
    posterSha256: sending.posterSha256 ?? there.posterSha256,
    stillSha256: sending.noPosterStillSha256 ?? there.stillSha256,
    durationMs: sending.durationMs === 0 ? there.durationMs : sending.durationMs,
  };
}

/** The film a cast this device takes plays, as its sender named it, where it has one yet. */
function receivedFilmOf(receiving: CastToReceive | undefined): ShownFilm | undefined {
  if (receiving === undefined || receiving.fileId === 0) {
    return undefined;
  }
  return {
    fileId: receiving.fileId,
    title: receiving.itemName,
    positionMs: receiving.positionMs ?? 0,
    durationMs: 0,
    isPlaying: receiving.isPaused !== true,
  };
}

/** The Play page's film, where this is one, standing where its video does now. */
function usePageFilm(isOnPlay: boolean): ShownFilm | undefined {
  const page: ShownPageWayBack | undefined = usePageWayBack(isOnPlay);
  const times = useVideoTimes(page?.wayBack.video);
  if (page === undefined) {
    return undefined;
  }
  const { fileId } = page.wayBack;
  const { title } = page;
  return {
    fileId,
    title: title?.name ?? "",
    posterSha256: title === undefined ? undefined : title.art.posterSha256,
    stillSha256: title === undefined ? undefined : title.art.noPosterStillSha256,
    positionMs: times.positionMs,
    durationMs: times.durationMs,
    isPlaying: !isPausedHere(fileId),
  };
}

/**
 * The film this device last played, as the idle bar shows it (D787 §1), where isWanted: the row
 * agrees with the bar, the film shown and Idle, until the bar's × takes it out (the owner,
 * 2026-12-29). None for a guest by link, who has no history to read, as in the bar.
 */
function useLastPlayed(isWanted: boolean): ShownFilm | undefined {
  const isGuestByLink = useCompany().kind === "guest";
  const shown = useShownDeviceFilm(isWanted && !isGuestByLink);
  const nameOf = useTitleName();
  if (shown === undefined) {
    return undefined;
  }
  const { film, title } = shown;
  return {
    fileId: film.fileId,
    title: nameOf(title),
    posterSha256: title.art.posterSha256,
    stillSha256: title.art.noPosterStillSha256,
    positionMs: resumeOf(title, film.fileId),
    durationMs: title.runtimeMs ?? 0,
    isPlaying: false,
    isIdle: true,
  };
}

/** Who watches with this device's person while it hosts Watch Together, joined; undefined for none. */
function useGuestsHosted(): { readonly isGuest: boolean; readonly guests: string | undefined } {
  const { t, i18n } = useTranslation();
  const session = useSessionHere();
  if (session === undefined) {
    return { isGuest: false, guests: undefined };
  }
  if (!session.isHost) {
    return { isGuest: true, guests: undefined };
  }
  const others = othersShown(t, session.people);
  return {
    isGuest: false,
    guests:
      others.length === 0
        ? undefined
        : new Intl.ListFormat(i18n.language, { type: "conjunction" }).format(others),
  };
}

/**
 * Whether the receiver of the cast this device sends waits for a press on its own remote, never
 * pressed since it loaded (D468 §2), whether it has not taken the cast yet or took it and loaded
 * again (the owner, 2026-12-28), as it says in the cast's session (D555 §4), which
 * this device joins as its remote meanwhile, as the cast's Play page does (useCastSession): its row
 * says so, not that it connects (plans/local-devices.md §1; the torture walk on staging, 2026-12-28).
 */
function useIsReceiverWaitingForOK(sending: CastSending | undefined): boolean {
  const castId = sending?.castId;
  const [casts] = useMyCastsRead(castId);
  const sent =
    casts.state === "loaded"
      ? casts.value.find((each) => each.castId === castId && each.isSender)
      : undefined;
  const { snapshot } = useTogether({
    credential: sent?.membershipCredential,
    sessionToken: useToken(),
    role: "panel",
  });
  return sent !== undefined && snapshot?.status === "connected" && isCasteeWaitingForOKIn(snapshot);
}

/**
 * What this device knows of itself (Here), from the core's list as last read (listed) and the tab;
 * and the film a Cast to sends: film(), as the pill gives it, else the Play page's at its position, but
 * a guest's group's film (D364 §1, D371 §4).
 */
export function useHere(
  listed: readonly LocalDevice[],
  film: () => CastFilm | undefined,
): { readonly here: Here; readonly castFilm: () => CastFilm | undefined } {
  const route = useRoute();
  const { sending, receiving } = useLive();
  const isOnAirPlay = useIsOnAirPlay();
  const hosted = useGuestsHosted();
  const isReceiverWaitingForOK = useIsReceiverWaitingForOK(sending);
  const fileId = route.screen === "play" ? route.fileId : undefined;
  const itemId = route.screen === "play" ? route.itemId : undefined;
  const pageFilm = usePageFilm(fileId !== undefined);
  const lastPlayed = useLastPlayed(sending === undefined && receiving === undefined);
  const own = listed.find((each) => each.isThisDevice);
  const receiver = listed.find((each) => each.deviceId === sending?.receiverDeviceId);
  const here: Here = {
    film:
      sentFilmOf(sending, { receiver, own }) ??
      pageFilm ??
      receivedFilmOf(receiving) ??
      listedFilmOf(own),
    lastPlayed,
    sending,
    isReceiverWaitingForOK,
    receiving,
    isOnAirPlay,
    isGuest: hosted.isGuest || own?.film?.isSeat === true,
    guests: hosted.guests,
  };
  const castFilm = (): CastFilm | undefined =>
    film() ??
    (fileId === undefined || isTheGroupsFilmShown()
      ? undefined
      : {
          fileId,
          itemId,
          start: startAtOrResume(positionPlayedHere(fileId)),
          isPaused: isPausedHere(fileId),
        });
  return { here, castFilm };
}
