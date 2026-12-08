// SPDX-License-Identifier: MPL-2.0

/**
 * Where a person shows a library (library-configure.tsx's dialog): their own choices leaving it out
 * of its gathered list and of Home, read from who is signed in (GET /me's preferences, D480 §2) and
 * changed on the server at once (PUT /me/preferences), who is signed in read again after it.
 */

import type { components } from "@orpheum/sdk";
import { useState } from "react";

import { throwIfRefused } from "./problem.ts";
import { useServices } from "./services.tsx";
import { useMe } from "./signed-in-me.ts";

/** A person's own choices, as the server sends them. */
type MyPreferencesBody = components["schemas"]["MyPreferencesBody"];

/** The fields of a person's own choices that leave a library out of a place. */
type LeaveOutField = "leftOutLibraryIds" | "leftOutOfHomeLibraryIds";

/** Where the person shows one library, changing it, and why the last change was refused. */
export interface LibraryShownChoice {
  /** Whether the library shows in the place field names; undefined until who is signed in is read. */
  readonly isShownIn: ((field: LeaveOutField) => boolean) | undefined;
  readonly setShown: (field: LeaveOutField, isShown: boolean) => void;
  /** What refused the last change, undefined where nothing did. */
  readonly refusal: unknown;
}

/** The libraries a person's choices leave out of the place field names. */
function leftOutOf(preferences: MyPreferencesBody, field: LeaveOutField): readonly number[] {
  return (
    (field === "leftOutLibraryIds"
      ? preferences.leftOutLibraryIds
      : preferences.leftOutOfHomeLibraryIds) ?? []
  );
}

/** Where the signed-in person shows the library libraryId, and its changing. */
export function useLibraryShownChoice(libraryId: number): LibraryShownChoice {
  const { api } = useServices();
  const { me, readMeAgain } = useMe();
  const [refusal, setRefusal] = useState<unknown>(undefined);
  const preferences = me.state === "loaded" ? me.value.preferences : undefined;
  const setShown = (field: LeaveOutField, isShown: boolean): void => {
    if (preferences === undefined) {
      return;
    }
    const next = new Set(leftOutOf(preferences, field));
    if (isShown) {
      next.delete(libraryId);
    } else {
      next.add(libraryId);
    }
    setRefusal(undefined);
    api
      .PUT("/me/preferences", { body: { [field]: [...next] } })
      .then(throwIfRefused)
      .then(readMeAgain, setRefusal);
  };
  return {
    isShownIn:
      preferences === undefined
        ? undefined
        : (field) => !leftOutOf(preferences, field).includes(libraryId),
    setShown,
    refusal,
  };
}
