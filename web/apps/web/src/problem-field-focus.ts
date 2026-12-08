// SPDX-License-Identifier: MPL-2.0

import { focusWithTheBrowsersRing } from "./focus-navigation.ts";

/**
 * Moves focus to the field with fieldId, the first a press of its form's button found a problem with
 * (useFormFields' check, field.tsx), which then says it; its ring left to the browser's own rule.
 * Nothing where the page has no such field.
 */
export function focusTheProblemField(fieldId: string): void {
  focusWithTheBrowsersRing(document.getElementById(fieldId));
}
