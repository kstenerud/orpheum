// SPDX-License-Identifier: MPL-2.0

import "./field.css";

import { useId, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { FieldState } from "./form-fields.ts";
import { WarningIcon } from "./icons.tsx";

/** What a Field's control takes, so its label names it and its hint and error describe it. */
export interface FieldControl {
  readonly id: string;
  readonly "aria-describedby"?: string;
  readonly "aria-invalid"?: "true";
}

/** What every Field shows, whatever its control. */
export interface FieldWords extends FieldState {
  /** Its name, short, with no colon. */
  readonly label: string;
  /** A line under the label saying more, its examples included; none if undefined. */
  readonly hint?: string | undefined;
  /** Whether it may be left empty: its label then ends in "(optional)" (D538, interface rule 14). */
  readonly isOptional?: boolean | undefined;
}

/**
 * One input of a form (D538, interface rule 14): its label, then its hint and its error, then its
 * control, read in that order, so the hint and the error are heard before typing and no phone
 * keyboard or autofill list covers them. The control is given what ties them to it (FieldControl):
 * the label's `for` names it, and its `aria-describedby` names the hint, then the error, then the
 * form's refusal about it. It has no placeholder: an example goes in the hint. The error is words
 * with the warning icon, never colour alone, and is not an alert: the press that shows it moves
 * focus to the control, which says it.
 */
export function Field(
  props: FieldWords & { readonly children: (control: FieldControl) => ReactNode },
): JSX.Element {
  const ownId = useId();
  const id = props.id ?? ownId;
  return (
    <div className="field">
      <FieldLabel id={id} label={props.label} isOptional={props.isOptional === true} />
      {props.hint === undefined ? null : (
        <span id={`${id}-hint`} className="field__hint">
          {props.hint}
        </span>
      )}
      {props.error === undefined ? null : (
        <span id={`${id}-error`} className="field__error">
          <WarningIcon />
          {props.error}
        </span>
      )}
      {props.children(controlOf(id, props))}
    </div>
  );
}

/** A field's label, naming its control, id, and saying when it may be left empty. */
function FieldLabel(props: {
  readonly id: string;
  readonly label: string;
  readonly isOptional: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <label className="field__label" htmlFor={props.id}>
      {props.label}
      {props.isOptional ? <span className="field__optional"> {t("field.optional")}</span> : null}
    </label>
  );
}

/**
 * What the control of the field with id carries: its id, what describes it (its hint, its error,
 * the form's refusal about it, in that order) and whether it is invalid.
 */
function controlOf(id: string, state: FieldWords): FieldControl {
  const describedBy = [
    state.hint === undefined ? undefined : `${id}-hint`,
    state.error === undefined ? undefined : `${id}-error`,
    state.mark?.["aria-describedby"],
  ].filter((each) => each !== undefined);
  const isInvalid = state.error !== undefined || state.mark?.["aria-invalid"] === "true";
  return {
    id,
    ...(describedBy.length === 0 ? {} : { "aria-describedby": describedBy.join(" ") }),
    ...(isInvalid ? { "aria-invalid": "true" } : {}),
  };
}

/** A text Field's value, and how its control is typed. */
export interface TextFieldProps extends FieldWords {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly name?: string | undefined;
  /** What a browser may fill it with (the forms spec's table; WCAG 1.3.5). */
  readonly autoComplete?: string | undefined;
  /** The keyboard a phone shows: "numeric" for a port, "decimal" for an address. */
  readonly inputMode?: "numeric" | "decimal" | undefined;
  readonly maxLength?: number | undefined;
  /** Whether it is typed as it is, never capitalised or corrected: a household, a name to sign in by. */
  readonly isVerbatim?: boolean | undefined;
  readonly onFocus?: (() => void) | undefined;
  readonly onBlur?: (() => void) | undefined;
}

/** A Field whose control is a line of text: the one way to draw a text input on a form. */
export function TextField(props: TextFieldProps): JSX.Element {
  return (
    <Field {...props}>
      {(control) => (
        <input
          {...control}
          type="text"
          name={props.name}
          autoComplete={props.autoComplete}
          inputMode={props.inputMode}
          maxLength={props.maxLength}
          autoCapitalize={props.isVerbatim === true ? "none" : undefined}
          spellCheck={props.isVerbatim === true ? false : undefined}
          required={props.isOptional !== true}
          value={props.value}
          onFocus={props.onFocus}
          onBlur={props.onBlur}
          onChange={(event) => {
            props.onChange(event.target.value);
          }}
        />
      )}
    </Field>
  );
}
