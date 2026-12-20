// SPDX-License-Identifier: MPL-2.0

/**
 * What plays elsewhere, as the bar shows it (now-playing-bar.tsx): read from the cast's
 * session and the Watch Together session as the Play page's remote reads them (castee-session.tsx,
 * remote-source.ts), one source of where the film stands and one way to command it; and a film
 * playing here in picture-in-picture from its video, as its Play page's controls read it.
 */

import "./now-playing-words.ts";
import "./cast-words.ts";

import type { CastSending } from "@orpheum/sdk/live-connection";
import type { TFunction } from "i18next";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import { useReceiverHeard } from "./cast-remote-heard.ts";
import { useCastSession } from "./castee-cast-end.ts";
import { filmOn, useHostedPanel, useRemoteTitle, type CastOn } from "./castee-film.tsx";
import { useLive } from "./page-live.ts";
import type { KeptInPictureInPicture } from "./picture-in-picture-kept.ts";
import type { PlayerSource } from "./playback-target.ts";
import type { Route } from "./router.ts";
import { useRemoteSource } from "./remote-source.ts";
import { useToken } from "./services.ts";
import { useTitleReadIfAny } from "./title-read.ts";
import { useOverWhenEnded } from "./together-group-plays.ts";
import { useSessionEnd } from "./together-session-end.ts";
import {
  mayDo,
  othersShown,
  useSessionState,
  type SessionPerson,
  type SessionState,
} from "./session-store.ts";
import { membershipHeaders, type Membership } from "./together-storage.ts";
import { sessionMovesOf, useTogetherAroundRead } from "./together-playback.ts";
import { useAroundFile } from "./around-file.ts";
import { useRemoteMoves } from "./cast-remote-moves.ts";
import type { SequenceMoves } from "./player-control.ts";
import { useTogether } from "./use-together.ts";
import { useVideoTarget } from "./video-target.ts";

/** The Watch Together session's part of what plays: whose it is and who is in it. */
interface TogetherPart {
  readonly membership: Membership;
  /** Whether this tab hosts it; a guest's otherwise. */
  readonly isHost: boolean;
  /** The others in it, by name; this person left out. */
  readonly names: readonly string[];
  /** How many people are in it, this person among them. */
  readonly count: number;
  /** Everyone in it, this person among them, as the store has them: the bar's chips. */
  readonly people: readonly SessionPerson[];
}

/** What plays elsewhere: the film, where it stands and its commands, and the parts that are on. */
export interface Playing {
  /** The film's name, or the words for a film not named, or for nothing playing. */
  readonly title: string;
  /** The film's file; 0 while nothing plays. */
  readonly fileId: number;
  readonly posterSha256: string | undefined;
  readonly source: PlayerSource;
  /** Whether it is as the server last said it, this device reconnecting. */
  readonly isLastHeard: boolean;
  readonly cast: CastSending | undefined;
  readonly together: TogetherPart | undefined;
  /** The very Play page it returns to, where it has one: a film's kept in picture-in-picture. */
  readonly returnTo?: Route | undefined;
  /** Its ⏮ and ⏭ where it has a queue (D766 §B6); undefined for a film alone. */
  readonly moves: SequenceMoves | undefined;
}

/** The session's part as the store has it (session-store.ts): nobody else until it is heard. */
function togetherPartOf(
  t: TFunction,
  part: { readonly membership: Membership; readonly isHost: boolean },
  session: SessionState | undefined,
): TogetherPart {
  const { membership, isHost } = part;
  const people = session?.people ?? [];
  return {
    membership,
    isHost,
    names: othersShown(t, people),
    count: Math.max(1, people.length),
    people,
  };
}

/** A guest's rights over the session's film, on its source: a link may give neither. */
function withRights(source: PlayerSource, session: SessionState | undefined): PlayerSource {
  return session === undefined || session.isHost
    ? source
    : {
        ...source,
        canSeek: mayDo(session.you, "seek"),
        canPlayPause: mayDo(session.you, "playPause"),
        canNext: mayDo(session.you, "next"),
      };
}

/**
 * The cast sent as what plays: its film as its remote shows it (filmOn), commanded in the session
 * this tab hosts while it hosts one, else in the cast's own (D364 §11), standing still while its
 * receiver is not heard (D550); with the session's part where its person hosts one or is a guest.
 */
export function useCastPlaying(
  sent: CastSending,
  hosting: Membership | undefined,
  viewing: Membership | undefined,
): Playing {
  const { t } = useTranslation();
  const { isSendingToldNow } = useLive();
  const cast = useCastSession(sent.castId);
  const hosted = useHostedPanel();
  const on = filmOn(sent, cast.snapshot, () => undefined);
  const isHeard = useReceiverHeard(sent, cast.snapshot);
  const worked = hosted ?? cast;
  const workedSession = useSessionState(
    hosted === undefined ? cast.credential : hosting?.credential,
  );
  const source = useRemoteSource({
    snapshot: worked.snapshot,
    connection: worked.connection,
    durationMs: on.durationMs,
    isHeard,
  });
  const { art } = useRemoteTitle(cast.casts, on);
  const around = useAroundFile(on.fileId, on.fileId !== 0);
  const castsMoves = useRemoteMoves(sent, around);
  return {
    title: castTitle(t, on),
    fileId: on.fileId,
    posterSha256: art?.posterSha256 ?? undefined,
    source: withRights(source, workedSession),
    isLastHeard: !isSendingToldNow,
    cast: sent,
    together: togetherOfACast(t, { hosting, viewing }, workedSession),
    moves:
      hosted?.connection === undefined ? castsMoves : sessionMovesOf(hosted.connection, around),
  };
}

