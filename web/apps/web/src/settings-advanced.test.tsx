// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { camelKey } from "./catalogue-key.ts";
import { routeOfHref } from "./router.ts";
import { Settings } from "./settings.tsx";
import { AdvancedView } from "./settings-advanced.tsx";
import { isAdvancedWarningSkippedKey } from "./settings-advanced-hooks.ts";
import { sectionOrder } from "./settings-pages.ts";
import type { Setting } from "./setting-values.ts";
import {
  buttonWithText,
  click,
  enter,
  mount,
  servedBy,
  settleUntil,
  switchNamed,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { onTelevision } from "./test-television.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  localStorage.clear();
});

/** What the test reads of node:fs: the client's own types know no Node, as it runs in a browser. */
interface FileReading {
  readonly readFileSync: (file: URL, encoding: "utf8") => string;
}

/** Node's own URL: happy-dom's, the global here, is no file's to node:fs. */
type FileAddressing = Readonly<Record<"URL", typeof URL>>;

/** Every setting's key the core's registry has (D642), in the web's case. */
async function registryKeys(): Promise<readonly string[]> {
  const { readFileSync } = await vi.importActual<FileReading>("node:fs");
  const FileUrl = (await vi.importActual<FileAddressing>("node:url")).URL;
  const file = JSON.parse(
    readFileSync(
      new FileUrl("../../../../internal/core/settings/testdata/setting-keys.json", import.meta.url),
      "utf8",
    ),
  ) as { readonly settings: readonly string[] };
  return file.settings.map((key) => camelKey(key));
}

/** A setting as the server sends it, at its starting value unless changed. */
function setting(changed: Partial<Setting> & Pick<Setting, "key">): Setting {
  return {
    kind: "string",
    description: "",
    value: "a",
    startingValue: "a",
    isModified: false,
    isImportant: true,
    section: "general",
    setAtMs: 0,
    ...changed,
  };
}

const ignore = (): void => undefined;

/** Advanced settings drawn with fixed values, searched for search. */
function drawn(
  settings: readonly Setting[],
  filter: { readonly search?: string; readonly isOnlySet?: boolean },
): string {
  return renderToStaticMarkup(
    withServices(
      <AdvancedView
        settings={settings}
        search={filter.search ?? ""}
        onSearch={ignore}
        isOnlySet={filter.isOnlySet ?? false}
        onOnlySet={ignore}
        isFoldedAtFirst={false}
        arrival=""
        changes={{ problems: new Map(), save: ignore, reset: ignore }}
      />,
    ),
  );
}

/** The answers Advanced settings reads, its settings those given. */
function served(settings: readonly Setting[]): ReturnType<typeof servedBy> {
  return servedBy({
    "GET /config": [200, { settings }],
    "GET /config/unused": [200, { unusedSettings: [] }],
  });
}

/** Advanced settings' warning, where it is open. */
function wall(): HTMLDialogElement | null {
  return document.querySelector<HTMLDialogElement>("dialog[open]");
}

const zone = setting({ key: "timeZone" });

it("finds every setting the registry has by its key and lets it be changed, the address in the home a link to Network (rulings K52, K54)", async () => {
  const keys = await registryKeys();
  expect(keys.length).toBeGreaterThan(100);
  const settings = keys.map((key, index) =>
    setting({ key, section: sectionOrder[index % sectionOrder.length] ?? "general" }),
  );
  const unfound = keys.filter((key) => {
    const markup = drawn(settings, { search: key });
    const row = markup.slice(markup.indexOf(`id="setting-${key}"`));
    // Network asks before an admin away turns administering from away off (D860 §4).
    if (
      key === "addressAtHome" ||
      key === "addressAtHomeLearnedFrom" ||
      key === "shouldAdministerFromAway"
    ) {
      return !row.startsWith(
        `id="setting-${key}"><div class="setting-line__control"><a href="/network"`,
      );
    }
    return !markup.includes(`id="setting-${key}"`) || !row.includes("<input");
  });
  expect(unfound).toEqual([]);
});

