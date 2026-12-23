// SPDX-License-Identifier: MPL-2.0

import type { TogetherConnection } from "@orpheum/sdk/together-connection";
import { createContext, use, useMemo, useSyncExternalStore, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { SequenceMoves } from "./player-control.ts";
import type { UpNext } from "./around-file.ts";
import { CommandRightsContext, useVideoTarget } from "./video-target.ts";
import { usePlayerCommands } from "./player-commands.ts";
import { useToldControlGiven } from "./together-control-given.ts";
import { sessionMovesOf, useTogetherAroundRead } from "./together-playback.ts";
import { TargetUpNext, useMovesCommands } from "./up-next.tsx";
import type { OfferPlace } from "./offer-place.ts";
import type { FilmParts } from "./film-parts.ts";

/**
 * A guest's page heading, said and not shown, a guest by link's as a signed-in guest's: the bar is
 * their top bar, and its pill says the session is on (the owner, 2026-12-21; D752 §4).
 */
export function GuestTopBar(): JSX.Element {
  const { t } = useTranslation();
  return (
    <h1 className="together-viewer__heading together-viewer__heading--said">
      {t("together.viewerHeading")}
    </h1>
  );
}

/** What a guest may put on from their film: the episode before or after it, and Up next's. */
interface GuestsMoves {
  readonly moves: SequenceMoves;
  readonly upNext: UpNext | undefined;
  /** Where the film's credits start, which Up next is offered from (D139). */
  readonly creditsStartMs: number | undefined;
}

const GuestMovesContext = createContext<GuestsMoves | undefined>(undefined);

/** What the guest's player may do, by the membership's rights. */
interface GuestsCommandsProps {
  readonly connection: TogetherConnection;
  readonly fileId: number;
  /** The membership's authorization, by which Up next is read. */
  readonly headers: Readonly<Record<string, string>>;
  readonly creditsStartMs: number | undefined;
  readonly children: ReactNode;
}

/**
 * The Play page's controls given only what the guest's link allows (D271 §4, D555 §10): play and
 * pause, and seeking, by its rights; and for a guest who may put on the episode after or before
 * (D471 §2), ⏮ and ⏭ each where there is one, as the host's own bar draws them (D407 §2), each
 * putting it on for everyone. Any other guest asks nothing of Up next.
 */
export function GuestsCommands(props: GuestsCommandsProps): JSX.Element {
  // Read as the roster says them, which the host changes as the guest watches (R24, D752 §7).
  const { connection } = props;
  const { canPlayPause, canSeek, canNext } = useSyncExternalStore(
    connection.subscribe,
    () => connection.snapshot().rights,
  );
  const rights = useMemo(
    () => ({ canPlayPause, canSeek, canNext }),
    [canPlayPause, canSeek, canNext],
  );
  useToldControlGiven(canPlayPause || canSeek || canNext);
  return (
    <CommandRightsContext value={rights}>
      {canNext ? <ReadsGuestsMoves {...props} /> : props.children}
    </CommandRightsContext>
  );
}

/** The guest's moves, read once from GET /together/up-next for its film (GuestsCommands). */
function ReadsGuestsMoves(props: GuestsCommandsProps): JSX.Element {
  const { connection, headers, creditsStartMs } = props;
  const read = useTogetherAroundRead(props.fileId, headers);
  const around = read.state === "loaded" ? read.value : undefined;
  const moves = useMemo(
    (): GuestsMoves => ({
      moves: sessionMovesOf(connection, around),
      upNext: around?.upNext,
      creditsStartMs,
    }),
    [connection, around, creditsStartMs],
  );
  return <GuestMovesContext value={moves}>{props.children}</GuestMovesContext>;
}

/** The guest's ⏮ and ⏭, none where its link puts on nothing (GuestsCommands). */
export function useGuestsMoves(): SequenceMoves | undefined {
  return use(GuestMovesContext)?.moves;
}

/**
 * The episode after offered near the film's end as the host's own player offers it, where the Play
 * page draws its own; it puts it on for everyone. It does not count down: only the host's player
 * does (D471, the owner's answers).
 */
export function GuestsUpNext(props: FilmParts & OfferPlace): JSX.Element | null {
  const guestsMoves = use(GuestMovesContext);
  const target = useVideoTarget(props.videoRef, true);
  if (guestsMoves?.upNext === undefined || guestsMoves.moves.next === undefined) {
    return null;
  }
  return (
    <TargetUpNext
      key={guestsMoves.upNext.episode.fileId}
      target={target}
      upNext={guestsMoves.upNext}
      isAutoplayOn={false}
      creditsStartMs={guestsMoves.creditsStartMs}
      isOverlayFull={props.isOverlayFull}
      onOffered={props.onOffered}
      onPlay={guestsMoves.moves.next}
    />
  );
}

/** A guest's moves where its link puts on no episode before or after: none. */
const noMoves: SequenceMoves = {};

/**
 * The guest's keys, the Play page's own (usePlayerCommands, useMovesCommands), each doing what its
 * button does for the guest (D557 §6): play and pause, and the steps, only where the link gives them,
 * as only then are their buttons drawn; ⏮ and ⏭ where it puts on the episode before or after; the
 * volume, mute and full screen always, as the guest's 🔊 and full screen are always drawn.
 */
export function useGuestsKeys(video: HTMLVideoElement, moves: SequenceMoves | undefined): void {
  const rights = use(CommandRightsContext);
  const tracks = useMovesCommands(moves ?? noMoves);
  usePlayerCommands(video, tracks, rights);
}
