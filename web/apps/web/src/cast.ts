// SPDX-License-Identifier: MPL-2.0

/**
 * The server's casts between a person's own devices (D337), each a session with a device while it
 * lasts (D364): starting one, playing in it, its receiver's Use, the ones this device sends or
 * receives, moving one on to the next episode, and ending one.
 */

import { moveCast, type CastMove } from "@orpheum/sdk/cast-moves";
import { castPlaysNothing } from "@orpheum/sdk/cast-plays-nothing";
import type { Api } from "@orpheum/sdk/client";
import type { components } from "@orpheum/sdk/gen/api";

import { browserStorage, tabStorage } from "./browser-storage.ts";
import { idempotent, newIdempotencyKey } from "@orpheum/sdk/idempotent";
import { ApiProblem, dataOrThrow } from "./problem.ts";
import type { ReopenAt } from "./reopen.ts";
import { startPositionMsOf, type PlayStart } from "./router.ts";
import {
  forgetCastMemberships,
  keepCastMembership,
  readCastMemberships,
  readMembership,
} from "./together-storage.ts";
import { handAnswer } from "./use-resource.ts";

/**
 * A cast as one of its devices sees it, with this device's credential for the session it is in, and
 * that session's id, which the tab keeps and sends back (castMembershipsHeader).
 */
export type Cast = components["schemas"]["CastBody"];

/** The header a cast request sends back the tab's kept cast memberships in. */
export const castMembershipsHeaderName = "Orpheum-Cast-Memberships";

/**
 * The header's parameters for the cast memberships this tab keeps: each cast's id, session and
 * credential, so the server hands the same credential back while the cast stays in that session (the
 * owner, 2026-12-03); none where it keeps none. A header, never the URL: the credential is a secret.
 */
function castMembershipsHeader(): {
  readonly header?: { readonly [castMembershipsHeaderName]: string };
} {
  const kept = readCastMemberships(tabStorage());
  if (kept.size === 0) {
    return {};
  }
  const pairs = [...kept].map(
    ([castId, each]) => `${String(castId)}:${String(each.sessionId)}:${each.credential}`,
  );
  return { header: { [castMembershipsHeaderName]: pairs.join(", ") } };
}

/** Keeps, in this tab, the credential and session cast was answered with, where it names a session. */
function keepCastAnswered(cast: Cast): void {
  if (cast.sessionId !== undefined && cast.sessionId > 0 && cast.membershipCredential !== "") {
    keepCastMembership(tabStorage(), cast.castId, {
      sessionId: cast.sessionId,
      credential: cast.membershipCredential,
    });
  }
}

/**
 * Why a device ends a cast: Stop casting here on the receiver, Stop casting on the sender; or a
 * receiver that never took it (unanswered), as its sender gives up on it. A receiver built before
 * D468 still sends its person's Not now (declined) or no answer (D358 §3, §4, D446 §1). The server's
 * own list, so no reason it refuses is sent.
 */
export type CastEnd = components["schemas"]["EndCastInputBody"]["reason"];

/** Where a cast stood as it ended. */
export type CastEnded = components["schemas"]["EndCastOutputBody"];

/** What a cast plays: a film, from where start says (PlayStart). */
export interface CastFilm {
  readonly fileId: number;
  /** The title it was opened from, which it plays as (B0 question 20); undefined for the first. */
  readonly itemId?: number | undefined;
  readonly start: PlayStart;
  /** Whether it stands paused here, so a cast started from it opens it paused (the owner, 2026-11-08). */
  readonly isPaused?: boolean | undefined;
  /**
   * This device's own session it stands in, as the person asked for the cast: one taken over by
   * another device as the cast was starting refuses the cast as stale, the take over winning (D875
   * §17, isTakenOverMeanwhile). Undefined for none known.
   */
  readonly fromSessionId?: number | undefined;
}

/** film as asked for from this device's own session fromSessionId, undefined for none known (D875 §17). */
export function castFromSession(
  film: CastFilm | undefined,
  fromSessionId: number | undefined,
): CastFilm | undefined {
  return film === undefined || fromSessionId === undefined ? film : { ...film, fromSessionId };
}

/**
 * Whether cause is the refusal of a cast asked for from this device's own session, taken over by
 * another device as it was starting (D875 §17): said nowhere, as the take over is said on its own.
 */
