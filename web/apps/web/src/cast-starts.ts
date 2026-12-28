// SPDX-License-Identifier: MPL-2.0

/**
 * Starting a cast from Cast's menu (cast-to.tsx): to one of the person's devices, or to the Google
 * Cast device the person picks in Chrome's picker (D465 §3), said on the film's page as being
 * connected (D570), its failure there too once the menu has closed at the pick. The requests are
 * this file's, so Cast's menu holds no server client (D647).
 */

import "./cast-words.ts";

import type { Api } from "@orpheum/sdk/client";
import { useRef } from "react";
import { useTranslation } from "react-i18next";

import type { Device } from "./accounts.ts";
import {
  castFromSession,
  endCastRetrying,
  isTakenOverMeanwhile,
  startCast,
  type Cast,
  type CastFilm,
} from "./cast.ts";
import { castFailedWords } from "./cast-version-stop.ts";
import { castToAGoogleCastDevice, endCastSessionOf, type GuestCastWays } from "./google-cast.ts";
import { startChromecastConnecting, type ConnectingTold } from "./google-cast-connecting.ts";
import { GuestCastFailure } from "./google-cast-ready.ts";
import { showNotice } from "./notice.ts";
import { useLive } from "./page-live.ts";
import { problemText } from "./problem.ts";
import { startPositionMsOf } from "./router.ts";
import { useServices } from "./services.ts";
import { useRequest, type RequestState } from "./use-request.ts";

/**
 * A cast started, its receiver about to take it (D468 §1), the name it is cast to, and where the film
 * was sent from: undefined where it was sent to resume at its place, or none was.
 */
export interface Asking {
  readonly cast: Cast;
  readonly name: string;
  readonly sentFromPositionMs: number | undefined;
}

/** Where film is sent from, undefined where it resumes at its place or there is none. */
function sentFromPositionMsOf(film: CastFilm | undefined): number | undefined {
  return film === undefined ? undefined : startPositionMsOf(film.start);
}

/**
 * Starting a cast from Cast's menu: to one of the person's devices (castTo), or to the Google Cast
 * device the person picks in Chrome's picker (castToChromecast, D465 §3,
 * startsCastsToChromecast), its failure said in a line; onStarting is told as one starts, and
 * onAsking once its receiver is asked. The film names this device's own session as the cast is asked
 * for, before Chrome's picker: one another device took over meanwhile refuses the cast, said nowhere
 * here, as the take over is said on its own (D875 §17).
 */
export function useStartsCasts(
  film: () => CastFilm | undefined,
  told: {
    readonly onAsking: (asking: Asking) => void;
    readonly onStarting: () => void;
    readonly onChromecastPicked?: (() => void) | undefined;
  },
): {
  readonly isBusy: boolean;
  readonly problem: string | undefined;
  readonly castTo: (device: Pick<Device, "id" | "name">) => void;
  readonly castToChromecast: (ways: GuestCastWays, showsLog: boolean) => void;
} {
  const { t } = useTranslation();
  const services = useServices();
  const { api } = services;
  const chosenNameRef = useRef("");
  const ownSessionId = useLive().ownSession?.sessionId;
  const failedText = (failure: unknown): string =>
    castFailedWords(failure, (cause) =>
      cause instanceof GuestCastFailure
        ? t("cast.chromecastFailed")
        : problemText(t, cause, {
            conflict: t("cast.notInFront", { name: chosenNameRef.current }),
            castingHere: t("cast.castingHere", { name: chosenNameRef.current }),
          }),
    );
  const { isBusy, problem, runRequest } = useRequest(failedText);
  const castTo = (device: Pick<Device, "id" | "name">): void => {
    chosenNameRef.current = device.name;
    told.onStarting();
    runRequest(async () => {
      const sent = castFromSession(film(), ownSessionId);
      const cast = await startCastUnlessTakenOver(api, device.id, sent);
      if (cast === undefined) {
        return;
      }
      told.onAsking({ cast, name: device.name, sentFromPositionMs: sentFromPositionMsOf(sent) });
    });
  };
  const castToChromecast = (ways: GuestCastWays, showsLog: boolean): void => {
    const onPicked = (name: string): void => {
      chosenNameRef.current = name;
    };
    const asked = ownSessionId;
    const starts = {
      api,
      locator: () => services.session.locator(),
      film: () => castFromSession(film(), asked),
      runRequest,
      failedText,
    };
    startsCastsToChromecast({ ...starts, told: { ...told, onPicked } })(ways, showsLog);
  };
  return { isBusy, problem, castTo, castToChromecast };
}

