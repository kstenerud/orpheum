// SPDX-License-Identifier: MPL-2.0

/**
 * The Privacy page (privacy.tsx) in a real browser as the app lays it out: its whole text, lists and
 * paragraphs alike, at the one reading measure, on a wide screen as on any (ui.md).
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import { PrivacyPage } from "./privacy.tsx";
import { mount, type Mounted } from "./test-dom.tsx";

/** A length a token names, in pixels, as the page's root lays it out. */
function tokenPx(name: string): number {
  const probe = document.createElement("div");
  probe.style.inlineSize = `var(${name})`;
  document.body.append(probe);
  const px = probe.getBoundingClientRect().width;
  probe.remove();
  return px;
}

describe("the Privacy page", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("sets its points and its paragraphs at the one reading measure on a wide screen", async () => {
    await page.viewport(1440, 900);
    mounted = await mount(<PrivacyPage />);
    const heading = mounted.container.querySelector("h1")?.getBoundingClientRect() ?? new DOMRect();
    const lines = [...mounted.container.querySelectorAll<HTMLElement>("p, li")];
    expect(lines.length).toBeGreaterThan(2);
    const readingEnds = heading.left + tokenPx("--size-reading");
    for (const line of lines) {
      expect(line.getBoundingClientRect().right).toBeLessThanOrEqual(readingEnds + 0.5);
    }
  });
});