export function isTakenOverMeanwhile(cause: unknown): boolean {
  return cause instanceof ApiProblem && cause.code === "stale";
}

/** A film's fields in a cast request: none for nothing, the receiver ready (D364 §5). */
function filmFields(film: CastFilm | undefined): {
  readonly fileId?: number;
  readonly itemId?: number;
  readonly positionMs?: number;
} {
  if (film === undefined) {
    return {};
  }
  const positionMs = startPositionMsOf(film.start);
  return {
    fileId: film.fileId,
    ...(film.itemId === undefined ? {} : { itemId: film.itemId }),
    ...(positionMs === undefined ? {} : { positionMs: Math.max(0, Math.round(positionMs)) }),
  };
}

/**
 * Starts casting from this device to toDeviceId, another of the person's connected now: a session
 * with it (D364), playing film, the video playing here as it starts (§1), or nothing for undefined.
 * A page that is a Watch Together guest's, hosting nothing, says its membership, whose part the
 * receiver takes, following the group (D371 §4): the person's own device joined as a guest of the
 * session they host casts as its guest, not as their host's player (VQ193). The cast's answer, with
 * its credential, is handed to its remote (myCastsKey), which so asks nothing to join it (D478). A
 * film asked for from this device's own session names it, refused if taken over meanwhile (D875 §17).
 */
export async function startCast(
  api: Api,
  toDeviceId: number,
  film: CastFilm | undefined,
): Promise<Cast> {
  const guests =
    readMembership(tabStorage(), "host") === undefined
      ? readMembership(browserStorage(), "viewer")
      : undefined;
  const started = dataOrThrow(
    await api.POST("/me/casts", {
      body: {
        toDeviceId,
        ...filmFields(film),
        ...(film?.isPaused === true ? { isPaused: true } : {}),
        ...(guests === undefined ? {} : { togetherCredential: guests.credential }),
        ...(guests === undefined && film?.fromSessionId !== undefined
          ? { fromSessionId: film.fromSessionId }
          : {}),
      },
      ...idempotent(newIdempotencyKey()),
    }),
  );
  keepCastAnswered(started);
  handAnswer(myCastsKey(started.castId), [started]);
  return started;
}

/**
 * The key the remote of the cast castId reads this device's casts by (useResource): a cast started
 * here hands its answer to it, and only a page loaded anew lists the casts (D478).
 */
export function myCastsKey(castId: number): string {
  return `my-casts/${String(castId)}`;
}

/** Plays film on the receiver of the cast castId (D364 §3), and says the cast as it is now. */
export async function playInCast(api: Api, castId: number, film: CastFilm): Promise<Cast> {
  return dataOrThrow(
    await api.POST("/me/casts/{id}/play", {
      params: { path: { id: castId }, ...castMembershipsHeader() },
      body: filmFields(film),
      ...idempotent(newIdempotencyKey()),
    }),
  );
}

/**
 * Has the cast castId play nothing, its receiver ready for the next video (D364 §5), by the SDK's
 * castPlaysNothing, which a Chromecast asks it by too, carrying this tab's memberships and a click's
 * key; says the cast as it is now.
 */
export async function playNothingInCast(api: Api, castId: number): Promise<Cast> {
  return await castPlaysNothing(api, castId, {
    ...castMembershipsHeader(),
    ...idempotent(newIdempotencyKey()),
  });
}

/** Takes, on its receiver, the cast castId, at once as it is handed, asking nothing (D468 §1). */
export async function acceptCast(api: Api, castId: number): Promise<Cast> {
  return dataOrThrow(
    await api.POST("/me/casts/{id}/accept", {
      params: { path: { id: castId }, ...castMembershipsHeader() },
      ...idempotent(newIdempotencyKey()),
    }),
  );
}

/**
 * The casts this device sends or receives, each with a credential for it: the one this tab keeps for
 * it while the cast stays in its session, else a new one, which the tab keeps in its place. A cast
 * this tab kept one for as it asked that is not listed has ended: its membership is forgotten.
 */
export async function listMyCasts(api: Api): Promise<Cast[]> {
  const asked = readCastMemberships(tabStorage());
  const casts =
    dataOrThrow(await api.GET("/me/casts", { params: castMembershipsHeader() })).casts ?? [];
  for (const cast of casts) {
    keepCastAnswered(cast);
  }
  const listed = new Set(casts.map((cast) => cast.castId));
  forgetCastMemberships(
    tabStorage(),
    [...asked.keys()].filter((castId) => !listed.has(castId)),
  );
  return casts;
}