/**
 * The cast of film to device toDeviceId started (startCast); undefined where the own session film
 * stands in was taken over by another device as it started, which is said on its own (D875 §17).
 */
async function startCastUnlessTakenOver(
  api: Api,
  toDeviceId: number,
  film: CastFilm | undefined,
): Promise<Cast | undefined> {
  try {
    return await startCast(api, toDeviceId, film);
  } catch (cause) {
    if (isTakenOverMeanwhile(cause)) {
      return undefined;
    }
    throw cause;
  }
}

/** What startsCastsToChromecast starts its casts with, and tells as they go. */
interface ChromecastStarts {
  readonly api: Api;
  readonly locator: () => string | undefined;
  readonly film: () => CastFilm | undefined;
  readonly runRequest: RequestState["runRequest"];
  readonly told: {
    readonly onStarting: () => void;
    /** Told the device's name at the pick in Chrome's picker. */
    readonly onPicked: (name: string) => void;
    readonly onAsking: (asking: Asking) => void;
    /** Told at the pick too, where Cast's menu closes then: a failure is then a notice. */
    readonly onChromecastPicked?: (() => void) | undefined;
  };
  /** A cast's failure in words, as Cast's menu says it. */
  readonly failedText: (cause: unknown) => string;
}

/**
 * Casts to the Google Cast device the person picks in Chrome's picker (castToAGoogleCastDevice). A
 * device picked is said connecting (startChromecastConnecting, D570) until its cast is taken; its
 * Cancel gives the cast up wherever it stands (D570 §3): the session ended, no cast made, or the one
 * made ended as Stop casting ends it. A failure after the pick, Cast's menu closed by then, is said
 * on the page in the menu's words (showNotice).
 */
function startsCastsToChromecast(
  starts: ChromecastStarts,
): (ways: GuestCastWays, showsLog: boolean) => void {
  const { api, told } = starts;
  return (ways, showsLog) => {
    told.onStarting();
    const abandon = new AbortController();
    let connecting: ConnectingTold | undefined;
    let madeCastId: number | undefined;
    const giveUp = (): void => {
      if (madeCastId !== undefined) {
        endCastSessionOf(madeCastId); // unlinked first, so its end is no Stop from Chrome
        // Failing twice, the core ends it itself once its receiver is gone.
        endCastRetrying(api, madeCastId, "stopped").catch(() => undefined);
      }
      abandon.abort();
    };
    const onPicked = (name: string): void => {
      told.onPicked(name);
      connecting = startChromecastConnecting(name, giveUp);
      told.onChromecastPicked?.();
    };
    starts.runRequest(async () => {
      const how = { locator: starts.locator(), film: starts.film, showsLog, onPicked };
      try {
        const made = await castToAGoogleCastDevice(api, ways, { ...how, abandon: abandon.signal });
        if (made === undefined) {
          connecting?.end();
          return;
        }
        madeCastId = made.cast.castId;
        connecting?.made(made.cast.castId);
        told.onAsking({ ...made, sentFromPositionMs: sentFromPositionMsOf(starts.film()) });
      } catch (cause) {
        connecting?.end();
        if (isTakenOverMeanwhile(cause)) {
          return;
        }
        if (connecting !== undefined && told.onChromecastPicked !== undefined) {
          showNotice(starts.failedText(cause));
        }
        throw cause;
      }
    });
  };
}
