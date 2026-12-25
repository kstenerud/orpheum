// SPDX-License-Identifier: MPL-2.0

import "./setting-line.css";

import type { JSX, ReactNode, Ref } from "react";

import { arrivalMark } from "./focus-navigation.ts";

/**
 * One setting as every page draws it (D844), the one way to: its control, which leads with its
 * label and ends with what is set (a Switch, a Stepper, a field), then its info button, ⓘ, in a
 * column of its own at the line's end, so on any page the switches, steppers and fields end on one
 * edge and their ⓘ sit in one column beside it. Under the control, its notes ("Saved", a refusal, a
 * question not yet answered) at the start and its action (Use the default, Remove…) at the end.
 */
export function SettingLine(props: {
  /** The control, its label leading it: the line's first column, as wide as it is less the ⓘ. */
  readonly control: ReactNode;
  /** The ⓘ (SettingInfo); none leaves its column empty, so the control still ends on the edge. */
  readonly info?: ReactNode;
  /** Its notes under the control, at the start. */
  readonly notes?: ReactNode;
  /** What acts on it as a whole, under the control, at the end. */
  readonly action?: ReactNode;
  /** A section, named by its heading (a key's line), rather than a div. */
  readonly labelledBy?: string | undefined;
  readonly id?: string | undefined;
  readonly isArrival?: boolean | undefined;
  readonly lineRef?: Ref<HTMLDivElement> | undefined;
}): JSX.Element {
  const { lineRef, labelledBy } = props;
  const content = (
    <>
      <div className="setting-line__control">{props.control}</div>
      <div className="setting-line__info">{props.info}</div>
      {props.notes === undefined && props.action === undefined ? null : (
        <div className="setting-line__below">
          <div className="setting-line__notes">{props.notes}</div>
          {props.action === undefined ? null : (
            <div className="setting-line__action">{props.action}</div>
          )}
        </div>
      )}
    </>
  );
  const shared = {
    className: "setting-line",
    id: props.id,
    ...(props.isArrival === true ? arrivalMark : {}),
  };
  return labelledBy === undefined ? (
    <div ref={lineRef} {...shared}>
      {content}
    </div>
  ) : (
    <section aria-labelledby={labelledBy} {...shared}>
      {content}
    </section>
  );
}
