// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of discovery-gate.tsx, kept apart from its view so that another view layer can take them (D895). */

import { KeyRefused, proofRefusal } from "@orpheum/sdk/discovery";
import type { DeadEndCause } from "@orpheum/sdk/discovery-dead-end";
import { useMemo, useState } from "react";
import type { Start } from "./discovery-start.ts";
import { type GateParts, deadEndOf } from "./discovery-reach.ts";

/** What happened, for its person to copy, when a client origin sent the page here for a refused key. */
function happenedAtStart(start: Start): string | undefined {
  return start.kind === "none" && start.keyRefusedBy !== undefined
    ? deadEndOf(start.keyRefusedBy, undefined, new KeyRefused(proofRefusal))
    : undefined;
}

/**
 * What the last dead end told, and the parts that hear it: what happened, for its person to copy and
 * send (K16), and the cause its page names (D398 §3).
 */
export function useDeadEndTold(
  start: Start,
  given: GateParts,
): {
  readonly happened: string | undefined;
  readonly cause: DeadEndCause;
  readonly parts: GateParts;
} {
  const [happened, setHappened] = useState<string | undefined>(() => happenedAtStart(start));
  const [cause, setCause] = useState<DeadEndCause>("unknown");
  const parts = useMemo(
    () => ({
      ...given,
      onDeadEnd: (told: string, toldCause: DeadEndCause) => {
        setHappened(told);
        setCause(toldCause);
      },
    }),
    [given],
  );
  return { happened, cause, parts };
}
