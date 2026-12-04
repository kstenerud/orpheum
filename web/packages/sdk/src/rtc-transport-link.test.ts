// SPDX-License-Identifier: MPL-2.0

import { expect, it } from "vitest";

import { clientConnections } from "./rtc-transport-link.ts";

it("opens two connections at most: more carried less on a long path and behind a rate cap (D614)", () => {
  expect(clientConnections).toBe(2);
});