/**
 * The server's answers to this tab's asks to end a cast, kept by cast so the cast's remote, whose
 * page learns of the end on its own channel, can take the film over from where the server said it
 * stood (D549 §2): an answer undefined where the ask failed.
 */
const endAnswers = new Map<number, Promise<ReopenAt | undefined>>();

/** Why this tab asked to end each cast it has asked to end, kept until its answer is taken. */
const endsAsked = new Map<number, CastEnd>();

/**
 * Why this tab asked to end the cast castId, where it asked and its answer is not yet taken
 * (takeEndAnswerOf); undefined where it asked nothing: the end was the receiver's, the server's or
 * another tab's (D552 §4).
 */
export function endAskedOf(castId: number): CastEnd | undefined {
  return endsAsked.get(castId);
}

/**
 * Where the server said the cast castId stood as this tab's ask to end it was answered, paused where
 * it did not play; its answer still awaited, awaiting it. Undefined where this tab asked for no end
 * (the receiver's, the server's), or the ask failed. Read once: the answer is forgotten with it.
 */
export function takeEndAnswerOf(castId: number): Promise<ReopenAt | undefined> | undefined {
  const answer = endAnswers.get(castId);
  endAnswers.delete(castId);
  endsAsked.delete(castId);
  return answer;
}

/** Ends the cast castId, saying why, and says where it stood (kept too: takeEndAnswerOf). */
export async function endCast(api: Api, castId: number, reason: CastEnd): Promise<CastEnded> {
  const asked = api
    .POST("/me/casts/{id}/end", {
      params: { path: { id: castId } },
      body: { reason },
      ...idempotent(newIdempotencyKey()),
    })
    .then((answer) => dataOrThrow(answer))
    .then((ended) => {
      forgetCastMemberships(tabStorage(), [castId]);
      return ended;
    });
  endsAsked.set(castId, reason);
  endAnswers.set(
    castId,
    asked.then(
      // A cast that played nothing stands nowhere: the film opens where the person left it (D752 §13).
      (ended) =>
        ended.positionMs === undefined
          ? undefined
          : { positionMs: ended.positionMs, isPaused: !ended.isPlaying },
      () => undefined,
    ),
  );
  return await asked;
}

/**
 * Ends the cast castId as endCast does, tried once more where the first try fails: a request lost on
 * a connection that has just dropped, the next going on its replacement (principles §28; the owner,
 * 2026-11-03). A cast the server no longer has is ended, answering undefined: nothing is left to
 * end. Fails where both tries do, for the person to be told.
 */
export async function endCastRetrying(
  api: Api,
  castId: number,
  reason: CastEnd,
): Promise<CastEnded | undefined> {
  const ending = (): Promise<CastEnded | undefined> =>
    endCast(api, castId, reason).catch(undefinedIfGone);
  return await ending().catch(ending);
}

/** Takes a refusal that the cast is gone as its end, answering undefined; rethrows any other. */
function undefinedIfGone(cause: unknown): undefined {
  if (cause instanceof ApiProblem && cause.code === "notFound") {
    return undefined;
  }
  throw cause;
}

/**
 * Moves the cast castId on to what plays after its film, the next episode, which its receiver is
 * handed (plans/up-next.md), and says the cast as it is now.
 */
export async function moveCastOn(api: Api, castId: number): Promise<Cast> {
  return await movedCast(api, castId, "next");
}

/**
 * Moves the cast castId back to what plays before its film, its previous episode, as moveCastOn moves
 * it on (D471 §1); rejects where nothing that can be read now plays before it.
 */
export async function moveCastBack(api: Api, castId: number): Promise<Cast> {
  return await movedCast(api, castId, "previous");
}

/**
 * The cast castId moved along its film's sequence by move, by the SDK's moveCast, which a Chromecast
 * asks it by too (D858), carrying this tab's memberships and a click's key.
 */
async function movedCast(api: Api, castId: number, move: CastMove): Promise<Cast> {
  return await moveCast(api, castId, {
    move,
    ...castMembershipsHeader(),
    ...idempotent(newIdempotencyKey()),
  });
}
