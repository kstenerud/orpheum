// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, beforeEach, expect, it } from "vitest";

import { Settings } from "./settings.tsx";
import { isAdvancedWarningSkippedKey } from "./settings-advanced-hooks.ts";
import {
  buttonWithText,
  click,
  mount,
  servedBy,
  settleUntil,
  type Answers,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

// Advanced settings' warning is past: these tests are of what lies behind it (settings-advanced.test.tsx).
beforeEach(() => {
  localStorage.setItem(isAdvancedWarningSkippedKey, "1");
});

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  localStorage.clear();
});

const retired = {
  key: "resumeMinPercent",
  value: 12,
  retiredIn: "v0.3.0",
  retiredReason: "renamed inProgressAfterPercent",
};
const typo = { key: "reader_limt", value: 3 };

/** Settings' other reads, answered with nothing to say. */
const pageAnswers: Answers = {
  "GET /config": [200, { settings: [] }],
  "GET /secrets": [200, { secrets: [] }],
  "GET /needs-attention": [200, { items: [] }],
};

it("keeps the settings this release does not read at Advanced settings' foot, folded, and out of Needs you (ruling K57)", async () => {
  const services = servedBy({
    ...pageAnswers,
    "GET /config": [
      200,
      {
        settings: [
          {
            key: "logLevel",
            kind: "string",
            description: "",
            value: "info",
            startingValue: "info",
            isModified: false,
            isImportant: true,
            section: "diagnostics",
            setAtMs: 0,
          },
        ],
      },
    ],
    "GET /config/unused": [200, { unusedSettings: [retired, typo] }],
  });
  mounted = await mount(withServices(<Settings page="advanced" />, services));
  const container = mounted.container;
  await settleUntil(() => container.querySelector("#settings-unread") !== null);
  const fold = container.querySelector<HTMLDetailsElement>("details#settings-unread");
  expect(fold?.open).toBe(false);
  const folds = [...container.querySelectorAll("details")];
  expect(folds.at(-1)).toBe(fold);
  expect(folds.length).toBeGreaterThan(1);
  expect(container.querySelector('a[href="#settings-unread"]')).toBeNull();
  expect(container.textContent).not.toContain("Needs you");
  mounted.unmount();
  mounted = await mount(withServices(<Settings />, services));
  const short = mounted.container;
  await settleUntil(() => short.querySelector("#settings-household") !== null);
  expect(short.querySelector("#settings-unread")).toBeNull();
  expect(short.textContent).not.toContain("not read by this release");
});

it("lists the settings this release does not read with why, and deletes one only once confirmed (D202 §2)", async () => {
  const heard: Heard[] = [];
  const services = servedBy(
    {
      ...pageAnswers,
      "GET /config/unused": [
        [200, { unusedSettings: [retired, typo] }],
        [200, { unusedSettings: [typo] }],
      ],
      "DELETE /config/unused/resumeMinPercent": [204, undefined],
    },
    heard,
  );
  mounted = await mount(withServices(<Settings page="advanced" />, services));
  const container = mounted.container;
  await settleUntil(() => container.querySelector("#settings-unread") !== null);
  expect(container.textContent).toContain(
    "resumeMinPercent = 12: retired in v0.3.0, renamed inProgressAfterPercent",
  );
  expect(container.textContent).toContain(
    "reader_limt = 3: no release has read it, so probably a typo",
  );
  await click(
    container.querySelector(':is(button, [role=button])[aria-label="Delete resumeMinPercent"]'),
  );
  expect(heard.some((each) => each.methodAndPath.startsWith("DELETE"))).toBe(false);
  expect(document.querySelector("dialog[open]")?.textContent).toContain("Delete resumeMinPercent?");
  await click(buttonWithText(container, "Delete it"));
  expect(
    heard
      .filter((each) => each.methodAndPath.startsWith("DELETE"))
      .map((each) => each.methodAndPath),
  ).toEqual(["DELETE /config/unused/resumeMinPercent"]);
  expect(container.textContent).not.toContain("resumeMinPercent");
  expect(container.textContent).toContain("reader_limt = 3: no release has read it");
});

it("says nothing of them while every setting is one this release reads", async () => {
  const services = servedBy({
    ...pageAnswers,
    "GET /config/unused": [200, { unusedSettings: [] }],
  });
  mounted = await mount(withServices(<Settings page="advanced" />, services));
  const container = mounted.container;
  await settleUntil(() => container.querySelector("search input") !== null);
  expect(container.querySelector("#settings-unread")).toBeNull();
  expect(container.textContent).not.toContain("Needs you");
});
