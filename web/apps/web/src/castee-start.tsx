// SPDX-License-Identifier: MPL-2.0

// A cast's start on its Play page, from the choice of a TV until its first picture (D569): what the
// page says of it in its centre and the Cancel beside it; how its controls wait is castee-starting.ts's.

import "./cast-words.ts";

import type { JSX, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { CastSign } from "./cast-sign.tsx";
import type { CastStartShown, CasteeWait } from "./castee-starting.ts";
import { ActionPill } from "./pill.tsx";
import { StatusNote } from "./status-note.tsx";
import { useCastEnding } from "./cast-ending.ts";

/** The centre's words while the castee keeps the remote waiting (CasteeCentre). */
function waitWords(
  t: ReturnType<typeof useTranslation>["t"],
  wait: Exclude<CasteeWait, undefined>,
  told: { readonly name: string; readonly isServerLost: boolean; readonly isSlow: boolean },
): string {
  const { name } = told;
  if (wait === "forOK") {
    return t("cast.waitingForOK", { name });
  }
  if (told.isServerLost) {
    return t("cast.serverLost");
  }
  if (told.isSlow) {
    return t("cast.slowToStart", { name });
  }
  return wait === "connecting" ? t("cast.connecting", { name }) : t("cast.loading", { name });
}

/**
 * The offer area's centre (D569 §1, §5): the cast's own notices, where its other notices show. While
 * the castee is not reached, "Connecting to ‹TV›…", or the server lost; reached, "Loading on ‹TV›…";
 * after slowStartMs of either, that the TV is slow to start; while it waits for a press on its own
 * remote (D564 §2), "Waiting for OK on ‹TV›", with no spinner, as nothing here moves
 * it on. Through the start, Cancel under it ends the cast as Stop casting does (useCastEnding), and
 * the film plays here again where it stood. Ready and paused, "Paused on ‹TV›" (§3). Else children,
 * the volume a moment after it was set.
 */
export function CasteeCentre(props: {
  readonly sent: { readonly castId: number; readonly receiverName: string };
  readonly shown: CastStartShown;
  readonly isServerLost: boolean;
  readonly children: ReactNode;
}): JSX.Element {
  const { t } = useTranslation();
  const { shown } = props;
  const { wait } = shown;
  const name = props.sent.receiverName;
  if (wait === undefined) {
    return shown.start === "pausedOn" ? (
      <CastSign
        where="castee-play__centre"
        words={t("cast.pausedOn", { name })}
        hasSpinner={false}
      />
    ) : (
      <>{props.children}</>
    );
  }
  const told = { name, isServerLost: props.isServerLost, isSlow: shown.isSlow };
  return (
    <CastSign
      where="castee-play__centre"
      words={waitWords(t, wait, told)}
      hasSpinner={wait !== "forOK"}
    >
      {shown.start === "starting" ? <CancelTheCast castId={props.sent.castId} /> : null}
    </CastSign>
  );
}

/** The start's Cancel (D569 §5): the cast's end as Stop casting asks it, why it failed under it. */
function CancelTheCast(props: { readonly castId: number }): JSX.Element {
  const { t } = useTranslation();
  const ending = useCastEnding(props.castId, "stopped");
  return (
    <>
      <ActionPill isDangerous isDisabled={ending.isBusy} onPress={ending.end}>
        {t("cast.cancel")}
      </ActionPill>
      {ending.problem === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: ending.problem }} />
      )}
    </>
  );
}
