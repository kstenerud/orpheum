// SPDX-License-Identifier: MPL-2.0

import "./libraries-words.ts";

import type { components } from "@orpheum/sdk/gen/api";
import type { TFunction } from "i18next";

import type { FormWords } from "./problem.ts";

/** A new library, as the server takes it. */
export type NewLibrary = components["schemas"]["CreateLibraryInputBody"];

/** The most hours between a library's checks: a week, which every part agrees on (D541 §3). */
export const mostHoursBetweenChecks = 168;

/** The least hours between a library's checks (D541 §2). */
const leastHoursBetweenChecks = 1;

/**
 * The hours between checks held within their bounds, a whole number from 1 to a week; hours that are
 * no number at all are the fallback's (D541 §2–3).
 */
export function boundedHours(hours: number, fallback: number): number {
  const whole = Number.isFinite(hours) ? Math.round(hours) : fallback;
  return Math.min(Math.max(whole, leastHoursBetweenChecks), mostHoursBetweenChecks);
}

/**
 * The form's starting answers: read-only, watched for changes, sources as a person would expect. A
 * folder that cannot be watched says why (the owner, 2026-12-10).
 */
export function blankLibrary(): NewLibrary {
  return {
    name: "",
    kind: "film",
    metadataSource: "nfoThenTmdb",
    changeDetection: "watch",
    isWritable: false,
    // No machine yet: onAConnectedNode puts the first connected one here once they are known.
    nodeName: "",
    rootPaths: [],
  };
}

/**
 * The library the server is asked to create: the draft, but an other library is not asked where its
 * information comes from, as it takes NFO files only and is never looked up online (D349).
 */
export function libraryToCreate(draft: NewLibrary): NewLibrary {
  if (draft.kind !== "other") {
    return draft;
  }
  const rest: NewLibrary = { ...draft };
  delete rest.metadataSource;
  return rest;
}

/** How a refused library is told: by the fields the server names. */
export function libraryWords(t: TFunction): FormWords {
  return {
    fields: {
      "body.name": t("libraries.name"),
      "body.nodeName": t("libraries.node"),
      "body.rootPaths": t("libraries.roots"),
      "body.checkEveryHours": t("libraries.checkEvery"),
    },
  };
}
