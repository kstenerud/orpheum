// SPDX-License-Identifier: MPL-2.0

import type { components } from "@orpheum/sdk/gen/api";

import { connectionOf } from "./data-cap.ts";
import { deviceNow, touchPointsHere } from "./device-description.ts";

/** One of the device's facts, as a report carries it: "Screen", "1920×1080". */
export type Fact = components["schemas"]["ProblemReportFactBody"];

/** The Network Information API's words this reports, where the browser has it (Chromium's). */
const networkKeys = ["type", "effectiveType", "downlink", "rtt", "saveData"] as const;

/** What the browser says of its network ("type wifi, effectiveType 4g, downlink 10"), or "". */
function networkOf(connection: EventTarget | undefined): string {
  if (connection === undefined) {
    return "";
  }
  const said: string[] = [];
  for (const key of networkKeys) {
    const value: unknown = Reflect.get(connection, key);
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      said.push(`${key} ${String(value)}`);
    }
  }
  return said.join(", ");
}

/**
 * What the device says of itself for a report (D524 §2): its screen and window, how dense its
 * pixels are, its language and time zone, its touch, how the person presses it (deviceNow's input: a
 * television by its remote, D912), and its network where the browser says. The
 * server adds the browser's own words for itself (its user agent). The names are the report's, in
 * English, for whoever reads it, not the person's language.
 */
export function deviceFacts(): Fact[] {
  const facts: Fact[] = [
    { name: "Screen", value: `${String(window.screen.width)}×${String(window.screen.height)}` },
    { name: "Window", value: `${String(window.innerWidth)}×${String(window.innerHeight)}` },
    { name: "Pixel ratio", value: String(window.devicePixelRatio) },
    { name: "Language", value: navigator.language },
    { name: "Time zone", value: Intl.DateTimeFormat().resolvedOptions().timeZone },
    { name: "Touch points", value: String(touchPointsHere()) },
    { name: "Pressed by", value: deviceNow().input },
  ];
  const network = networkOf(connectionOf(navigator));
  return network === "" ? facts : [...facts, { name: "Network", value: network }];
}
