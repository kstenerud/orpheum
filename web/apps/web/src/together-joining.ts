// SPDX-License-Identifier: MPL-2.0

/**
 * Joining a Watch Together session by its link: asking whether the link would admit its holder now
 * (POST /together/join/check), and the join itself (POST /together/join), which answers the
 * membership; and taking back a place that moved away from this device (POST /together/take-back).
 */

import type { components } from "@orpheum/sdk/gen/api";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { tabStorage } from "./browser-storage.ts";
import { idempotent, newIdempotencyKey } from "@orpheum/sdk/idempotent";
import { ApiProblem, dataOrThrow, problemText } from "./problem.ts";
import { useServices } from "./services.ts";
import { noteHostedElsewhere } from "./session-store.ts";
import { offerCastAgain, type CastAgain } from "./together-cast-back.ts";
import { hostOwnSessionHere } from "./together-mine.ts";
import {
  forgetEndedHere,
  keepMembership,
  type Membership,
  type MovedAway,
} from "./together-storage.ts";
import { useRequest } from "./use-request.ts";

/**
 * What a join sends: the link's secret, the name of a new place or moving the link's place here, the
 * membership held, and leaving another session.
 */
type JoinAsked = components["schemas"]["JoinTogetherInputBody"];

/** A join's answer: the session, the membership's credential and its locator. */
type Joined = components["schemas"]["JoinTogetherOutputBody"];

/** The requests that join by a link: the same functions while the server's client is. */
export interface JoinRequests {
  /**
   * Whether the link of secret would admit its holder now: false where the server has no such link
   * (404), true otherwise, a failed asking too; whether its place is on another device already,
   * which a join moves here (D867 §5); and whether it is the signed-in person's own session's, which
   * they cannot join as a guest (409 ownSession, D867 §12).
   */
  readonly checkLink: (secret: string) => Promise<LinkAnswer>;
  /** Joins as asked, with the click's idempotency key; fails with why it was refused. */
  readonly join: (asked: JoinAsked, idempotencyKey: string) => Promise<Joined>;
  /**
   * Takes back the place that moved away from this device by the membership it held here, signed in
   * or not, with the click's idempotency key (D870); fails with why it was refused.
   */
  readonly takeBack: (credential: string, idempotencyKey: string) => Promise<Joined>;
}

/** Asking of a link and joining by it. */
export function useJoinRequests(): JoinRequests {
  const { api } = useServices();
  return useMemo(
    () => ({
      checkLink: async (secret) => {
        try {
          // Keyed as every POST is (D244 §4), though asking twice changes nothing.
          const { data, error, response } = await api.POST("/together/join/check", {
            body: { secret },
            ...idempotent(newIdempotencyKey()),
          });
          return {
            isAdmitted: response.status !== 404,
            isPlaceElsewhere: data?.isPlaceElsewhere === true,
            isOwnSession: error?.error.code === "ownSession",
          };
        } catch {
          return { isAdmitted: true, isPlaceElsewhere: false, isOwnSession: false };
        }
      },
      join: async (asked, idempotencyKey) =>
        offeringCastAgain(
          dataOrThrow(
            await api.POST("/together/join", { body: asked, ...idempotent(idempotencyKey) }),
          ),
        ),
      takeBack: async (credential, idempotencyKey) =>
        offeringCastAgain(
          dataOrThrow(
            await api.POST("/together/take-back", {
              body: { membershipCredential: credential },
              ...idempotent(idempotencyKey),
            }),
          ),
        ),
    }),
    [api],
  );
}

/** joined, its place moved here, the cast the move ended offered again (D871 §8). */
function offeringCastAgain<
  Joined extends { readonly sessionId: number; readonly castAgain?: CastAgain },
>(joined: Joined): Joined {
  offerCastAgain(joined.sessionId, joined.castAgain);
  return joined;
}

/**
 * The server's answer of a link: whether it admits, whether its place is elsewhere already, and
 * whether it is the signed-in person's own session's.
 */
interface LinkAnswer {
  readonly isAdmitted: boolean;
  readonly isPlaceElsewhere: boolean;
  readonly isOwnSession: boolean;
}

/**
 * What the server says of a link before its form shows: whether it admits to a new place, admits by
 * moving its place here from another device ("moves", D867 §5), is the signed-in person's own
 * session's ("own", D867 §12), or is refused; "asking" meanwhile.
 */
export type LinkState = "asking" | "admits" | "moves" | "own" | "refused";

/** A link's state from the server's answer of it. */
function stateOf(answer: LinkAnswer): LinkState {
  if (answer.isOwnSession) {
    return "own";
  }
  if (!answer.isAdmitted) {
    return "refused";
  }
  return answer.isPlaceElsewhere ? "moves" : "admits";
}

