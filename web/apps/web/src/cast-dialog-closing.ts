// SPDX-License-Identifier: MPL-2.0

/**
 * Cast's dialog closing by itself once the cast started from it is taken by its receiver (D468 §1):
 * cast-dialog.tsx draws the dialog and calls it.
 */

import { useEffect, useState } from "react";

import { useLatest } from "./latest.ts";

/**
 * Closes the dialog once a cast started from it is taken by its receiver (D468 §1): the page
 * under it is the cast's remote then, which the dialog would cover. A cast on as it opened leaves it
 * open, to be stopped or gone back to.
 */
export function useClosesOnceTaken(takenCastId: number | undefined, onClose: () => void): void {
  const [openedWith] = useState(takenCastId);
  const closeRef = useLatest(onClose);
  useEffect(() => {
    if (takenCastId !== undefined && takenCastId !== openedWith) {
      closeRef.current();
    }
  }, [takenCastId, openedWith, closeRef]);
}