/** The session's part beside a cast: the one hosted here, else the one the cast took a guest's part in. */
function togetherOfACast(
  t: TFunction,
  memberships: {
    readonly hosting: Membership | undefined;
    readonly viewing: Membership | undefined;
  },
  session: SessionState | undefined,
): TogetherPart | undefined {
  const { hosting, viewing } = memberships;
  if (hosting !== undefined) {
    return togetherPartOf(t, { membership: hosting, isHost: true }, session);
  }
  return viewing === undefined
    ? undefined
    : togetherPartOf(t, { membership: viewing, isHost: false }, session);
}

/** A cast's film's name: that nothing plays, the name it was sent with, else "A film". */
function castTitle(t: TFunction, on: CastOn): string {
  if (on.fileId === 0) {
    return t("nowPlaying.nothing");
  }
  return on.itemName === "" ? t("cast.aFilm") : on.itemName;
}

/** What a session's film is known by. */
type SessionFilm = Pick<Playing, "title" | "fileId" | "posterSha256"> & {
  readonly durationMs: number;
};

/**
 * What a session's film is known by, as its group names it for every member, a guest by link alone
 * who reads no title among them (D762): its name, else "A film", its poster and its length.
 */
function useSessionFilm(session: SessionState | undefined): SessionFilm {
  const { t } = useTranslation();
  const position = session?.position;
  const fileId = position?.fileId ?? 0;
  if (position === undefined || fileId === 0) {
    return { title: t("nowPlaying.nothing"), fileId, posterSha256: undefined, durationMs: 0 };
  }
  return {
    title: position.filmName ?? t("cast.aFilm"),
    fileId,
    posterSha256: position.posterSha256,
    durationMs: position.durationMs ?? 0,
  };
}

/**
 * The session this tab hosts as what plays: its film named by the session's details, read again as
 * the group plays another, commanded over the tab's panel of it. Its end is every page's already
 * (useHostLeavesAsTheSessionEnds): the membership forgotten, the bar goes.
 */
export function useHostPlaying(membership: Membership): Playing {
  const { t } = useTranslation();
  const hosted = useHostedPanel();
  const session = useSessionState(membership.credential);
  const film = useSessionFilm(session);
  const source = useRemoteSource({
    snapshot: hosted?.snapshot,
    connection: hosted?.connection,
    durationMs: film.durationMs,
  });
  // The host's own account reads what plays around, in its own ordering, as the session's does.
  const around = useAroundFile(film.fileId, film.fileId !== 0);
  return {
    ...film,
    source,
    isLastHeard: session?.status === "reconnecting",
    cast: undefined,
    together: togetherPartOf(t, { membership, isHost: true }, session),
    moves: hosted?.connection === undefined ? undefined : sessionMovesOf(hosted.connection, around),
  };
}

/**
 * The session its person joined as a guest as what plays, read by a panel of it, which plays
 * nothing: its film by the title the group names, where it names one, commanded as the guest's link
 * allows. Ended, it ends here as on any signed-in page of a guest's (useSessionEnd): the membership
 * forgotten, the page home and told why.
 */
export function useGuestPlaying(membership: Membership): Playing {
  const { t } = useTranslation();
  const token = useToken();
  const { snapshot, connection } = useTogether({
    credential: membership.credential,
    sessionToken: token,
    role: "panel",
  });
  const { over } = useSessionEnd(true, undefined);
  // A guest by link alone's own page says why it ended (GuestsWayIn): the bar beside it ending it too
  // forgot the membership first, and their Play page, a guest's no more, asked for the sign-in.
  useOverWhenEnded(token === undefined ? undefined : snapshot, over.end, "gone");
  const session = useSessionState(membership.credential);
  const film = useSessionFilm(session);
  const source = useRemoteSource({ snapshot, connection, durationMs: film.durationMs });
  const canNext = mayDo(session?.you, "next");
  const headers = useMemo(() => membershipHeaders(membership.credential), [membership.credential]);
  const read = useTogetherAroundRead(film.fileId, headers, canNext && film.fileId !== 0);
  const around = read.state === "loaded" ? read.value : undefined;
  return {
    ...film,
    source: withRights(source, session),
    isLastHeard: session?.status === "reconnecting",
    cast: undefined,
    together: togetherPartOf(t, { membership, isHost: false }, session),
    moves: canNext && connection !== undefined ? sessionMovesOf(connection, around) : undefined,
  };
}

/**
 * The film playing alone here in picture-in-picture as what plays (R41): its video's own place and
 * commands, as its Play page's controls have them (useVideoTarget), its title's name and poster
 * where its Play page names its title, and that very page to return to.
 */
export function usePictureInPicturePlaying(kept: KeptInPictureInPicture): Playing {
  const { t } = useTranslation();
  const { route, video } = kept;
  const videoRef = useMemo(() => ({ current: video }), [video]);
  const source = useVideoTarget(videoRef);
  const read = useTitleReadIfAny(route.itemId);
  const title = read.state === "loaded" ? read.value : undefined;
  return {
    title: title?.name ?? t("cast.aFilm"),
    fileId: route.fileId,
    posterSha256: title?.art.posterSha256 ?? undefined,
    source,
    isLastHeard: false,
    cast: undefined,
    together: undefined,
    returnTo: route,
    moves: undefined,
  };
}
