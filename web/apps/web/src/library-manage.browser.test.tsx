// SPDX-License-Identifier: MPL-2.0

/**
 * A library's folder lines (library-manage.tsx's RootLine), in a real browser as the app lays them
 * out: each is a block, as a warning sign's pop-up cannot sit in a paragraph, spaced as a paragraph
 * is (base.css), so the line under it does not run into it.
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import { RootLine } from "./library-manage.tsx";
import { mount, servedBy, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

describe("a library's folder line", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("has a paragraph's spacing below it and a paragraph's width", async () => {
    mounted = await mount(
      withServices(
        <ul>
          <RootLine
            root={{
              nodeName: "nas",
              rootPath: "/tank/media/films",
              lastScanOutcome: "complete",
              missingMountPaths: null,
            }}
            onAnswer={() => undefined}
          />
        </ul>,
        servedBy({}),
      ),
    );
    // What the tokens come to here, read off an element given them.
    const tokens = document.createElement("div");
    tokens.style.marginBlockEnd = "var(--space-3)";
    tokens.style.maxWidth = "var(--size-reading)";
    document.body.append(tokens);
    const spacing = getComputedStyle(tokens).marginBlockEnd;
    const reading = getComputedStyle(tokens).maxWidth;
    tokens.remove();
    const line = mounted.container.querySelector(".library__folder-line");
    expect(line).not.toBeNull();
    const style = getComputedStyle(line ?? document.body);
    expect(spacing).not.toBe("0px");
    expect(style.marginBlockEnd).toBe(spacing);
    expect(style.marginBlockStart).toBe("0px");
    expect(style.maxWidth).toBe(reading);
  });
});
