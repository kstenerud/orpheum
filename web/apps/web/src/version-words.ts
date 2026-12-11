// SPDX-License-Identifier: MPL-2.0

/**
 * What a page says where the core refused it for its version and no reload mends it (D675 §10):
 * nothing broken and a side to update, said in D586's words, which the core writes, so the page asks
 * D586's message now; or the versions agree and it was refused all the same, a bug, said as what
 * failed and "This is a bug, and has been logged." Where neither can be told, the asking failing,
 * the page says only that the versions differ.
 */

import type { CompatResult } from "@orpheum/sdk";
import type { TFunction } from "i18next";

import { refusingAnswer } from "./compat-asked.ts";
import { askCompatOfPage } from "./newer-client.ts";

/** The words for a refusal for the version, what failed saying what the page could not do. */
export function wordsOfVersionRefusal(
  asked: CompatResult | undefined,
  failed: string,
  t: TFunction,
): string {
  const refusing = asked === undefined ? undefined : refusingAnswer(asked);
  if (refusing !== undefined && refusing.words !== "") {
    return refusing.words;
  }
  if (asked?.kind === "answered" && asked.verdict === "ok") {
    return `${failed} ${t("update.refusedBug")}`;
  }
  return t("update.versionsDiffer");
}

/** Asks D586's message as this page, and says the refusal for the version in what comes back. */
export async function versionRefusalWords(
  failed: string,
  t: TFunction,
  ask: () => Promise<CompatResult | undefined> = askCompatOfPage,
): Promise<string> {
  return wordsOfVersionRefusal(await ask(), failed, t);
}

/** Words of a page with nowhere to go, not even home, which add that it may close (D675 §11). */
export function withNowhereToGo(words: string, t: TFunction): string {
  return `${words} ${t("update.closeThisPage")}`;
}
