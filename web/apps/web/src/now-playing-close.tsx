// SPDX-License-Identifier: MPL-2.0

/**
 * The bar's × (D766 §B11–B12): it closes what plays and empties the bar, by what is on. The film
 * kept in picture-in-picture stops, its place kept; a cast alone stops, its receiver too; a guest
 * leaves the session, the others watching on; a host ends it, asked first while anyone else is in it
 * (B12), its cast stopped with it. Each also hides the last thing played, so the bar is empty after. Each by the one way its own control does it already: the sheet's
 * Leave (useTogetherLeaving), Watch Together's End (useHostRequests), Stop casting (useCastEnding).
 */

import "./now-playing-words.ts";

import type { TFunction } from "i18next";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { useCastEnding } from "./cast-ending.ts";
import { ConfirmDialog } from "./confirm-button.tsx";
import { useHideLastPlayed } from "./home-read.ts";
import type { Playing } from "./now-playing-read.tsx";
import { letPictureInPictureGo } from "./picture-in-picture-kept.ts";
import { IconButton } from "./icon-button.tsx";
import { CloseIcon } from "./player-icons.tsx";
import { ApiProblem, problemText } from "./problem.ts";
import { useToken } from "./services.ts";
import { StatusNote } from "./status-note.tsx";
import { useHostRequests } from "./together-hosting.ts";
import { useTogetherLeaving } from "./together-leaving.ts";
import { noteEndingHere, useHostsSessionOver, useSessionEnd } from "./together-session-end.ts";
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

/** The × of what plays: pressed, it closes it (useClose), the host with others asked first. */
export function CloseButton(props: { readonly playing: Playing }): JSX.Element {
  const { t } = useTranslation();
  const { playing } = props;
  const closing = useClose(playing);
  const [isAsking, setIsAsking] = useState(false);
  const together = playing.together;
  const isAsked = together?.isHost === true && together.names.length > 0;
  return (
    <>
      <IconButton
        size="bar"
        label={t("nowPlaying.close")}
        icon={<CloseIcon />}
        isDisabled={closing.isBusy}
        onClick={() => {
          if (isAsked) {
            setIsAsking(true);
            return;
          }
          closing.close();
        }}
      />
      {isAsking && together !== undefined ? (
        <ConfirmDialog
          question={t("nowPlaying.stopQuestion")}
          consequence={stopConsequence(t, together)}
          confirmLabel={t("nowPlaying.stopConfirm")}
          cancelLabel={t("nowPlaying.keepWatching")}
          onConfirm={closing.close}
          onClose={() => {
            setIsAsking(false);
          }}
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
  const leaving = useTogetherLeaving(describe);
  const ending = useRequest(describe);
  const { end } = useHostRequests();
  const hostsOver = useHostsSessionOver();
  const { over } = useSessionEnd(useToken() !== undefined, undefined);
  const lastPlayed = useHideLastPlayed();
  const { cast, together } = playing;
  const isBusy = castEnding.isBusy || leaving.isBusy || ending.isBusy || lastPlayed.isBusy;
  const problem = castEnding.problem ?? leaving.problem ?? ending.problem;
  const close = (): void => {
    // Closing empties the bar: the film it played is not offered back as the last played (Q4).
    lastPlayed.hide();
    if (together?.isHost === false) {
      leaving.leave(together.membership, (reason) => {
        over.end(reason);
      });
      return;
    }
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
      return;
    }
    letPictureInPictureGo();
  };
  return { isBusy, problem, close };
}
