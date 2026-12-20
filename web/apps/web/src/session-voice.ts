// SPDX-License-Identifier: MPL-2.0

import type { VoiceSnapshot } from "@orpheum/sdk/together-voice";
import { createContext, use, type Context } from "react";

import type { VoiceInUse } from "./use-voice.ts";

/**
 * This page's voice in the Watch Together session it is in, the host's (SessionVoiceProvider) or a
 * guest's (play-group.tsx): what the player's overlay reaches the people's volumes and Talk
 * from (D440 §2, §3); undefined outside a session.
 */
export const SessionVoiceContext: Context<VoiceInUse | undefined> = createContext<
  VoiceInUse | undefined
>(undefined);

/** This page's voice in its session (SessionVoiceContext); undefined outside one. */
export function useSessionVoice(): VoiceInUse | undefined {
  return use(SessionVoiceContext);
}

/** A person in the session whose voice this page hears, by their member, whatever their devices. */
export interface VoicePerson {
  readonly memberId: number;
  readonly name: string;
}

/** Each other person in the session, once whatever their devices, in the roster's order. */
export function peopleOf(snapshot: Pick<VoiceSnapshot, "partners">): readonly VoicePerson[] {
  const people = new Map(snapshot.partners.map((each) => [each.memberId, each.name]));
  return [...people].map(([memberId, name]) => ({ memberId, name }));
}
