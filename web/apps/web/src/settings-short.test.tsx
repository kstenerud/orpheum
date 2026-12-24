// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, expect, it } from "vitest";

import type { Provider, Secret } from "./server-secrets.ts";
import { ShortPageView } from "./settings.tsx";
import type { Setting, SettingValue } from "./setting-values.ts";
import { buttonNamed, click, mount, type Mounted } from "./test-dom.tsx";
import { withInputLayer } from "./test-input-layer.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const ignore = (): void => undefined;

/** A whole-number setting as the server sends it, unanswered unless given a value. */
function setting(changed: Partial<Setting> & Pick<Setting, "key">): Setting {
  return {
    kind: "integer",
    description: "",
    value: null,
    startingValue: null,
    isModified: false,
    isImportant: true,
    section: "general",
    setAtMs: 0,
    ...changed,
  };
}

/** A key the server keeps, unset unless changed. */
function secret(changed: Partial<Secret> & Pick<Secret, "name">): Secret {
  return {
    description: "",
    isSet: false,
    needsReentry: false,
    isMadeByServer: false,
    isInUse: true,
    ...changed,
  };
}

const providers: readonly Provider[] = [
  {
    destination: "tmdbApi",
    name: "TMDB",
    credentials: "accepted",
    ratePerSecond: 4,
    backgroundRatePerSecond: 2,
  },
  {
    destination: "opensubtitles",
    name: "OpenSubtitles",
    credentials: "accepted",
    quota: { remaining: 12, allowed: 20, reservedForUsers: 5, reservedForUsersPercent: 25 },
    ratePerSecond: 1,
    backgroundRatePerSecond: 0.5,
  },
];

const secrets: readonly Secret[] = [
  secret({ name: "tmdbApiKey" }),
  secret({ name: "turnSecret", isSet: true, isMadeByServer: true }),
];

/** The short page drawn with these settings, each save heard. */
async function mountShortPage(
  settings: readonly Setting[],
  saved: [string, SettingValue][] = [],
): Promise<HTMLElement> {
  const changes = {
    problems: new Map(),
    save: (key: string, value: SettingValue) => {
      saved.push([key, value]);
    },
    reset: ignore,
    remove: ignore,
  };
  mounted = await mount(
    withInputLayer(
      <ShortPageView
        settings={settings}
        secrets={{ secrets, providers }}
        arrival=""
        changes={changes}
        keys={changes}
      />,
    ),
  );
  return mounted.container;
}

/** A setting's row, by its key. */
function rowOf(container: HTMLElement, key: string): HTMLElement {
  const row = container.querySelector<HTMLElement>(`#setting-${key}`);
  if (row === null) {
    throw new Error(`no row for ${key}`);
  }
  return row;
}

it("leaves the upload speed to Network, and the update check and the backups' schedule to Updates and backups (ruling K44, D834 §5, D835 §3)", async () => {
  const container = await mountShortPage([
    setting({ key: "serverUploadMbps", minimum: 0, maximum: 10000 }),
    setting({ key: "shouldCheckForUpdates", kind: "bool" }),
    setting({ key: "backupEveryHours", minimum: 1, maximum: 168 }),
  ]);
  expect(container.querySelector("#setting-serverUploadMbps")).toBeNull();
  expect(container.querySelector("#setting-shouldCheckForUpdates")).toBeNull();
  expect(container.querySelector("#setting-backupEveryHours")).toBeNull();
});

it("shows the sign-in lapse in days and saves it in hours (ruling K50)", async () => {
  const saved: [string, SettingValue][] = [];
  const container = await mountShortPage(
    [
      setting({
        key: "sessionIdleExpiryHours",
        value: 89 * 24,
        startingValue: 90 * 24,
        isModified: true,
        minimum: 24,
        maximum: 365 * 24,
      }),
    ],
    saved,
  );
  const row = rowOf(container, "sessionIdleExpiryHours");
  await click(buttonNamed(row, "A sign-in lapses unused after (days): one more"));
  expect(saved).toEqual([["sessionIdleExpiryHours", 2160]]);
});

it("shows what a service has left today and that TMDB has a key of Orpheum's own (ruling K50)", async () => {
  const container = await mountShortPage([]);
  expect(container.textContent).toContain("12 of 20 left today.");
  expect(container.textContent).toContain("Without a key of yours, Orpheum's own is used.");
});

it("shows a secret the server made as made by this server, never to be typed or removed (the plan's answer 2.5)", async () => {
  const container = await mountShortPage([]);
  const row = container.querySelector<HTMLElement>("#secret-turnSecret");
  expect(row?.textContent).toMatch(/^Watch Together relay's secret /u);
  expect(row?.textContent).toContain("made by this server");
  expect(row?.querySelector("input")).toBeNull();
  expect(row?.querySelector("button")).toBeNull();
});
