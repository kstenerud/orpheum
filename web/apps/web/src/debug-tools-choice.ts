// SPDX-License-Identifier: MPL-2.0

/**
 * The change of the signed-in person's Show debug tools (debug-tools.tsx's DebugToolsSetting), as
 * their account keeps it: sent to the server at once (PUT /me/preferences), and what refused it.
 */

import { useState } from "react";

import { throwIfRefused } from "./problem.ts";
import { useServices } from "./services.tsx";

/** Changing the choice, and why the last change was refused. */
export interface DebugToolsChange {
  readonly choose: (showsDebugTools: boolean) => void;
  /** What refused the last change, undefined where nothing did. */
  readonly refusal: unknown;
}

/** The change of Show debug tools; onChanged follows each change kept, to read the choice again. */
export function useDebugToolsChange(onChanged: () => void): DebugToolsChange {
  const { api } = useServices();
  const [refusal, setRefusal] = useState<unknown>(undefined);
  return {
    choose: (showsDebugTools) => {
      setRefusal(undefined);
      api
        .PUT("/me/preferences", { body: { showsDebugTools } })
        .then(throwIfRefused)
        .then(onChanged, setRefusal);
    },
    refusal,
  };
}
