// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { backdropOpacityProperty } from "./backdrop-dimming.ts";
import { mount, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { TitleHead } from "./title-head.tsx";

describe("a title's first screen", () => {
  let mounted: Mounted | undefined;

  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    vi.restoreAllMocks();
    document.documentElement.removeAttribute("style");
  });

  it("dims a light backdrop as it loads, so the words over it stay readable (the owner, 2026-11-28)", async () => {
    const root = document.documentElement;
    root.style.setProperty("--color-background", "#0e0f14");
    root.style.setProperty("--color-muted", "#a3a3ad");
    const white = { data: new Uint8ClampedArray(16 * 7 * 4).fill(255) };
    const context = { drawImage: () => undefined, getImageData: () => white };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      context as unknown as CanvasRenderingContext2D,
    );
    mounted = await mount(
      withServices(
        <TitleHead
          backdropSha256="b1"
          art={null}
          name="A film"
          facts={null}
          actions={null}
          hasMainAction={false}
          more={null}
        />,
      ),
    );
    const backdrop = mounted.container.querySelector<HTMLElement>("img.title-head__backdrop");
    backdrop?.style.setProperty("opacity", "0.4"); // the sheet's, which a test's page has not read
    act(() => {
      backdrop?.dispatchEvent(new Event("load"));
    });
    const given = Number.parseFloat(
      backdrop?.style.getPropertyValue(backdropOpacityProperty) ?? "",
    );
    expect(given).toBeGreaterThan(0.1);
    expect(given).toBeLessThan(0.25);
  });
});
