// SPDX-License-Identifier: MPL-2.0

import "./devices-words.ts";
import "./display-calibration-view.css";

import { useRef, useState, type CSSProperties, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { ButtonByRole } from "./button-by-role.tsx";
import {
  displayInsetPercent,
  displayInsetStepPercent,
  setDisplayInsetPercent,
  steppedInsetPercent,
} from "./display-calibration.ts";
import { arrivalMark } from "./focus-navigation.ts";
import { CornerArrowIcon } from "./icons.tsx";
import type { Command } from "./input-buttons.ts";
import { useCommandAnswered } from "./input-told.ts";
import { Cluster, Stack } from "./layout.tsx";
import { ModalDialog } from "./modal-dialog.tsx";

/**
 * The four corners of the screen, each with an arrow pointing out at it, by its class: written whole,
 * so shell.spec.ts's search of the code finds each one its stylesheet selects.
 */
const corners = [
  "display-calibration__corner--top-left",
  "display-calibration__corner--top-right",
  "display-calibration__corner--bottom-right",
  "display-calibration__corner--bottom-left",
] as const;

/** An inset in percent said in words: at the edges for none, else how far in from each. */
export function useInsetWords(): (percent: number) => string {
  const { t } = useTranslation();
  return (percent) =>
    percent === 0
      ? t("thisDevice.display.atTheEdges")
      : t("thisDevice.display.inFromEachEdge", { percent: String(percent) });
}

/** Whether command is one the view keeps for itself: Up and Down, which move the arrows. */
function isUpOrDown(command: Command): boolean {
  return command === "up" || command === "down";
}

/** The arrow at each corner of the frame, pointing out at the screen's. */
function CornerArrows(): JSX.Element {
  return (
    <>
      {corners.map((corner) => (
        <span key={corner} className={`display-calibration__corner ${corner}`}>
          <CornerArrowIcon />
        </span>
      ))}
    </>
  );
}

/** The buttons that move the trial for a mouse or a finger: out, in, and back to the edges. */
function TrialButtons(props: {
  readonly moveBy: (steps: number) => void;
  readonly reset: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <Cluster space="3">
      <ButtonByRole
        onClick={() => {
          props.moveBy(-1);
        }}
      >
        {t("thisDevice.display.arrowsOut")}
      </ButtonByRole>
      <ButtonByRole
        onClick={() => {
          props.moveBy(1);
        }}
      >
        {t("thisDevice.display.arrowsIn")}
      </ButtonByRole>
      <ButtonByRole onClick={props.reset}>{t("thisDevice.display.reset")}</ButtonByRole>
    </Cluster>
  );
}

/**
 * The calibration of this device's display (display-calibration.ts; the owner, 2026-12-23, after a
 * Fire TV's Calibrate display): the whole screen black, a thin frame inset by the trial value at each
 * side, an arrow at each of its corners pointing out at the screen's, and in the frame what to do and
 * the buttons. Up and Down, a remote's too, move the arrows out and in wherever focus is (the input
 * layer's commands, useCommandAnswered), Left and Right moving among the buttons; OK keeps the value
 * and closes; Cancel, Escape and Back close keeping what was kept (the modal dialog's own). Nothing
 * outside the view moves until OK: the trial is the frame's alone. Focus starts on OK.
 */
export function DisplayCalibrationView(props: { readonly onClose: () => void }): JSX.Element {
  const { t } = useTranslation();
  const insetWords = useInsetWords();
  const [trial, setTrial] = useState(() => displayInsetPercent());
  const viewRef = useRef<HTMLDivElement>(null);
  const moveBy = (steps: number): void => {
    setTrial((was) => steppedInsetPercent(was + steps * displayInsetStepPercent));
  };
  useCommandAnswered(viewRef, isUpOrDown, (command) => {
    moveBy(command === "up" ? -1 : 1);
  });
  const inset = String(trial);
  const frameStyle: CSSProperties = { inset: `calc(${inset} * 1vh) calc(${inset} * 1vw)` };
  return (
    <ModalDialog label={t("thisDevice.display.calibrate")} onClose={props.onClose} isWholeScreen>
      <div ref={viewRef} className="display-calibration">
        <div className="display-calibration__frame" style={frameStyle}>
          <CornerArrows />
          <div className="display-calibration__words">
            <Stack space="4" align="center">
              <h2>{t("thisDevice.display.calibrate")}</h2>
              <p>{t("thisDevice.display.howTo")}</p>
              <output>{insetWords(trial)}</output>
              <TrialButtons
                moveBy={moveBy}
                reset={() => {
                  setTrial(0);
                }}
              />
              <Cluster space="3">
                <ButtonByRole onClick={props.onClose}>{t("dialog.cancel")}</ButtonByRole>
                <ButtonByRole
                  {...arrivalMark}
                  onClick={() => {
                    setDisplayInsetPercent(trial);
                    props.onClose();
                  }}
                >
                  {t("thisDevice.display.ok")}
                </ButtonByRole>
              </Cluster>
            </Stack>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
