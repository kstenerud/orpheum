// SPDX-License-Identifier: MPL-2.0

import "./devices-words.ts";
import "./calibrate-display.css";

import { useState, type CSSProperties, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { ButtonByRole } from "./button-by-role.tsx";
import {
  defaultMargins,
  displayMargins,
  marginMostPercent,
  marginStepOf,
  marginTipsPx,
  setDisplayMargins,
  steppedMargin,
  type Edge,
  type Margins,
  useDisplayPageSize,
} from "./display-calibration.ts";
import { askThisPageFullScreen } from "./film-fullscreen.ts";
import { arrivalMark } from "./focus-navigation.ts";
import { holdsArrowsAttribute } from "./focus-own-arrows.ts";
import { focusWaysMark } from "./focus-ways.ts";
import { useIsBrowserFullScreen } from "./full-screen.ts";
import { EdgeStepIcon } from "./icons.tsx";
import { useBackTarget, useFullScreenLeftAsBack } from "./input-told.ts";
import type { Route } from "./router.ts";
import { useServices } from "./services.ts";

/** Where the page goes back to, whichever way it closes: This device. */
const thisDevice: Route = { screen: "this-device" };

/** A way a button moves its edge, the way its chevron points. */
type Way = "up" | "down" | "left" | "right";

/** An edge's button's name in the page's map of arrows (waysOf): its edge and its way. */
type StepName =
  | "top-up"
  | "top-down"
  | "left-left"
  | "left-right"
  | "right-left"
  | "right-right"
  | "bottom-up"
  | "bottom-down";

/**
 * Each edge's two buttons (C10), the way each points, whether it moves the edge in, its margin
 * growing, or out, its words, and its name: the top's and the bottom's up and down, the left's and
 * the right's left and right.
 */
const stepsOf: Readonly<
  Record<
    Edge,
    readonly (readonly [Way, "in" | "out", `thisDevice.calibrateDisplay.${string}`, StepName])[]
  >
> = {
  top: [
    ["up", "out", "thisDevice.calibrateDisplay.topUp", "top-up"],
    ["down", "in", "thisDevice.calibrateDisplay.topDown", "top-down"],
  ],
  bottom: [
    ["up", "in", "thisDevice.calibrateDisplay.bottomUp", "bottom-up"],
    ["down", "out", "thisDevice.calibrateDisplay.bottomDown", "bottom-down"],
  ],
  left: [
    ["left", "out", "thisDevice.calibrateDisplay.leftLeft", "left-left"],
    ["right", "in", "thisDevice.calibrateDisplay.leftRight", "left-right"],
  ],
  right: [
    ["left", "in", "thisDevice.calibrateDisplay.rightLeft", "right-left"],
    ["right", "out", "thisDevice.calibrateDisplay.rightRight", "right-right"],
  ],
};

/** A button's name in the page's map of arrows (waysOf). */
type ButtonName = StepName | "accept" | "default" | "cancel";

/** The middle's centre, as an arrow from the top or the bottom meets it. */
const fromTheTop: readonly ButtonName[] = ["default"];

/** The top's and the bottom's buttons nearest the middle, where Up and Down from the middle go. */
const upToTheTop: readonly ButtonName[] = ["top-down"];
const downToTheBottom: readonly ButtonName[] = ["bottom-up"];

/** The side pairs' buttons nearest the middle, where Left and Right from the top and bottom go. */
const leftToTheSide: readonly ButtonName[] = ["left-right"];
const rightToTheSide: readonly ButtonName[] = ["right-left"];

/** Up and Down from the side pairs and the middle: to the top's and the bottom's nearest. */
const upAndDown = { up: upToTheTop, down: downToTheBottom };

/** Left and Right from the top's and the bottom's buttons: to the side pairs' nearest. */
const leftAndRight = { left: leftToTheSide, right: rightToTheSide };

/**
 * Where each arrow goes from each button, by hand (focus-ways.ts), none listed where it stays (the
 * owner, Fire TV, 2026-12-24): the engine's nearest in line had no path a person could follow round
 * the middle. The top's and the bottom's pairs go into the middle at its centre; the left pair at
 * Accept, the right pair at Cancel; Up and Down from the middle and the side pairs go to the top's
 * and the bottom's buttons nearest it; Left and Right from the top and bottom, to the side pairs'.
 */
const waysOf: Readonly<Record<ButtonName, Readonly<Record<Way, readonly ButtonName[]>>>> = {
  "top-up": { up: [], down: ["top-down"], ...leftAndRight },
  "top-down": { up: ["top-up"], down: fromTheTop, ...leftAndRight },
  "bottom-up": { up: ["default"], down: ["bottom-down"], ...leftAndRight },
  "bottom-down": { up: ["bottom-up"], down: [], ...leftAndRight },
  "left-left": { ...upAndDown, left: [], right: ["left-right"] },
  "left-right": { ...upAndDown, left: ["left-left"], right: ["accept"] },
  "right-left": { ...upAndDown, left: ["cancel"], right: ["right-right"] },
  "right-right": { ...upAndDown, left: ["right-left"], right: [] },
  accept: { ...upAndDown, left: ["left-right"], right: ["default"] },
  default: { ...upAndDown, left: ["accept"], right: ["cancel"] },
  cancel: { ...upAndDown, left: ["default"], right: ["right-left"] },
};

/** A button's marks in the page's map of arrows. */
function waysMark(name: ButtonName): Readonly<Record<string, string>> {
  return focusWaysMark(name, waysOf[name]);
}

/** The edges whose buttons are drawn, in the order focus meets them: top, left, right, bottom. */
const buttonEdges: readonly Edge[] = ["top", "left", "right", "bottom"];

/**
 * Each edge's arrow's and buttons' classes, written whole, so shell.spec.ts's search of the code finds
 * each one its stylesheet selects.
 */
const classesOf: Readonly<Record<Edge, { readonly arrow: string; readonly steps: string }>> = {
  top: { arrow: "calibrate-display__arrow--top", steps: "calibrate-display__steps--top" },
  left: { arrow: "calibrate-display__arrow--left", steps: "calibrate-display__steps--left" },
  right: { arrow: "calibrate-display__arrow--right", steps: "calibrate-display__steps--right" },
  bottom: { arrow: "calibrate-display__arrow--bottom", steps: "calibrate-display__steps--bottom" },
};

/** Margins with edge's moved one step in or out, within its range. */
export function steppedOnce(margins: Margins, edge: Edge, move: "in" | "out"): Margins {
  const by = move === "in" ? marginStepOf[edge] : -marginStepOf[edge];
  return { ...margins, [edge]: steppedMargin(edge, margins[edge] + by) };
}

/** Whether edge's margin is at the end of its range the way move goes, its button doing nothing. */
export function isAtTheEnd(margins: Margins, edge: Edge, move: "in" | "out"): boolean {
  return move === "in" ? margins[edge] >= marginMostPercent : margins[edge] <= 0;
}

/** An edge's two buttons, still just inside it, each moving it one step the way it points (C10). */
function EdgeButtons(props: {
  readonly edge: Edge;
  readonly trial: Margins;
  readonly move: (edge: Edge, move: "in" | "out") => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { edge, trial } = props;
  return (
    <div className={`calibrate-display__steps ${classesOf[edge].steps}`}>
      {stepsOf[edge].map(([way, move, words, name]) => {
        const isEnd = isAtTheEnd(trial, edge, move);
        return (
          <ButtonByRole
            key={way}
            className="calibrate-display__step"
            {...waysMark(name)}
            aria-label={t(words)}
            title={t(words)}
            aria-disabled={isEnd ? true : undefined}
            onClick={() => {
              if (!isEnd) {
                props.move(edge, move);
              }
            }}
          >
            <EdgeStepIcon direction={way} />
          </ButtonByRole>
        );
      })}
    </div>
  );
}

/**
 * The page where it is not full screen, in place of its controls (the owner, 2026-12-24): that it
 * needs the whole screen, or that the browser refused it, a button that asks the browser for it, and
 * Back (the owner, 2026-12-23, answer 2).
 */
function WholeScreenAsk(props: { readonly back: () => void }): JSX.Element {
  const { t } = useTranslation();
  const [isRefused, setIsRefused] = useState(false);
  return (
    <div className="calibrate-display__middle">
      <h1>{t("thisDevice.calibrateDisplay.heading")}</h1>
      <p>
        {t(
          isRefused
            ? "thisDevice.calibrateDisplay.fullScreenRefused"
            : "thisDevice.calibrateDisplay.needsWholeScreen",
        )}
      </p>
      <div className="calibrate-display__choices">
        <ButtonByRole
          {...arrivalMark}
          className="calibrate-display__main-choice"
          onClick={() => {
            void askThisPageFullScreen().then((isFull) => {
              setIsRefused(!isFull);
            });
          }}
        >
          {t("thisDevice.calibrateDisplay.fullScreen")}
        </ButtonByRole>
        <ButtonByRole onClick={props.back}>{t("thisDevice.calibrateDisplay.back")}</ButtonByRole>
      </div>
    </div>
  );
}

/** The heading, what to do, and Accept, Default and Cancel, in the middle of the page (C11). */
function Middle(props: {
  readonly accept: () => void;
  readonly toDefault: () => void;
  readonly cancel: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <div className="calibrate-display__middle">
      <h1>{t("thisDevice.calibrateDisplay.heading")}</h1>
      <p>{t("thisDevice.calibrateDisplay.howTo")}</p>
      <div className="calibrate-display__choices">
        <ButtonByRole
          {...arrivalMark}
          {...waysMark("accept")}
          className="calibrate-display__main-choice"
          onClick={props.accept}
        >
          {t("thisDevice.calibrateDisplay.accept")}
        </ButtonByRole>
        <ButtonByRole {...waysMark("default")} onClick={props.toDefault}>
          {t("thisDevice.calibrateDisplay.default")}
        </ButtonByRole>
        <ButtonByRole {...waysMark("cancel")} onClick={props.cancel}>
          {t("thisDevice.calibrateDisplay.cancel")}
        </ButtonByRole>
      </div>
    </div>
  );
}

/**
 * Calibrate display (D814; the designer's handoff, 2026-12-23), a page of This device's on a
 * television: the whole screen, no rail and no bar, black outside a line in the accent colour just
 * outside the trial margins and the page's dark grey inside it, an arrow at the middle of each edge
 * with its tip on the margin (C8). Two still buttons just inside each edge move it a step at a press
 * (C10); a button at the end of its edge's range keeps its focus and does nothing. Accept keeps the
 * four and goes back to This device; Default puts the trial back to C2's; Cancel, Back, and the
 * browser leaving full screen unasked go back with nothing kept (C11; the owner, 2026-12-23, answer
 * 1). Focus starts on Accept (C12), and each arrow goes where waysOf says, every press held by the
 * page so Silk's own spatial navigation moves nothing (holdsArrowsAttribute). Out of full screen it
 * draws none of that: only that it needs the whole screen, Full screen and Back (WholeScreenAsk).
 * The page leaves full screen as it closes, as any screen but a film's does (app.tsx).
 */
export function CalibrateDisplay(): JSX.Element {
  const { navigation } = useServices();
  const [trial, setTrial] = useState(() => displayMargins());
  const size = useDisplayPageSize();
  useBackTarget(thisDevice);
  useFullScreenLeftAsBack(true);
  const close = (): void => {
    navigation.up(thisDevice, (route) => route.screen === "this-device");
  };
  const isFullScreen = useIsBrowserFullScreen();
  const tips = marginTipsPx(trial, size);
  const insideStyle: CSSProperties = {
    top: `${String(tips.top)}px`,
    right: `${String(tips.right)}px`,
    bottom: `${String(tips.bottom)}px`,
    left: `${String(tips.left)}px`,
  };
  if (!isFullScreen) {
    return (
      <div className="calibrate-display">
        <WholeScreenAsk back={close} />
      </div>
    );
  }
  return (
    <div className="calibrate-display" {...{ [holdsArrowsAttribute]: "" }}>
      <div className="calibrate-display__inside" style={insideStyle}>
        {buttonEdges.map((edge) => (
          <span key={edge} className={`calibrate-display__arrow ${classesOf[edge].arrow}`} />
        ))}
      </div>
      {buttonEdges.map((edge) => (
        <EdgeButtons
          key={edge}
          edge={edge}
          trial={trial}
          move={(moved, move) => {
            setTrial((was) => steppedOnce(was, moved, move));
          }}
        />
      ))}
      <Middle
        accept={() => {
          setDisplayMargins(trial);
          close();
        }}
        toDefault={() => {
          setTrial(defaultMargins);
        }}
        cancel={close}
      />
    </div>
  );
}
