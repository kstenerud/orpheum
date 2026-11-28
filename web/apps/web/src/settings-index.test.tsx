// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import { Settings } from "./settings.tsx";
import {
  mount,
  servedBy,
  settleAnswers,
  settleUntil,
  unanswered,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

describe("Settings' index, drawn once (pages-spec-3)", () => {
  // The owner, 2026-11-28: drawn as the settings answered, the page was pushed down a moment later
  // as the unread settings' Needs you line arrived above it.
  it("shows one Loading… until the unread settings answered too, then their Needs you line with the pages", async () => {
    const unused = { key: "oldKnob", value: 3, retiredIn: "", retiredReason: "" };
    const answers = {
      "GET /config": [200, { settings: [] }],
      "GET /needs-attention": [200, { items: [] }],
      "GET /secrets": [200, { secrets: [] }],
    } as const;
    const waiting = servedBy({ ...answers, "GET /config/unused": [unanswered] });
    mounted = await mount(withServices(<Settings />, waiting));
    await settleAnswers();
    expect(mounted.container.textContent).toContain("Loading…");
    expect(mounted.container.querySelector(".settings-index")).toBeNull();
    mounted.unmount();
    // Answered, the first drawing of the pages has the Needs you line above them.
    const answered = servedBy({
      ...answers,
      "GET /config/unused": [200, { unusedSettings: [unused] }],
    });
    const drawnWithPages: boolean[] = [];
    const observer = new MutationObserver(() => {
      if (document.querySelector(".settings-index") !== null && drawnWithPages.length === 0) {
        drawnWithPages.push(document.querySelector(`a[href="#settings-unread"]`) !== null);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    mounted = await mount(withServices(<Settings />, answered));
    const shown = mounted;
    await settleUntil(() => shown.container.querySelector(".settings-index") !== null);
    observer.disconnect();
    expect(drawnWithPages).toEqual([true]);
    expect(shown.container.textContent).not.toContain("Loading…");
  });

  it("draws the pages when the unread settings could not be read, as before, not Loading… for ever", async () => {
    const services = servedBy({
      "GET /config": [200, { settings: [] }],
      "GET /needs-attention": [200, { items: [] }],
      "GET /secrets": [200, { secrets: [] }],
      "GET /config/unused": [500, { title: "Internal Server Error", status: 500 }],
    });
    mounted = await mount(withServices(<Settings />, services));
    const shown = mounted;
    await settleUntil(() => shown.container.querySelector(".settings-index") !== null);
    expect(shown.container.textContent).not.toContain("Loading…");
    expect(shown.container.querySelector(`a[href="#settings-unread"]`)).toBeNull();
  });
});