/** A link's state. */
export interface LinkRead {
  readonly state: LinkState;
}

/**
 * Whether the link of secret would admit its holder now, asked before its form shows where it may
 * (isJoinShown): one refused, as a link used already in another browser, says so in the form's place
 * rather than once its person filled the form in (the owner, 2026-10-30: "ideally it should tell
 * them right off the bat"; VQ172(3)). An asking that fails otherwise shows the form, whose Join says
 * what is wrong. Its answer also tells a page older than the server's client so as the form shows, and
 * it reloads before its person types (ReloadWhenOutdated), not after the Join, whose tap the reload
 * loses: an iPhone that opened a new link in a tab of the last build joined, loaded again and asked
 * to Tap to continue (the owner's test, 2026-10-13, navigation=reload joinedHere=false). Where
 * Decline sends its guest is the page's dead end's (dead-end.tsx), named once at the start (D807).
 */
export function useLinkState(secret: string, isJoinShown: boolean): LinkRead {
  const { checkLink } = useJoinRequests();
  const [read, setRead] = useState<{ readonly secret: string } & LinkRead>({
    secret,
    state: "asking",
  });
  useEffect(() => {
    if (!isJoinShown) {
      return undefined;
    }
    let isCurrent = true;
    void checkLink(secret).then((answer) => {
      if (isCurrent) {
        setRead({ secret, state: stateOf(answer) });
      }
    });
    return () => {
      isCurrent = false;
    };
  }, [checkLink, secret, isJoinShown]);
  return read.secret === secret ? read : { state: "asking" };
}

/**
 * The membership a join's answer gives: its session, its credential, and the locator a discovery
 * finds it by.
 */
export function membershipOf(joined: {
  readonly sessionId: number;
  readonly membershipCredential: string;
  readonly locator: string;
}): Membership {
  return {
    sessionId: joined.sessionId,
    credential: joined.membershipCredential,
    locator: joined.locator,
  };
}

/** Take back, as the session's end offers it: the press, and its request's state. */
export interface TakeBack {
  readonly isBusy: boolean;
  readonly problem: string | undefined;
  readonly take: () => void;
}

/**
 * Take back, for a guest whose place moved to another device, signed in or not, whoever holds it now
 * (D870, amending D867 §12–13): the membership this device held, moved.credential, presented to take
 * the place back here, asked no question as the move away was (D867 §5), the new membership kept with
 * the link it was joined by, and onBack called, which opens the session again. Undefined where no
 * place moved away.
 */
export function useTakeBack(
  moved: MovedAway | undefined,
  onBack: () => void,
): TakeBack | undefined {
  const { t } = useTranslation();
  const { takeBack } = useJoinRequests();
  const { storage } = useServices();
  const { isBusy, problem, runRequest } = useRequest((cause) =>
    cause instanceof ApiProblem && cause.code === "notFound"
      ? t("together.ended.takeBackGone")
      : problemText(t, cause),
  );
  if (moved === undefined) {
    return undefined;
  }
  return {
    isBusy,
    problem,
    take: () => {
      runRequest(async (idempotencyKey) => {
        const taken = await takeBack(moved.credential, idempotencyKey);
        // The membership held here before, bound again: the server makes no new locator (D871 §3).
        const locator = taken.locator === "" ? (moved.locator ?? "") : taken.locator;
        keepMembership(storage, "viewer", {
          ...membershipOf({ ...taken, locator }),
          ...(moved.link === undefined ? {} : { link: moved.link }),
        });
        noteHostedElsewhere(undefined); // a seat's "moved to" on this device, taken back (D867 §14)
        forgetEndedHere(tabStorage());
        onBack();
      });
    },
  };
}

/**
 * Host from here, for a signed-in host who opened their own session's link: makes this tab the
 * session's host (D867 §12), then opens the Play page of the session's film, or the home page while
 * nothing plays yet (D867 §13), as Watch Together's old address leads a host there (TogetherLeft).
 */
export function useHostOwnSessionHere(): {
  readonly isBusy: boolean;
  readonly problem: string | undefined;
  readonly hostHere: () => void;
} {
  const { t } = useTranslation();
  const { api, navigation } = useServices();
  const { isBusy, problem, runRequest } = useRequest((cause) => problemText(t, cause));
  return {
    isBusy,
    problem,
    hostHere: () => {
      runRequest(async (idempotencyKey) => {
        await hostOwnSessionHere(api, idempotencyKey);
        navigation.replace({ screen: "watch-together" });
      });
    },
  };
}
