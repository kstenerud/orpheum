// SPDX-License-Identifier: MPL-2.0

import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { useEffect, useRef } from "react";

import { loseOwnSession } from "./my-playing.ts";
import type { Navigation } from "./navigation.ts";
import { useServices } from "./services.ts";
import { openTakenOver } from "./session-panel-open.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

/**
 * Pauses video once the device's own session is let go (OwnPlays, D829 §3). The session is told
 * nothing of it: its group plays another film by then, whose events a leader never sends
 * (followGroup).
 */
export function usePausesOnceLetGo(letGo: number | undefined, video: VideoElement | null): void {
  useEffect(() => {
    if (letGo !== undefined) {
      video?.pause();
    }
  }, [letGo, video]);
}

/**
 * Lets the session go, its video then paused (usePausesOnceLetGo), once another tab of the device
 * has put another film on in its place (D829 §3): only a session seen playing this page's film and
 * then another, so a page opened on a film the session does not play yet puts its own on
 * (useLeadingPlayer).
 */
export function useLetsGoAsAnotherTabReplacesIt(seen: {
  readonly snapshot: TogetherSnapshot | undefined;
  readonly fileId: number;
  readonly onLetGo: () => void;
}): void {
  const { snapshot, fileId, onLetGo } = seen;
  const sessionsFileId = snapshot?.status === "connected" ? (snapshot.group?.fileId ?? 0) : 0;
  const hasPlayedOursRef = useRef(false);
  useEffect(() => {
    if (sessionsFileId === fileId) {
      hasPlayedOursRef.current = true;
    } else if (sessionsFileId !== 0 && hasPlayedOursRef.current) {
      hasPlayedOursRef.current = false;
      onLetGo();
    }
  }, [sessionsFileId, fileId, onLetGo]);
}

/**
 * Goes home once another device of the person's took this one's film over (D872 §5): the server ends
 * the device's hold on its own session as moved away, its video then paused, the session led no more
 * (loseOwnSession), and the home page says which device took it over, with Take back, of the session
 * the film went into where the server names one: the one that device hosts (D875 §6).
 */
export function useGoesHomeOnceTakenOver(seen: {
  readonly snapshot: TogetherSnapshot | undefined;
  readonly sessionId: number;
  readonly video: VideoElement | null;
}): void {
  const { navigation } = useServices();
  const { snapshot, sessionId, video } = seen;
  const isTakenOver = snapshot?.status === "ended" && snapshot.endReason === "movedAway";
  const device = snapshot?.endMovedTo;
  const into = snapshot?.endMovedInto;
  useEffect(() => {
    if (!isTakenOver) {
      return;
    }
    video?.pause();
    goesHomeTakenOver(navigation, sessionId, { device, into });
  }, [isTakenOver, device, into, sessionId, video, navigation]);
}

/**
 * Goes home once another device of the person's took back the film this device's session, hosted as
 * Watch Together, took over from it (D875 §6): the session plays nothing, its guests staying and the
 * device still its host, so it is kept, its video paused; the home page says which device took the
 * film, with Take back, of that device's own session, which the server names.
 */
export function useGoesHomeOnceFilmTaken(seen: {
  readonly snapshot: TogetherSnapshot | undefined;
  readonly video: VideoElement | null;
}): void {
  const { navigation } = useServices();
  const { snapshot, video } = seen;
  const taken = snapshot?.status === "connected" ? snapshot.filmTaken : undefined;
  useEffect(() => {
    if (taken === undefined) {
      return;
    }
    video?.pause();
    navigation.go({ screen: "home" });
    navigation.whenNoneHeld(() => {
      openTakenOver(taken.sessionId, taken.device === "" ? undefined : taken.device);
    });
  }, [taken, video, navigation]);
}

/**
 * Who took a film over: the device, by its sign-in's name where known, and the session the film went
 * into where it is not the one taken from (D875 §6).
 */
interface TakenBy {
  readonly device: string | undefined;
  readonly into?: number | undefined;
}

/**
 * Goes home from a film another device of the person's took over (D872 §5), the own session sessionId
 * led no more (loseOwnSession), and says there which device, takenBy, took it, with Take back of the
 * session the film is in: from the player (useGoesHomeOnceTakenOver) and from a cast it ended
 * (useGoesHomeOnceCastTakenOver).
 */
export function goesHomeTakenOver(
  navigation: Navigation,
  sessionId: number,
  takenBy: TakenBy,
): void {
  loseOwnSession(sessionId);
  navigation.go({ screen: "home" });
  // Once home: an entry held over the player (useBrowserBackAnswered) is stepped off first, and
  // the move home would close a dialog opened before it (useClosesThePanelAsThePageMoves).
  navigation.whenNoneHeld(() => {
    openTakenOver(takenBy.into ?? sessionId, takenBy.device);
  });
}
