// SPDX-License-Identifier: MPL-2.0

import { useEffect, useState } from "react";

import { arriveWhenDrawn, focusAndShow } from "./focus-navigation.ts";
import { useServices } from "./services.ts";

/** Where Advanced settings' warning stands: asked, shown past, or cancelled. */
type Wall = "asked" | "past" | "cancelled";

/** Advanced settings' warning as it is answered, and what each answer does. */
interface AdvancedWallAnswers {
  readonly isPast: boolean;
  readonly show: () => void;
  readonly cancel: () => void;
}

/**
 * Advanced settings' warning (D836 §2, ruling K51), past at first where isPastAtFirst. Cancel leads
 * back to Settings, but only once the answer is settled: the warning's confirm closes it, a cancel,
 * before it shows, and both land in one render, the show last, so a confirm never leads away. Past
 * it, focus arrives on the page anew: no address changed, so the input layer gives no arrival, and
 * the warning's opener went with the short page, leaving focus on nothing. Where the page opened past
 * the warning, the input layer's own arrival stands.
 */
export function useAdvancedWall(isPastAtFirst: boolean): AdvancedWallAnswers {
  const { navigation } = useServices();
  const [wall, setWall] = useState<Wall>(isPastAtFirst ? "past" : "asked");
  const [wasAsked] = useState(!isPastAtFirst);
  useEffect(() => {
    if (wall === "cancelled") {
      navigation.go({ screen: "settings" });
      return undefined;
    }
    return wasAsked && wall === "past"
      ? arriveWhenDrawn(
          () => document.querySelector("main"),
          (element) => {
            focusAndShow(element, false);
          },
        )
      : undefined;
  }, [navigation, wall, wasAsked]);
  return {
    isPast: wall === "past",
    show: () => {
      setWall("past");
    },
    cancel: () => {
      setWall("cancelled");
    },
  };
}
