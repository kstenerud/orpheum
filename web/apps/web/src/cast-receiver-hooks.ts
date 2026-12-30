// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of cast-receiver.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./cast-words.ts";
import type { CastToReceive } from "@orpheum/sdk/live-messages";
import { castReportEveryMs, type TogetherConnection } from "@orpheum/sdk/together-connection";
import type { CarriesSoundChoices } from "@orpheum/sdk/together-connection-abilities";
import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { useMemo } from "react";
import type { Receiving } from "./cast-receiver-moves.ts";
import { useToken } from "./services.ts";
import { useTogether } from "./use-together.ts";
import { useLive } from "./page-live.ts";

/** The cast this device receives of fileId, while it does, and how it ends here (D337). */
export function useReceiving(fileId: number): Receiving | undefined {
  const { receiving, answer, leaveReceiving } = useLive();
  return useMemo(() => {
    if (receiving?.fileId !== fileId) {
      return undefined;
    }
    const its = answer?.castId === receiving.castId ? answer : undefined;
    return {
      cast: receiving,
      onLeave: leaveReceiving,
      ...(its === undefined ? {} : { answer: its }),
    };
  }, [receiving, answer, fileId, leaveReceiving]);
}

/**
 * The sessions a cast's receiver is in: the cast's own, which says how it ends, and the one its video
 * leads, the cast's or, while its person hosts Watch Together, that session, as their player (D364
 * §11), the cast's then joined as a panel, playing nothing. A cast that is its person's part in a
 * Watch Together session, handed the one credential for both (D555 §2), is in that one session
 * alone, as their playing device. Gives the led session's connection and whether it is welcomed,
 * and the cast's own snapshot and connection, which its remote works.
 */
export function useReceiversSessions(cast: CastToReceive): {
  readonly connection: (TogetherConnection & CarriesSoundChoices) | undefined;
  readonly isWelcomed: boolean;
  readonly snapshot: TogetherSnapshot | undefined;
  readonly castConnection: ReturnType<typeof useTogether>["connection"];
} {
  const token = useToken();
  // A guest's part is followed from the ready page (cast-ready.tsx); a film of the cast's own leads it.
  const isOne = cast.togetherCredential === cast.membershipCredential;
  const isLeadingHosted =
    !isOne && cast.togetherCredential !== undefined && cast.isTogetherFollower !== true;
  const castSession = useTogether({
    credential: cast.membershipCredential,
    sessionToken: token,
    role: isLeadingHosted ? "panel" : "video",
    stateEveryMs: castReportEveryMs, // its silence ends the cast (D555 §3)
  });
  const hosted = useTogether({
    credential: isOne ? undefined : cast.togetherCredential,
    sessionToken: token,
    role: "video", // the hosted film it plays
  });
  const led = isLeadingHosted ? hosted : castSession;
  return {
    connection: led.connection,
    isWelcomed: led.snapshot?.status === "connected",
    snapshot: castSession.snapshot,
    castConnection: castSession.connection,
  };
}
