// SPDX-License-Identifier: MPL-2.0

/** A wait that has held long enough: Cast's menu's unreached server, a Play page's word of a cast. */

import { useEffect, useState } from "react";

/** Whether isWaiting has held for waitMs, until it no longer does. */
export function useHasWaited(isWaiting: boolean, waitMs: number): boolean {
  const [hasWaited, setHasWaited] = useState(false);
  if (!isWaiting && hasWaited) {
    setHasWaited(false);
  }
  useEffect(() => {
    if (!isWaiting) {
      return undefined;
    }
    const timer = setTimeout(() => {
      setHasWaited(true);
    }, waitMs);
    return () => {
      clearTimeout(timer);
    };
  }, [isWaiting, waitMs]);
  return isWaiting && hasWaited;
}
