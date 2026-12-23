// SPDX-License-Identifier: MPL-2.0

import "./cast-words.ts";

import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { useCastEnding } from "./cast-ending.ts";
import { ConfirmDialog } from "./confirm-button.tsx";
import { IconButton } from "./icon-button.tsx";
import { EndCastIcon } from "./player-icons.tsx";
import { StatusNote } from "./status-note.tsx";

/**
 * The castee page's end of the cast, where full screen stands in a film played here (D803; the
 * owner, 2026-12-23: "a cast icon with a line through it, which brings up a requestor asking if they
 * want to end the cast"): the Cast icon struck through, named "End the cast". Pressed, it ends
 * nothing and asks, in the one confirm (ui.md rule 8), focus on Keep casting; its action alone ends
 * the cast, by the one way a press does (useCastEnding, D446 §1), the button taking no press while
 * that is asked and why it failed said under it. onAskingChange is told as the question opens and
 * closes, so an overlay that draws it stays shown while it is asked, as for a guest's way back.
 */
export function EndCastButton(props: {
  readonly castId: number;
  /** The device the cast plays on, which the question names. */
  readonly receiverName: string;
  readonly onAskingChange?: ((isAsking: boolean) => void) | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const { onAskingChange } = props;
  const ending = useCastEnding(props.castId, "stopped");
  const [isAsking, setIsAsking] = useState(false);
  return (
    <>
      <IconButton
        isOverVideo
        label={t("cast.end")}
        icon={<EndCastIcon />}
        isDisabled={ending.isBusy}
        onClick={() => {
          setIsAsking(true);
          onAskingChange?.(true);
        }}
      />
      {isAsking ? (
        <ConfirmDialog
          question={t("cast.endQuestion")}
          consequence={t("cast.endConsequence", { name: props.receiverName })}
          confirmLabel={t("cast.endConfirm")}
          cancelLabel={t("cast.keepCasting")}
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
    </>
  );
}
