// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { sourcesHere } from "./test-sources.ts";

/** An import of browserStorage from its module, over one line or many. */
const importsBrowserStorage =
  /import\s*\{[^}]*\bbrowserStorage\b[^}]*\}\s*from\s*"\.\/browser-storage\.ts"/u;

/**
 * The sources that reach the browser's storage themselves rather than through Services.storage, so
 * that a native client can supply its own (audit-client-2026-12-30 (b)). The assembly makes the one
 * storage and hands it to the services; the rest are not yet moved, each read outside React or
 * kept as a store of the page, and come off this list as each takes its storage from a caller who
 * holds the services. A new site fails; a site gone and still listed fails too, so the list says
 * what is left.
 */
const allowed: Readonly<Record<string, string>> = {
  "client-start.ts": "the assembly: makes the storage the services hand on",
  "test-services.tsx": "the tests' services: the test environment's own storage",
  "cast.ts": "not yet moved: startCast, called from five places outside React",
  "client-origin-run.ts": "not yet moved: the run before React, heldAt and holdingsOf",
  "controller-choice.ts": "not yet moved: the OK button read by the input layer",
  "data-cap.ts": "not yet moved: the page's one set of data caps, deviceDataCaps",
  "device-film.ts": "not yet moved: the film played here, read and written by many plain callers",
  "display-calibration.ts": "not yet moved: applied before React and from the loader",
  "failure-reports.ts": "not yet moved: the guest's credential of a report sent outside React",
  "home-rows-shown.ts": "not yet moved: the rows kept, read by plain functions the tests call",
  "kept-level.ts": "not yet moved: a level read when its module loads",
  "magnification.ts": "not yet moved: applied before React and from the loader",
  "sound-latency.ts": "not yet moved: read in the media pipeline",
  "start-needed.ts": "not yet moved: read by the player's start, outside React",
  "talking-face-choice.ts": "not yet moved: a module's cache of the choice",
  "together-mine.ts": "not yet moved: the moves of a guest's place, chained through take-over",
  "together-sound.ts": "not yet moved: the defaults of its exported reads",
  "watching.ts": "not yet moved: the flag to start on the film's picture, read as playing starts",
};

describe("the browser's storage, reached through the services", () => {
  it("is imported only by the assembly and the sources listed as not yet moved", () => {
    const found = [...sourcesHere(".ts"), ...sourcesHere(".tsx")]
      .filter(([name, text]) => name !== "browser-storage.ts" && importsBrowserStorage.test(text))
      .map(([name]) => name)
      .sort();
    expect(found).toEqual(Object.keys(allowed).sort());
  });

  it("finds an import over many lines", () => {
    expect(
      importsBrowserStorage.test(
        'import {\n  tabStorage,\n  browserStorage,\n} from "./browser-storage.ts";',
      ),
    ).toBe(true);
    expect(importsBrowserStorage.test('import { tabStorage } from "./browser-storage.ts";')).toBe(
      false,
    );
  });
});
