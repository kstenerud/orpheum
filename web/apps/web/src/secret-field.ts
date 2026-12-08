// SPDX-License-Identifier: MPL-2.0

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

/**
 * A key's or password's field on the settings page (settings-keys.tsx, D538 §9): what is typed, and
 * when it is sent.
 */

/**
 * A secret's field and what saves it: what is typed is sent on Enter or as focus leaves the field and
 * its Show password button, and the field is emptied, never showing it again. Nothing is sent as the
 * page closes or the person moves to another (D538 §9).
 */
export function useSecretField(
  name: string,
  onSave: (name: string, value: string) => void,
): {
  readonly text: string;
  readonly setText: (text: string) => void;
  readonly commit: () => void;
} {
  const [fieldText, setFieldText] = useState("");
  const typedRef = useRef("");
  const setText = useCallback((next: string): void => {
    typedRef.current = next;
    setFieldText(next);
  }, []);
  const commit = useCallback((): void => {
    if (typedRef.current === "") {
      return;
    }
    onSave(name, typedRef.current);
    typedRef.current = "";
    setFieldText("");
  }, [name, onSave]);
  return { text: fieldText, setText, commit };
}

/**
 * Commits a key's field, with onCommit, as focus leaves the form of formRef: leaving the field for its
 * own Show password button, inside the form, is not leaving it.
 */
export function useCommitsAsFocusLeaves(
  formRef: RefObject<HTMLFormElement | null>,
  onCommit: () => void,
): void {
  useEffect(() => {
    const form = formRef.current;
    if (form === null) {
      return undefined;
    }
    const left = (event: FocusEvent): void => {
      const toward = event.relatedTarget;
      if (!(toward instanceof Node && form.contains(toward))) {
        onCommit();
      }
    };
    form.addEventListener("focusout", left);
    return () => {
      form.removeEventListener("focusout", left);
    };
  }, [formRef, onCommit]);
}
