// SPDX-License-Identifier: MPL-2.0

/**
 * The parts the file picker (file-picker.tsx) and Browse (library-folders-view.tsx) draw alike
 * (file-picker.md §12): one row, and the path field. Their classes are the picker's, by which its
 * focus finds them (file-picker-focus.ts), so either list is walked the same way.
 */

import "./file-picker.css";
import "./file-picker-words.ts";

import type { FocusEvent, JSX, MouseEvent, ReactNode, RefObject } from "react";
import { useTranslation } from "react-i18next";

import { actsAtOnceMark } from "./file-picker-focus.ts";
import { shownName } from "./file-picker-path.ts";
import { arrivalMark } from "./focus-navigation.ts";

/**
 * One row: a button that opens what it names, its name drawn as a name (`<bdi>`, a control character
 * marked, §3.2), its icon, what it says beside its name, and what it says under it and at its end
 * where the list has more to say (Browse's titles, lengths and how far each is watched).
 */
export function FileRowButton(props: {
  /** Its kind, as its class's modifier: folder, file, video, machine, root. */
  readonly kind: string;
  /** Whether it is a search's result, its whole path its name. */
  readonly isFound?: boolean | undefined;
  readonly rowKey: string;
  /** Its whole name, as the machine gives it. */
  readonly name: string;
  readonly icon: JSX.Element;
  /** What it says beside its name, read with it: a machine not answering, a file marked. */
  readonly aside?: string | undefined;
  /** The line under its name, read after it, by the id it is drawn with. */
  readonly under?: { readonly id: string; readonly text: string } | undefined;
  /** The ids of what is read after its name. */
  readonly describedBy?: string | undefined;
  /** Whether it presses to nothing. */
  readonly isClosed?: boolean | undefined;
  /** Whether it is marked, for a row that marks (a file the picker can use). */
  readonly isPressed?: boolean | undefined;
  /** Whether focus arrives on it as its list is drawn. */
  readonly isArrival: boolean;
  readonly onPress: (event: MouseEvent) => void;
  readonly onFocus?: (() => void) | undefined;
  readonly onContextMenu?: ((event: MouseEvent<HTMLButtonElement>) => void) | undefined;
  /** What it says at its end. */
  readonly children?: ReactNode;
}): JSX.Element {
  const name = shownName(props.name);
  const { aside, under } = props;
  const isClosed = props.isClosed === true;
  return (
    <button
      type="button"
      className={`file-picker__row file-picker__row--${props.kind}${props.isFound === true ? " file-picker__row--found" : ""}`}
      data-row-key={props.rowKey}
      aria-label={aside === undefined ? name : `${name}, ${aside}`}
      aria-describedby={props.describedBy}
      aria-pressed={props.isPressed}
      aria-disabled={isClosed ? true : undefined}
      onClick={(event) => {
        if (!isClosed) {
          props.onPress(event);
        }
      }}
      onFocus={props.onFocus}
      onContextMenu={props.onContextMenu}
      {...actsAtOnceMark}
      {...(props.isArrival ? arrivalMark : {})}
    >
      <span className="file-picker__icon" aria-hidden="true">
        {props.icon}
      </span>
      <RowName name={name} under={under} />
      {aside === undefined ? null : (
        <span className="file-picker__aside" aria-hidden="true">
          {aside}
        </span>
      )}
      {props.children}
    </button>
  );
}

/** A row's name, and the line under it where it has one. */
function RowName(props: {
  readonly name: string;
  readonly under: { readonly id: string; readonly text: string } | undefined;
}): JSX.Element {
  const { under } = props;
  const name = <bdi className="file-picker__name">{props.name}</bdi>;
  if (under === undefined) {
    return name;
  }
  return (
    <span className="file-picker__text">
      {name}
      <bdi id={under.id} className="file-picker__under">
        {under.text}
      </bdi>
    </span>
  );
}

/** What the path field shows and does: the path-field half of the picker's PathDraft. */
export interface PathFieldDraft {
  readonly text: string;
  readonly edit: (text: string) => void;
  /** Enter: the typed path opened. */
  readonly submit: () => void;
  /** Tab: the typed path completed, where it can be. */
  readonly tab: () => void;
  readonly leave: (event: FocusEvent) => void;
}

/** The path field: a typed path opened at Enter, Tab completing it (§3.1). */
export function PathField(props: {
  readonly path: PathFieldDraft;
  readonly pathRef: RefObject<HTMLInputElement | null>;
}): JSX.Element {
  const { t } = useTranslation();
  const { path, pathRef } = props;
  return (
    <input
      ref={pathRef}
      className="file-picker__path"
      type="text"
      aria-label={t("filePicker.path")}
      spellCheck={false}
      autoCapitalize="off"
      autoComplete="off"
      value={path.text}
      onChange={(event) => {
        path.edit(event.target.value);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          path.submit();
        } else if (event.key === "Tab") {
          path.tab();
        }
      }}
      onBlur={path.leave}
    />
  );
}
