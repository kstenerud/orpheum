// SPDX-License-Identifier: MPL-2.0

import "./stop-casting-here.css";
import "./cast-words.ts";

import { useState, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { CastEnd } from "./cast.ts";
import { useCastEnding } from "./cast-ending.ts";
import { ConfirmDialog } from "./confirm-button.tsx";
import { CastIcon } from "./icons.tsx";
import { Cluster } from "./layout.tsx";
import { ActionPill } from "./pill.tsx";
import { StatusNote } from "./status-note.tsx";
import { useLive } from "./page-live.ts";

/**
 * A cast's end as an action Pill (D538 §1), dangerous, disabled while its end is asked for, why it
 * failed under it, what the sender is (from) before it: the receiver's Stop casting here
 * (StopCastingHere). Pressed, it ends nothing and asks, in the one confirm (ui.md rule 8, D822),
 * plain and focus on Cancel; its action alone ends the cast. onAskingChange is told as the question
 * opens and closes, so an overlay that draws it stays shown while it is asked.
 */
function StopCastingPill(props: {
  readonly castId: number;
  readonly reason: CastEnd;
  readonly from: ReactNode;
  readonly onAskingChange?: ((isAsking: boolean) => void) | undefined;
  readonly children: ReactNode;
}): JSX.Element {
  const { t } = useTranslation();
  const { onAskingChange } = props;
  const ending = useCastEnding(props.castId, props.reason);
  const [isAsking, setIsAsking] = useState(false);
  return (
    <div className="stop-casting-here">
      <Cluster space="2">
        {props.from}
        <ActionPill
          isDangerous
          isDisabled={ending.isBusy}
          onPress={() => {
            setIsAsking(true);
            onAskingChange?.(true);
          }}
        >
          {props.children}
        </ActionPill>
      </Cluster>
      {isAsking ? (
        <ConfirmDialog
          question={t("cast.stopHereQuestion")}
          consequence={t("cast.stopHereConsequence")}
          confirmLabel={t("cast.stopHere")}
          isHarmless
          onConfirm={ending.end}
          onClose={() => {
            setIsAsking(false);
            onAskingChange?.(false);
          }}
        />
      ) : null}
      {ending.problem === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: ending.problem }} />
      )}
    </div>
  );
}

/**
 * A cast's receiver's own end of it, Stop casting here (D446 §1, §3): it heads the ready page and the
 * player's overlay, the first row, reached by Up, and focus never starts on it. Pressed, it asks
 * first (D822), and confirmed, the cast ends as takenBack: its end, told to both devices, sends this
 * one home and has the device that cast take on the film as it stood here (D446 §2). Nothing on a
 * page that receives no cast. Over the film (isSenderNamed) the device that cast is named before it,
 * in the status blue, for as long as the cast lasts (D740's board 45); the ready page's own line
 * names it there. onAskingChange is told as its question opens and closes.
 */
export function StopCastingHere(props: {
  readonly isSenderNamed?: boolean;
  readonly onAskingChange?: ((isAsking: boolean) => void) | undefined;
}): JSX.Element | null {
  const { t } = useTranslation();
  const { receiving } = useLive();
  if (receiving === undefined) {
    return null;
  }
  const isNamed = props.isSenderNamed === true && receiving.fromDeviceName !== "";
  return (
    <StopCastingPill
      castId={receiving.castId}
      reason="takenBack"
      onAskingChange={props.onAskingChange}
      from={
        isNamed ? (
          <span className="stop-casting-here__from">
            <CastIcon />
            {t("cast.fromSender", { name: receiving.fromDeviceName })}
          </span>
        ) : null
      }
    >
      {t("cast.stopHere")}
    </StopCastingPill>
  );
}
