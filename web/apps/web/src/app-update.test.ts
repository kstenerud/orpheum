// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { builtScriptOf, createUpdateWatch, ownScriptOf } from "./app-update.ts";
import { takeReloadNote } from "./reload-note.ts";

describe("a page out of date", () => {
  it("is one whose own script an answer names otherwise, and only then", () => {
    const watch = createUpdateWatch();
    let told = 0;
    watch.subscribe(() => {
      told += 1;
    });
    watch.noteServed("index-old.js", "index-old.js");
    watch.noteServed("index-old.js", null);
    expect(watch.isOutdated()).toBe(false);
    watch.noteServed("index-old.js", "index-new.js");
    watch.noteServed("index-old.js", "index-newer.js");
    expect(watch.isOutdated()).toBe(true);
    expect(told).toBe(1);
  });

  it("is never a development page, which has no built script", () => {
    const watch = createUpdateWatch();
    watch.noteServed(undefined, "index-new.js");
    expect(watch.isOutdated()).toBe(false);
  });

  it("knows its own script from the page's entry", () => {
    document.head.innerHTML =
      '<script type="module" crossorigin src="/assets/index-DCLi77_b.js"></script>';
    expect(ownScriptOf(document)).toBe("index-DCLi77_b.js");
    document.head.innerHTML = '<script type="module" src="/src/main.tsx"></script>';
    expect(ownScriptOf(document)).toBeUndefined();
  });

  it("under a loader, knows its own script as the client the loader ran, not the loader's (the owner, 2026-10-18)", () => {
    document.head.innerHTML =
      '<script type="module" crossorigin src="/assets/index-Dg03Qf6_.js"></script>' +
      '<script type="module" crossorigin src="/assets/index-C5034sOT.js?client"></script>';
    expect(builtScriptOf(document)).toBe("index-C5034sOT.js");
  });

  it("is never out of date at a discovery's page, whose client the core's answers do not name", () => {
    document.head.innerHTML =
      '<meta name="orpheum-discovery-client-api" content="https://api.example/client/v1">' +
      '<script type="module" crossorigin src="/assets/index-DCLi77_b.js"></script>';
    expect(ownScriptOf(document)).toBeUndefined();
  });
});

describe("a page that reloaded for a client", () => {
  it("is not out of date for that client again, so a reload that cannot bring it is not repeated", () => {
    const kept = new Map<string, string>();
    const storage = () => ({
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => {
        kept.set(key, value);
      },
      removeItem: (key: string) => {
        kept.delete(key);
      },
    });
    const before = createUpdateWatch(storage);
    before.noteServed("index-connect.js", "index-core.js");
    expect(before.isOutdated()).toBe(true);
    before.beforeReload();
    // Told by the page that loads next, as a screen's code reloading is (reload-note.ts).
    expect(takeReloadNote(storage())).toBe(
      "the page reloaded, once: the core serves a newer client, index-core.js, than the page's own, index-connect.js",
    );
    const after = createUpdateWatch(storage);
    after.noteServed("index-connect.js", "index-core.js");
    expect(after.isOutdated()).toBe(false);
    after.noteServed("index-connect.js", "index-core-newer.js");
    expect(after.isOutdated()).toBe(true);
  });

  it("is never out of date where the tab keeps nothing, which would find no mark and reload for ever (D675 §9)", () => {
    const keepsNothing = () => ({
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    });
    const watch = createUpdateWatch(keepsNothing);
    watch.noteServed("index-old.js", "index-new.js");
    expect(watch.noteHelloRefused("index-old.js", "refused")).toBe(false);
    expect(watch.isOutdated()).toBe(false);
  });
});
