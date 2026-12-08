// SPDX-License-Identifier: MPL-2.0

/**
 * The person's choice of whether the next episode plays by itself (plans/up-next.md), as their
 * account keeps it: read from who is signed in (GET /me's preferences, D480 §2), and changed on the
 * server at once, who is signed in read again after it.
 */

import { useState } from "react";

import { throwIfRefused } from "./problem.ts";
import { useServices } from "./services.tsx";
import { useMe } from "./signed-in-me.ts";

/** The choice as the account holds it, changing it, and why the last change was refused. */
export interface AutoplayChoice {
  /** Undefined until who is signed in is read. */
  readonly isAutoplayOn: boolean | undefined;
  readonly choose: (isAutoplayOn: boolean) => void;
  /** What refused the last change, undefined where nothing did. */
  readonly refusal: unknown;
}

/** The signed-in person's autoplay choice, and its changing. */
export function useAutoplayChoice(): AutoplayChoice {
  const { api } = useServices();
  const { me, readMeAgain } = useMe();
  const [refusal, setRefusal] = useState<unknown>(undefined);
  return {
    isAutoplayOn: me.state === "loaded" ? me.value.preferences?.isAutoplayOn : undefined,
    choose: (isAutoplayOn) => {
      setRefusal(undefined);
      api
        .PUT("/me/preferences", { body: { isAutoplayOn } })
        .then(throwIfRefused)
        .then(readMeAgain, setRefusal);
    },
    refusal,
  };
}
