// SPDX-License-Identifier: MPL-2.0

import type { MouseEvent } from "react";

// Opening a row's ⋯ (more-actions.tsx) by a press elsewhere on the row: a right click or a long press.

/** Opens the ⋯ of a row a right click or a long press was on, where it has one. */
export function openMoreOf(event: MouseEvent<HTMLButtonElement>): void {
  const more =
    event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(".more-actions__button");
  if (more !== null && more !== undefined) {
    event.preventDefault();
    more.click();
  }
}
