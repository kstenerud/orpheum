// SPDX-License-Identifier: MPL-2.0

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { arrivalMark } from "./focus-navigation.ts";
import { ModalDialog } from "./modal-dialog.tsx";
import type { DevicePlaying } from "./my-playing.ts";
import { StatusNote } from "./status-note.tsx";
import "./take-over-words.ts";
import { useMove } from "./take-over.ts";

/**
 * Said on the device whose film another device of the person's took over (D872 §5), home by then:
 * which device took it over, with OK and Take back, which takes back what that device now plays
 * (taken; OK alone until the list has it). Take back does what Take over cast does where the cast can
 * follow, and otherwise what Move here does, asking nothing further (D875; plans/local-devices.md §4).
 */
export function TakenOverDialog(props: {
  readonly deviceName: string | undefined;
  readonly taken: DevicePlaying | undefined;
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const words = useTakenOverWords(props.deviceName ?? props.taken?.deviceName);
  if (props.taken !== undefined) {
    return <TakeBackDialog words={words} taken={props.taken} onClose={props.onClose} />;
  }
  return (
    <ModalDialog
      label={words}
      heading={words}
      onClose={props.onClose}
      footer={
        <button type="button" onClick={props.onClose} {...arrivalMark}>
          {t("takeOver.takenOver.ok")}
        </button>
      }
    >
      <p>{t("takeOver.takenOver.explained")}</p>
    </ModalDialog>
  );
}

function useTakenOverWords(device: string | undefined): string {
  const { t } = useTranslation();
  return device === undefined || device === ""
    ? t("takeOver.takenOver.byAnother")
    : t("takeOver.takenOver.by", { device });
}

function TakeBackDialog(props: {
  readonly words: string;
  readonly taken: DevicePlaying;
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { taken } = props;
  const moving = useMove(taken, props.onClose);
  const canFollow = taken.receiver?.canFollow === true && taken.receiver.kind !== "airPlay";
  return (
    <ModalDialog
      label={props.words}
      heading={props.words}
      onClose={props.onClose}
      footer={
        <>
          <button type="button" onClick={props.onClose}>
            {t("takeOver.takenOver.ok")}
          </button>
          <button
            type="button"
            disabled={moving.isBusy}
            onClick={() => {
              moving.move(canFollow ? "takeOverCast" : "moveHere");
            }}
            {...arrivalMark}
          >
            {t("takeOver.takenOver.takeBack")}
          </button>
        </>
      }
    >
      <p>{t("takeOver.takenOver.explained")}</p>
      {moving.problem === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: moving.problem }} />
      )}
    </ModalDialog>
  );
}