it("shows only those someone set, even to their default, with Only those someone set (ruling K53)", () => {
  const markup = drawn(
    [zone, setting({ key: "sortLocale", isModified: true }), setting({ key: "logLevel" })],
    { isOnlySet: true },
  );
  expect(markup).toContain('id="setting-sortLocale"');
  expect(markup).not.toContain('id="setting-timeZone"');
  expect(markup).not.toContain('id="setting-logLevel"');
  expect(drawn([zone], {})).toContain('id="setting-timeZone"');
});

it("asks before Advanced settings each time until told not to, its switch asking again (ruling K51)", async () => {
  const services = served([zone]);
  mounted = await mount(withServices(<Settings page="advanced" />, services));
  await settleUntil(() => wall() !== null);
  await click(buttonWithText(wall() ?? document.body, "Show advanced settings"));
  await settleUntil(() => document.querySelector("#setting-timeZone") !== null);
  expect(localStorage.getItem(isAdvancedWarningSkippedKey)).toBeNull();
  mounted.unmount();
  mounted = await mount(withServices(<Settings page="advanced" />, services));
  await settleUntil(() => wall() !== null);
  const ask = wall()?.querySelector<HTMLInputElement>("input[type=checkbox]");
  expect(ask?.checked).toBe(true);
  await click(ask);
  await click(buttonWithText(wall() ?? document.body, "Show advanced settings"));
  expect(localStorage.getItem(isAdvancedWarningSkippedKey)).toBe("1");
  mounted.unmount();
  mounted = await mount(withServices(<Settings page="advanced" />, services));
  const shown = mounted;
  await settleUntil(() => shown.container.querySelector("#setting-timeZone") !== null);
  expect(wall()).toBeNull();
  await click(switchNamed(shown.container, "Ask before showing advanced settings in this browser"));
  expect(localStorage.getItem(isAdvancedWarningSkippedKey)).toBeNull();
  shown.unmount();
  mounted = await mount(withServices(<Settings page="advanced" />, services));
  await settleUntil(() => wall() !== null);
});

it("lands a link to one setting on its row, focus arriving there, past the warning (ruling K55)", async () => {
  const route = routeOfHref("/settings/slow-links?setting=chunkHoldSeconds");
  expect(route).toEqual({ screen: "settings", page: "advanced", setting: "chunkHoldSeconds" });
  if (route.screen !== "settings") {
    throw new Error("not Settings");
  }
  const settings = [zone, setting({ key: "chunkHoldSeconds", section: "slowLinks" })];
  mounted = await mount(
    withServices(<Settings page={route.page} setting={route.setting} />, served(settings)),
  );
  const shown = mounted;
  await settleUntil(() => shown.container.querySelector("#setting-chunkHoldSeconds") !== null);
  expect(wall()).toBeNull();
  expect(
    shown.container.querySelector("#setting-chunkHoldSeconds")?.getAttribute("data-focus-start"),
  ).toBe("arrival");
  expect(shown.container.querySelectorAll('[data-focus-start="arrival"]')).toHaveLength(1);
});

describe("on a television (ruling K56)", () => {
  onTelevision({ vi, beforeEach, afterEach });

  it("starts each section folded, in today's order, a search opening the one it finds in", async () => {
    localStorage.setItem(isAdvancedWarningSkippedKey, "1");
    const settings = [zone, setting({ key: "logLevel", section: "diagnostics" })];
    mounted = await mount(withServices(<Settings page="advanced" />, served(settings)));
    const shown = mounted;
    await settleUntil(() => shown.container.querySelector("details.settings__fold") !== null);
    const folds = [
      ...shown.container.querySelectorAll<HTMLDetailsElement>("details.settings__fold"),
    ];
    // A section with no setting has no fold; those there keep today's order.
    expect(folds.map((fold) => fold.id)).toEqual(["settings-general", "settings-diagnostics"]);
    expect(folds.some((fold) => fold.open)).toBe(false);
    await enter(shown.container.querySelector("search input"), "log level");
    const diagnostics = shown.container.querySelector<HTMLDetailsElement>("#settings-diagnostics");
    expect(diagnostics?.open).toBe(true);
    expect(diagnostics?.querySelector("#setting-logLevel")).not.toBeNull();
  });
});
