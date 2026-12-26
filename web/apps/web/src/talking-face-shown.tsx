// SPDX-License-Identifier: MPL-2.0

import "./talking-face-shown.css";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { PersonChip } from "./person-chip.tsx";
import { chipLetter } from "./person-letter.ts";
import { Pill } from "./pill.tsx";
import { useStatusPopUp, type StatusPopUp } from "./status-pop-ups.ts";
import { useTalkingFace } from "./talking-face.ts";
import { useIsTalkingFaceShown } from "./talking-face-choice.ts";

/**
 * Who talks, over the film in Watch Together (R57): their chip, ringed, top left (D796) on its own dark
 * backing (R59, as nothing dims while the controls are hidden), shown whether the controls show or
 * not, fading as their talk ends (talking-face-shown.css). Nothing else of the session shows over the
 * film but a person's status popping up in the same circle, with its words, for a few seconds, before
 * whoever talks (useStatusPopUp, D867 §3). Who talks is seen, not said: a voice is what a screen
 * reader's user hears of it; a status is said. None where this browser's person turned it off in the
 * session sheet (talking-face-choice.ts, D798), the status pop-ups with it (D867 §12).
 */
export function TalkingFace(): JSX.Element | null {
  const face = useTalkingFace();
  const popUp = useStatusPopUp();
  const isShown = useIsTalkingFaceShown();
  if (!isShown) {
    return null;
  }
  if (popUp !== undefined) {
    return <StatusPoppedUp popUp={popUp} />;
  }
  if (face === undefined) {
    return null;
  }
  return (
    <div className="talking-face" data-talking={face.isTalking ? "" : undefined} aria-hidden="true">
      <PersonChip
        letters={chipLetter(face.name)}
        joinOrder={face.joinOrder}
        isTalking={face.isTalking}
      />
    </div>
  );
}

/** A person's new status in their talking circle: their chip, then their name and the status in words. */
function StatusPoppedUp(props: { readonly popUp: StatusPopUp }): JSX.Element {
  const { t } = useTranslation();
  const { popUp } = props;
  return (
    <div className="talking-face" data-status={popUp.kind}>
      <Pill
        key={popUp.id}
        icon={<PersonChip letters={popUp.letters} joinOrder={popUp.joinOrder} />}
      >
        {t("together.popUp.line", {
          name: popUp.shown,
          status: t(`together.popUp.${popUp.kind}`),
        })}
      </Pill>
    </div>
  );
}
