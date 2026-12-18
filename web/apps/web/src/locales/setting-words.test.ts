// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it, vi } from "vitest";

import { camelKey } from "../catalogue-key.ts";

import { enSettingLabels } from "./en-setting-labels.ts";
import { enSettingsCatalogue } from "./en-settings.ts";

/** What the test reads of node:fs: the client's own types know no Node, as it runs in a browser. */
interface FileReading {
  readonly readFileSync: (file: URL, encoding: "utf8") => string;
}

/** One of the files of keys the core's tests hold its registries to (D642). */
async function sharedKeys(pathFromRoot: string, list: string): Promise<readonly string[]> {
  const { readFileSync } = await vi.importActual<FileReading>("node:fs");
  const file: unknown = JSON.parse(
    readFileSync(new URL(`../../../../../${pathFromRoot}`, import.meta.url), "utf8"),
  );
  const keys: unknown = typeof file === "object" && file !== null ? Object.entries(file) : [];
  const found = Array.isArray(keys)
    ? keys.find((entry): entry is [string, string[]] => Array.isArray(entry) && entry[0] === list)
    : undefined;
  if (found === undefined) {
    throw new Error(`${pathFromRoot} has no ${list}`);
  }
  return found[1].map((key) => camelKey(key)).toSorted();
}

const settingKeysFile = "internal/core/settings/testdata/setting-keys.json";

describe("the settings' words", () => {
  // The server's registry is held to the same file (internal/core/settings/catalogue_test.go): a
  // setting the server has is labelled and described here, so its field never shows its bare key,
  // and one it no longer has keeps no words no field shows.
  it("label and describe exactly the settings the server has", async () => {
    const settings = await sharedKeys(settingKeysFile, "settings");
    expect(settings.length).toBeGreaterThan(100);
    expect(Object.keys(enSettingLabels.labels).toSorted()).toEqual(settings);
    expect(Object.keys(enSettingsCatalogue.descriptions).toSorted()).toEqual(settings);
  });

  it("name every section the server has", async () => {
    const sections = await sharedKeys(settingKeysFile, "sections");
    expect(sections).toHaveLength(13);
    expect(Object.keys(enSettingsCatalogue.sections)).toEqual(
      expect.arrayContaining([...sections]),
    );
  });

  it("describe exactly the secrets a person sets", async () => {
    const secrets = await sharedKeys(
      "internal/core/secrets/testdata/shown-secrets.json",
      "secrets",
    );
    expect(Object.keys(enSettingsCatalogue.secretDescriptions).toSorted()).toEqual(secrets);
  });

  // D509 §3, D517 §2: the alert's setting says, in its details, what is kept and what the warning
  // sign says when.
  it("say in the alert's details what a failure of unknown cause keeps and when the warning sign shows", () => {
    const details: Record<string, string> = enSettingsCatalogue.details;
    expect(details["unknownFailuresAlertPerHour"]).toMatch(
      /kept with everything it said.*warning sign/su,
    );
  });

  // D747: the browser's levelling is what lets Firefox on Android send a voice at all, and on its
  // own it neither turns the film down nor takes the volume buttons, which echo cancelling does.
  it("say the browser's levelling of a microphone is what lets Firefox on Android send a voice, not what turns the film down", () => {
    const details: Record<string, string> = enSettingsCatalogue.details;
    const descriptions: Record<string, string> = enSettingsCatalogue.descriptions;
    const key = "shouldTogetherVoiceBrowserLevelMicrophone";
    expect(details[key]).toMatch(/Without it.*Firefox on Android sends almost nothing/su);
    expect(descriptions[key]).toMatch(/Without it, Firefox on Android sends almost no voice/u);
    expect(`${details[key] ?? ""} ${descriptions[key] ?? ""}`).not.toMatch(
      /turn(s|ing) the film down/u,
    );
  });
});
