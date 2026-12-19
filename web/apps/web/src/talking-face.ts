// SPDX-License-Identifier: MPL-2.0

/** Who the talking face over the film shows (talking-face-shown.tsx, R57). */

import { useState } from "react";

import type { SessionPerson } from "./session-store.ts";
import { useSessionHere } from "./together-membership.ts";

/** The face over the film: whose, and whether they talk now or it fades, their talk over. */
export interface TalkingFaceShown {
  readonly name: string;
  readonly joinOrder: number;
  readonly isTalking: boolean;
}

/** Who of others in the session talks now, the first to have joined where two do; undefined: none. */
function talkerOf(people: readonly SessionPerson[] | undefined): SessionPerson | undefined {
  return people?.find((person) => !person.isYou && person.isTalking === true);
}

/**
 * The face over the film in Watch Together (R57): another of the session's people while this tab
 * hears them talk, then, their talk over, theirs still as it fades, so the fade has a face to fade;
 * undefined before anyone has talked. This tab's own person is never shown: they know they talk.
 */
export function useTalkingFace(): TalkingFaceShown | undefined {
  const talker = talkerOf(useSessionHere()?.people);
  const [last, setLast] = useState<Omit<TalkingFaceShown, "isTalking"> | undefined>(undefined);
  // Kept from the render that heard them, React's way of keeping what an earlier render saw.
  if (talker !== undefined && (last?.name !== talker.name || last.joinOrder !== talker.joinOrder)) {
    setLast({ name: talker.name, joinOrder: talker.joinOrder });
  }
  const shown = talker ?? last;
  return shown === undefined
    ? undefined
    : { name: shown.name, joinOrder: shown.joinOrder, isTalking: talker !== undefined };
}
