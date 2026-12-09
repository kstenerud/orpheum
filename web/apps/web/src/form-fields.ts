// SPDX-License-Identifier: MPL-2.0

import type { TFunction } from "i18next";
import { useCallback, useId, useState } from "react";

import { focusTheProblemField } from "./problem-field-focus.ts";

/**
 * What a field carries while the failure shown is about what was typed in it: marked invalid, and
 * described by the line that says why, so a screen reader on the field hears both. Nothing
 * otherwise.
 */
export interface FieldMark {
  readonly "aria-invalid"?: "true";
  readonly "aria-describedby"?: string;
}

/**
 * Where a form stands on one of its fields (useFormFields's fieldOf): the id its control takes, so a
 * press of the form's button can move focus to it; what is wrong with what is in it, said at the
 * field; and its mark while the form's last refusal is about it.
 */
export interface FieldState {
  readonly id?: string | undefined;
  readonly error?: string | undefined;
  readonly mark?: FieldMark | undefined;
}

/** One field's problem a press of the form's button found: the field, and what is wrong, if anything. */
export type FieldProblem = readonly [field: string, problem: string | undefined];

/** A form's fields: where each stands, and the press of its button that checks them. */
export interface FormFields {
  /** The id the line saying what the form's last refusal was carries, which a marked field is described by. */
  readonly problemId: string;
  /** The mark of the field named field, by where the server locates it ("body.name"). */
  readonly markOf: (field: string) => FieldMark;
  /** Where the field named field stands, for its Field: its id, its error and its mark. */
  readonly fieldOf: (field: string) => FieldState;
  /**
   * The field's change handler, onChange, which also takes its error and its mark away: what was
   * wrong is no longer what is typed.
   */
  readonly editing: <V>(field: string, onChange: (value: V) => void) => (value: V) => void;
  /**
   * The check a press of the form's button makes before it does anything (D538, interface rule 14):
   * each problem found shows at its own field and focus moves to the first, which says it; whether
   * there were none, so the press may go on. The button is never disabled for what the form holds.
   */
  readonly check: (problems: readonly FieldProblem[]) => boolean;
}

/**
 * A form's fields' states: the problems its last press of its button found (check), each until its
 * field is edited; and its fields marked by the last refusal, failed (a server's refusal's are
 * failedFields'), aria-invalid and described by the line with problemId, until each is edited or the
 * refusal goes: the form sent again, or another refusal. A failure not about what was typed, the
 * network's or a server busy, names none and marks none. failure is what failed, compared by
 * identity: each failure is a new one.
 */
export function useFormFields(failure: unknown, failed: readonly string[]): FormFields {
  const formId = useId();
  const problemId = `${formId}-problem`;
  const [seen, setSeen] = useState<unknown>(failure);
  const [edited, setEdited] = useState<readonly string[]>([]);
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({});
  if (seen !== failure) {
    // A new failure, or none: what was edited since the last one no longer counts.
    setSeen(failure);
    setEdited([]);
  }
  const markOf = (field: string): FieldMark =>
    failure !== undefined && failed.includes(field) && !edited.includes(field)
      ? { "aria-invalid": "true", "aria-describedby": problemId }
      : {};
  const idOf = useCallback((field: string) => `${formId}-${field}`, [formId]);
  const fieldOf = (field: string): FieldState => ({
    id: idOf(field),
    error: errors[field],
    mark: markOf(field),
  });
  const editing = useCallback(
    <V>(field: string, onChange: (value: V) => void) =>
      (value: V): void => {
        setEdited((fields) => (fields.includes(field) ? fields : [...fields, field]));
        setErrors((shown) =>
          field in shown
            ? Object.fromEntries(Object.entries(shown).filter(([each]) => each !== field))
            : shown,
        );
        onChange(value);
      },
    [],
  );
  const check = useCallback(
    (problems: readonly FieldProblem[]): boolean => {
      const found = problems.filter(
        (each): each is readonly [string, string] => each[1] !== undefined,
      );
      setErrors(Object.fromEntries(found));
      const first = found[0];
      if (first !== undefined) {
        focusTheProblemField(idOf(first[0]));
      }
      return first === undefined;
    },
    [idOf],
  );
  return { problemId, markOf, fieldOf, editing, check };
}

/**
 * What a field left empty says, where it has no words of its own (the forms spec): "Enter" and its
 * label, as the label reads in a sentence; undefined while it holds something.
 */
export function missingText(t: TFunction, label: string, value: string): string | undefined {
  return value === "" ? t("field.missing", { label: label.toLocaleLowerCase() }) : undefined;
}
