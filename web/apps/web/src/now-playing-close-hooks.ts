// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of now-playing-close.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./cast-words.ts";
import "./now-playing-words.ts";
import { useTranslation } from "react-i18next";
import { useCastEnding } from "./cast-ending.ts";
import { emptyDeviceFilm } from "./device-film.ts";
import type { Playing } from "./now-playing-read.ts";
import { ApiProblem, problemText } from "./problem.ts";
import { useHostRequests } from "./together-hosting.ts";
import { noteEndingHere, useHostsSessionOver } from "./together-session-end.ts";
import { useRequest } from "./use-request.ts";

/** Closing what plays: whether it is asked now, why it last failed, and the close itself. */
interface Closing {
  readonly isBusy: boolean;
  readonly problem: string | undefined;
  readonly close: () => void;
}

/** How × closes playing (B11), by what is on. */
export function useClose(playing: Playing): Closing {
  const { t } = useTranslation();
  const describe = (cause: unknown): string => problemText(t, cause);
  const castEnding = useCastEnding(playing.cast?.castId ?? 0, "stopped");
  const ending = useRequest(describe);
  const { end } = useHostRequests();
  const hostsOver = useHostsSessionOver();
  const { cast, together } = playing;
  const isBusy = castEnding.isBusy || ending.isBusy;
  const problem = castEnding.problem ?? ending.problem;
  const close = (): void => {
    // Closing empties the bar: the film it played is not offered back as this device's (D787 §3).
    emptyDeviceFilm(playing.fileId);
    if (together?.isHost === true) {
      const id = together.membership.sessionId;
      ending.runRequest(async () => {
        noteEndingHere(id, true);
        try {
          await end(id);
        } catch (cause) {
          // A session the server no longer has is ended, as Watch Together's End takes it.
          if (!(cause instanceof ApiProblem && cause.code === "notFound")) {
            noteEndingHere(id, false);
            throw cause;
          }
        }
        hostsOver(id, "hostEnded");
        if (cast !== undefined) {
          castEnding.end();
        }
      });
      return;
    }
    if (cast !== undefined) {
      castEnding.end();
    }
  };
  return { isBusy, problem, close };
}
