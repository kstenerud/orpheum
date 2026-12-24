// SPDX-License-Identifier: MPL-2.0

/**
 * The bar's × (D766 §B11–B12): it closes what plays and empties the bar, by what is on. A cast
 * alone stops, its receiver too, asked first (D822); a host ends the session, asked first while
 * anyone else is in it (B12), its cast stopped with it. A guest's bar has none: they leave by its ‹ alone, asked first (P16,
 * D787 §7). Each also takes the film out of this device's bar
 * (device-film.ts, D787 §3), so the bar is empty after. Each by the one way its own control does it
 * already: Watch Together's End (useHostRequests), Stop casting (useCastEnding).
 */

import "./cast-words.ts";
import "./now-playing-words.ts";

import type { TFunction } from "i18next";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { stopCastingQuestion, useCastEnding } from "./cast-ending.ts";
import { ConfirmDialog } from "./confirm-button.tsx";
import { emptyDeviceFilm } from "./device-film.ts";
import type { Playing } from "./now-playing-read.tsx";
import { IconButton } from "./icon-button.tsx";
import { CloseIcon } from "./player-icons.tsx";
import { ApiProblem, problemText } from "./problem.ts";
import { StatusNote } from "./status-note.tsx";
import { useHostRequests } from "./together-hosting.ts";
import { noteEndingHere, useHostsSessionOver } from "./together-session-end.ts";
import { useRequest } from "./use-request.ts";

/**
 * What closing does to the others of a session its host closes: "Ada is watching with you…", one
 * name's line its own words, as the catalogue has no plural forms (en-attention.ts); count is all of
 * them, the host too.
 */
export function stopConsequence(
  t: TFunction,
  together: { readonly names: readonly string[]; readonly count: number },
): string {
  const key =
    together.names.length === 1 ? "nowPlaying.stopConsequenceOne" : "nowPlaying.stopConsequence";
  return t(key, { names: together.names, count: together.count });
}

/** What the × asks before it closes: a host's others first, else a cast's end (D822), else nothing. */
type CloseAsked = "together" | "cast" | undefined;

/** What the × of playing asks first: its session's others, else its cast; nothing for a film here. */
function askedOf(playing: Playing): CloseAsked {
  const together = playing.together;
  if (together?.isHost === true && together.names.length > 0) {
    return "together";
  }
  return playing.cast === undefined ? undefined : "cast";
}

/**
 * The × of what plays: pressed, it closes it (useClose), a host with others asked first, else a cast
 * asked first as Stop casting is (D822).
 */
export function CloseButton(props: { readonly playing: Playing }): JSX.Element {
  const { t } = useTranslation();
  const { playing } = props;
  const closing = useClose(playing);
  const [asking, setAsking] = useState<CloseAsked>(undefined);
  const { together, cast } = playing;
  const onClose = (): void => {
    setAsking(undefined);
  };
  return (
    <>
      <IconButton
        size="bar"
        label={t("nowPlaying.close")}
        icon={<CloseIcon />}
        isDisabled={closing.isBusy}
        onClick={() => {
          const asked = askedOf(playing);
          if (asked === undefined) {
            closing.close();
            return;
          }
          setAsking(asked);
        }}
      />
      {asking === "together" && together !== undefined ? (
        <ConfirmDialog
          question={t("nowPlaying.stopQuestion")}
          consequence={stopConsequence(t, together)}
          confirmLabel={t("nowPlaying.stopConfirm")}
          cancelLabel={t("nowPlaying.keepWatching")}
          onConfirm={closing.close}
          onClose={onClose}
        />
      ) : null}
      {asking === "cast" && cast !== undefined ? (
        <ConfirmDialog
          {...stopCastingQuestion(t, cast.receiverName)}
          confirmLabel={t("cast.stop")}
          onConfirm={closing.close}
          onClose={onClose}
        />
      ) : null}
      {closing.problem === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: closing.problem }} />
      )}
    </>
  );
}

/** Closing what plays: whether it is asked now, why it last failed, and the close itself. */
interface Closing {
  readonly isBusy: boolean;
  readonly problem: string | undefined;
  readonly close: () => void;
}

/** How × closes playing (B11), by what is on. */
function useClose(playing: Playing): Closing {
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
