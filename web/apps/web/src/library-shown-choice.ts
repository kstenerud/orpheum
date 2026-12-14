// SPDX-License-Identifier: MPL-2.0

/**
 * Whether a person shows a library on Home (library-configure.tsx's dialog, D366 §5): their own
 * choice leaving it out, read from who is signed in (GET /me's preferences, D480 §2) and changed on
 * the server at once (PUT /me/preferences), who is signed in read again after it. Home is the one
 * place a library is left out of: the Films and Series pages it could be left out of too are gone
 * (D722).
 */

import { useState } from "react";

import { putMyPreferences } from "./my-preferences.ts";
import { useServices } from "./services.ts";
import { useMe } from "./signed-in-me.ts";

/** Whether the person shows one library on Home, changing it, and why the last change was refused. */
export interface LibraryShownChoice {
  /** Whether the library shows on Home; undefined until who is signed in is read. */
  readonly isShownOnHome: boolean | undefined;
  readonly setShownOnHome: (isShown: boolean) => void;
  /** What refused the last change, undefined where nothing did. */
  readonly refusal: unknown;
}

/** Whether the signed-in person shows the library libraryId on Home, and its changing. */
export function useLibraryShownChoice(libraryId: number): LibraryShownChoice {
  const { api } = useServices();
  const { me, readMeAgain } = useMe();
  const [refusal, setRefusal] = useState<unknown>(undefined);
  const preferences = me.state === "loaded" ? me.value.preferences : undefined;
  const leftOut = preferences?.leftOutOfHomeLibraryIds ?? [];
  const setShownOnHome = (isShown: boolean): void => {
    if (preferences === undefined) {
      return;
    }
    const next = new Set(leftOut);
    if (isShown) {
      next.delete(libraryId);
    } else {
      next.add(libraryId);
    }
    setRefusal(undefined);
    putMyPreferences(api, { leftOutOfHomeLibraryIds: [...next] }).then(readMeAgain, setRefusal);
  };
  return {
    isShownOnHome: preferences === undefined ? undefined : !leftOut.includes(libraryId),
    setShownOnHome,
    refusal,
  };
}
