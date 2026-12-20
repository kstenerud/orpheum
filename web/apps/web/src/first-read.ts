// SPDX-License-Identifier: MPL-2.0

/**
 * The first read a page's start hands the client (D723 §1, §2): the loader hands it on unread, as
 * the core's text (OrpheumLoader's firstRead), and the client starts from it, making no first read
 * of its own. Read whole by the SDK's schema (readFirstRead), or refused whole, never half used, and
 * the client then reads as before; so it does with no read handed, from a core or a loader before
 * it, or for a part the core left out.
 *
 * Each part stands for its read once, for the first draw, and only for the session it was handed
 * with: who is signed in (the first read of GET /me?shell=true), the screen's data, where the core
 * named the screen the address opens (its key's answer, handAnswer), the person's Watch Together
 * sessions (GET /me/together's first read) and what this device sends (the live connection's first
 * sending message). Every read after it reads as it did.
 */

import { readFirstRead, type FirstRead, type FirstScreen } from "@orpheum/sdk/first-read";
import { reportFailure } from "@orpheum/sdk/problem";

import { seriesKey, titleKey } from "./item-detail.ts";
import type { Route } from "./router.ts";
import type { HandedFirstRead } from "./services.ts";
import { haveBackSessionsListed } from "./together-mine.ts";
import { handAnswer } from "./use-resource.ts";

/**
 * The first read text says, handed with the session whose token is tokenNow's now; undefined where
 * none was handed or text is refused, which is reported, by where it failed and no value of it.
 */
export function firstReadHanded(
  text: string | undefined,
  tokenNow: () => string | undefined,
): HandedFirstRead | undefined {
  if (text === undefined) {
    return undefined;
  }
  const outcome = readFirstRead(text);
  if (outcome.outcome === "refused") {
    reportFailure(new Error(`the first read was refused: ${outcome.why}`));
    return undefined;
  }
  return handedOf(outcome.read, tokenNow);
}

function handedOf(read: FirstRead, tokenNow: () => string | undefined): HandedFirstRead {
  const handedUnder = tokenNow();
  const isOfThisSession = (): boolean => handedUnder !== undefined && tokenNow() === handedUnder;
  let isHanded = false;
  let isSessionsTaken = false;
  let isSendingTaken = false;
  return {
    me: () => (isOfThisSession() ? read.me : undefined),
    handOnce: (route) => {
      if (isHanded || !isOfThisSession()) {
        return;
      }
      isHanded = true;
      handScreen(read, route);
      const together = read.playsElsewhere?.together;
      if (together !== undefined) {
        haveBackSessionsListed(together.sessions);
        isSessionsTaken = true;
      }
    },
    tookTheSessions: () => {
      const isTaken = isSessionsTaken;
      isSessionsTaken = false;
      return isTaken;
    },
    takeSending: () => {
      const elsewhere = read.playsElsewhere;
      if (isSendingTaken || elsewhere === undefined || !isOfThisSession()) {
        return undefined;
      }
      isSendingTaken = true;
      return { sending: elsewhere.sending };
    },
  };
}

/** Hands the screen's data to its key's reader where it is the screen route shows. */
function handScreen(read: FirstRead, route: Route): void {
  const { screen } = read;
  if (screen !== undefined && isTheScreenOf(screen, route)) {
    handAnswer(keyOf(screen), screen.name === "home" ? screen.home : screen.item);
  }
}

/** Whether screen is the one route shows, as parseRoute reads the address: its name, id and season. */
function isTheScreenOf(screen: FirstScreen, route: Route): boolean {
  switch (screen.name) {
    case "home":
      return route.screen === "home";
    case "title":
      return route.screen === "title" && route.itemId === screen.id;
    case "series-page":
      return (
        route.screen === "series-page" &&
        route.collectionId === screen.id &&
        route.season === screen.season
      );
  }
}

/** The key the screen's data is read under by its own reader (useHomeRead, titleKey, seriesKey). */
function keyOf(screen: FirstScreen): string {
  switch (screen.name) {
    case "home":
      return "home";
    case "title":
      return titleKey(screen.id);
    case "series-page":
      return seriesKey(screen.id);
  }
}
