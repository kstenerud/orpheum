// SPDX-License-Identifier: MPL-2.0

/**
 * The cast's moves as its remote's Play page follows them (play-castee.tsx): what plays after and
 * before its film, read once and told, its address following the cast on to another episode, and its
 * leaving for the page above once the cast plays nothing.
 */

import { useEffect, useRef } from "react";

import { useAroundFile, type AroundFile } from "./around-file.ts";
import { useLatest } from "./latest.ts";
import { resumes } from "./router.ts";
import { useServices } from "./services.ts";
import { titleCrumb } from "./upward.ts";

/**
 * What plays after the cast's film and before it, read once for ⏮, ⏭ and Up next (D477 §2), told to
 * onAround as it is read.
 */
export function useAroundTold(
  fileId: number,
  onAround: (around: AroundFile) => void,
): AroundFile | undefined {
  const around = useAroundFile(fileId, true);
  useEffect(() => {
    if (around !== undefined) {
      onAround(around);
    }
  }, [around, onAround]);
  return around;
}

/**
 * Leaves the remote's Play page for the page above it, as a local play leaves at its film's end with
 * nothing next (LeavesAtTheEnd; the owner, 2026-11-17), once the cast that played a film, fileId,
 * plays nothing: its receiver, a browser's or a Chromecast's, has it play nothing at its film's end
 * with nothing after it, waiting ready (D364 §5). The cast goes on, connected, for the next video
 * played from that page; one that played nothing from the start leaves nothing. Where the cast had
 * moved on from the page's film, pageFileId, to another episode, the page leaves for that episode's
 * page, as a local play moved on by Up next does, where episodeOf knows it.
 */
export function useLeavesAtTheCastsEnd(
  played: {
    readonly fileId: number;
    readonly pageFileId: number;
    readonly episodeOf: (fileId: number) => number | undefined;
  },
  /** The page's leaving for the page above it (up-next.tsx's useLeavesForThePageAbove). */
  leave: (() => void) | undefined,
): void {
  const { fileId, pageFileId, episodeOf } = played;
  const { navigation } = useServices();
  const leaveRef = useLatest(leave);
  const episodeOfRef = useLatest(episodeOf);
  const playedRef = useRef(fileId);
  useEffect(() => {
    const played = playedRef.current;
    playedRef.current = fileId;
    if (played === 0 || fileId !== 0) {
      return;
    }
    const episodeId = played === pageFileId ? undefined : episodeOfRef.current(played);
    if (episodeId === undefined) {
      leaveRef.current?.();
      return;
    }
    const page = titleCrumb(episodeId, "");
    navigation.up(page.to, page.isIt);
  }, [fileId, pageFileId, leaveRef, episodeOfRef, navigation]);
}

/**
 * Has the remote's Play page's address follow its cast from the page's film, pageFileId, to the one
 * it moves on to, fileId, by Next, Previous or Up next, in its page's place, as a local play's does
 * (useSequenceMoves), as the episode episodeOf knows it for where it does. A page left at the film
 * the cast had moved on from sent that film on again when loaded again: a phone's page loaded again
 * after its Next put the episode before back on the television (the lead's walk, staging,
 * 2026-11-26). Only a move from the page's own film is followed: a page opened over a cast of
 * another film sends its own on, and the cast's word of the old one is no move.
 */
export function useAddressFollowsTheCast(
  fileId: number,
  pageFileId: number,
  episodeOf: (fileId: number) => number | undefined,
): void {
  const { navigation } = useServices();
  const episodeOfRef = useLatest(episodeOf);
  const playedRef = useRef(fileId);
  useEffect(() => {
    const played = playedRef.current;
    playedRef.current = fileId;
    if (played !== pageFileId || fileId === pageFileId || fileId === 0) {
      return;
    }
    const itemId = episodeOfRef.current(fileId);
    navigation.replace({
      screen: "play",
      fileId,
      ...(itemId === undefined ? {} : { itemId }),
      start: resumes,
    });
  }, [fileId, pageFileId, episodeOfRef, navigation]);
}
