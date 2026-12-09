// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ConvenienceArea, EndsAt } from "./convenience-area.tsx";
import { endsAtSaidEveryMs } from "./ends-at.ts";
import { i18n } from "./i18n.ts";
import { mount, type Mounted } from "./test-dom.tsx";

let mounted: Mounted | undefined;

afterEach(async () => {
  vi.useRealTimers();
  mounted?.unmount();
  mounted = undefined;
  await i18n.changeLanguage("en");
});

describe("the overlay's convenience area (D407 §1)", () => {
  it("says when the film ends in the person's chosen language, not the browser's (the code audit of 2026-11-21, finding 9)", async () => {
    await i18n.changeLanguage("ar-EG");
    mounted = await mount(
      <ConvenienceArea
        film={{ videoRef: createRef(), readLinkKbps: () => undefined, failure: undefined }}
        offer={undefined}
        hasOffer={false}
        isOverlayFull={true}
        onOffered={() => undefined}
        ends={{ leftMs: 60_000 }}
        areaRef={createRef()}
      />,
    );
    const endsAt = mounted.container.querySelector(".convenience-area__ends")?.textContent;
    expect(endsAt).toContain("Ends:");
    expect(endsAt).toMatch(/[٠-٩]/u); // the chosen language's digits, where the browser's are 0-9
  });

  it("says a paused film's end later as the clock moves on under it", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    vi.setSystemTime(new Date(2026, 0, 1, 20, 0, 0));
    mounted = await mount(<EndsAt leftMs={3_600_000} isShown={true} />);
    const said = (): string =>
      mounted?.container.querySelector(".convenience-area__ends")?.textContent ?? "";
    expect(said()).toContain("9:00");
    vi.setSystemTime(new Date(2026, 0, 1, 20, 20, 0));
    act(() => {
      vi.advanceTimersByTime(endsAtSaidEveryMs);
    });
    expect(said()).toContain("9:20");
  });
});
