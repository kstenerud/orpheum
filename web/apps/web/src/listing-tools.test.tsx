// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ListCriteria } from "./list-filters.ts";
import type { ShownCriteria } from "./list-criteria.ts";
import { ListCriteriaButton } from "./listing-tools.tsx";
import { mount, type Mounted } from "./test-dom.tsx";
import { atPhoneWidth } from "./test-phone-width.ts";
import { withServices } from "./test-services.tsx";

const ignore = (): void => undefined;

/** A list sorted by name, narrowed by nothing. */
const byName: ListCriteria = {
  query: "",
  choice: { sort: "name", order: "ascending" },
  filters: {},
};

const criteria: ShownCriteria = {
  shown: byName,
  listed: byName,
  change: ignore,
  onOpenChange: ignore,
  chipsKind: undefined,
  genres: [],
  onGenres: ignore,
};

/** Sort and filter's button, drawn on this test's device. */
function criteriaButton(): Promise<Mounted> {
  return mount(withServices(<ListCriteriaButton criteria={criteria} sorts={["name"]} />));
}

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

describe("Sort and filter's button, on a desk", () => {
  it("shows its name beside its icon", async () => {
    mounted = await criteriaButton();
    expect(mounted.container.querySelector(".list-criteria__open")?.textContent).toBe(
      "Sort and filter",
    );
  });
});

describe("Sort and filter's button, on a phone", () => {
  atPhoneWidth({ vi, beforeEach, afterEach });

  it("is its icon and its summary alone, its name still its accessible name's", async () => {
    mounted = await criteriaButton();
    const button = mounted.container.querySelector(".list-criteria__button");
    expect(button?.querySelector(".list-criteria__open")).toBeNull();
    expect(button?.querySelector(".list-criteria__summary")).not.toBeNull();
    expect(button?.getAttribute("aria-label")).toMatch(/^Sort and filter: /u);
  });
});
