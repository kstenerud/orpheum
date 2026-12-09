// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import type { JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useNewLibraryHours } from "./library-create.ts";
import { mount, servedBy, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  vi.restoreAllMocks();
});

const noHours = new Error("the server did not say the hours");

/** Finds no hours in any settings list. */
function hoursOfNone(): number {
  throw noHours;
}

/** Shows the state of the new library's hours. */
function HoursState(): JSX.Element {
  return <p>{useNewLibraryHours(hoursOfNone).state}</p>;
}

describe("the hours a new library starts with", () => {
  it("tells the console, once, that the settings held no hours, as a failed read is", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mounted = await mount(
      withServices(<HoursState />, servedBy({ "GET /config": [200, { settings: [] }] })),
    );
    expect(mounted.container.textContent).toBe("failed");
    const told = consoleError.mock.calls.filter((call) => call.includes(noHours));
    expect(told).toHaveLength(1);
  });
});
