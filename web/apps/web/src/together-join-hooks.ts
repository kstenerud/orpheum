// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of together-join.tsx, kept apart from its view so that another view layer can take them (D895). */

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiProblem, fieldProblemText, type FormWords } from "./problem.ts";
import { useWhoIsHere } from "./who-is-here.ts";
import { useMe } from "./signed-in-me.ts";
import { membershipOf, useJoinRequests } from "./together-joining.ts";
import type { Membership } from "./together-storage.ts";
import { useRequest } from "./use-request.ts";

/**
 * How a refused join is told: its name field, and a link that does not work (notFound), in the words
 * every such link is told in (D778 §3).
 */
export function joinWords(t: (key: string) => string): FormWords {
  return {
    fields: { "body.name": t("together.name") },
    overrides: { notFound: t("discovery.notFound.text") },
  };
}

/**
 * Whom a join is for: a new place, by the name the others will see, or the link's place, on another
 * device already, moved here, which keeps its own name (D867 §5, §12).
 */
export type JoinBy = { readonly name: string } | { readonly shouldMoveHere: true };

/** The session a person joining is in already: whose, and whether their own (D372 §8). */
export interface OtherSession {
  readonly hostName: string;
  readonly isHost: boolean;
}

/** The other session a join was refused for, from its refusal; undefined for any other failure. */
function otherSessionOf(cause: unknown): OtherSession | undefined {
  return cause instanceof ApiProblem ? cause.withCode("inAnotherSession")?.detail : undefined;
}

/**
 * Joining by props.secret as a name: the join's request, refused while its person is in another
 * session, which is then the question asked (other); sent again from the question's Leave and join,
 * it says to leave it (D372 §8).
 */
export function useJoin(props: {
  readonly secret: string;
  readonly heldCredential?: string | undefined;
  readonly onJoined: (membership: Membership) => void;
}): {
  readonly other: OtherSession | undefined;
  readonly isBusy: boolean;
  readonly problem: string | undefined;
  /** What the last join failed with, which marks the name when it is about it. */
  readonly failure: unknown;
  /** Sends the join, for whom by says, saying to leave the other session where shouldLeaveOther. */
  readonly send: (by: JoinBy, shouldLeaveOther: boolean) => void;
  readonly stay: () => void;
} {
  const { t } = useTranslation();
  const { join } = useJoinRequests();
  const [other, setOther] = useState<OtherSession | undefined>(undefined);
  const { isBusy, problem, failure, runRequest } = useRequest((cause) =>
    fieldProblemText(t, cause, joinWords(t)),
  );
  const { secret, heldCredential, onJoined } = props;
  const send = (by: JoinBy, shouldLeaveOther: boolean): void => {
    runRequest(async (idempotencyKey) => {
      const answer = join(
        {
          secret,
          ...by,
          ...(heldCredential === undefined ? {} : { heldCredential }),
          ...(shouldLeaveOther ? { shouldLeaveOther } : {}),
        },
        idempotencyKey,
      );
      try {
        onJoined(membershipOf(await answer));
      } catch (cause) {
        const asked = otherSessionOf(cause);
        if (asked === undefined) {
          throw cause;
        }
        setOther(asked);
      }
    });
  };
  return {
    other,
    isBusy,
    problem,
    failure,
    send,
    stay: () => {
      setOther(undefined);
    },
  };
}

/**
 * Who a person joins as: asked, by the name's field, when signed out (or when who is signed in could
 * not be read); known, their account's name, unasked, when signed in; waiting while that is read.
 */
export type JoinAs =
  | { readonly kind: "asked" }
  | { readonly kind: "waiting" }
  | { readonly kind: "known"; readonly name: string };

/** Who the person joining joins as (JoinAs), from who the shell read is signed in. */
export function useJoinAs(): JoinAs {
  const isSignedIn = useWhoIsHere() === "signedIn";
  // Signed out, no one is asked about; signed in, the shell has read who (D478).
  const { me } = useMe(isSignedIn);
  if (!isSignedIn || me.state === "failed") {
    return { kind: "asked" };
  }
  return me.state === "loaded" ? { kind: "known", name: me.value.name } : { kind: "waiting" };
}
