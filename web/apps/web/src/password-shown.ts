// SPDX-License-Identifier: MPL-2.0

import { useEffect, useState, type RefObject } from "react";

/**
 * Whether a password field shows its password (PasswordField), and its setter: hidden at first, and
 * hidden again as the form of the field's input, inputRef's, is sent, so a password shown to check
 * it is not left on the screen.
 */
export function usePasswordShownUntilSent(
  inputRef: RefObject<HTMLInputElement | null>,
): readonly [boolean, (isShown: boolean) => void] {
  const [isShown, setIsShown] = useState(false);
  useEffect(() => {
    const form = inputRef.current?.form;
    if (form === null || form === undefined) {
      return undefined;
    }
    const hide = (): void => {
      setIsShown(false);
    };
    form.addEventListener("submit", hide);
    return () => {
      form.removeEventListener("submit", hide);
    };
  }, [inputRef]);
  return [isShown, setIsShown];
}
