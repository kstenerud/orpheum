// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import {
  loaderFoundOn,
  loaderMajor,
  loaderMajorMetaName,
  loaderProperty,
  sessionUnderLoader,
  type LoaderSession,
} from "./loader-interface.ts";
import { createSession } from "./session.ts";
import { loaderStartRefusal } from "./client-not-started.ts";

describe("sessionUnderLoader", () => {
  it("answers what a loader older than minor 8 lacks: no admin known, and nothing thrown", () => {
    // v0.8.17's loader under v0.8.18's client: a black page (the owner's production, 2026-11-29).
    const older: LoaderSession = { ...createSession(undefined) };
    Reflect.deleteProperty(older, "isKnownAdmin");
    const session = sessionUnderLoader({ session: older });
    expect(session.isKnownAdmin()).toBe(false);
    expect(session.token()).toBeUndefined();
  });

  it("keeps what a loader of minor 8 knows", () => {
    const kept = createSession(undefined);
    kept.noteKnownAs("person", true);
    expect(sessionUnderLoader({ session: kept }).isKnownAdmin()).toBe(true);
  });
});

describe("the loader interface the client's build names (D586 §9)", () => {
  it("is written into the built page's head, for the core to state when it answers", async () => {
    const { default: config } = await import("../vite.config.ts");
    const resolved = await Promise.resolve(
      config({ command: "build", mode: "production", isSsrBuild: false, isPreview: false }),
    );
    const plugin = (resolved.plugins ?? [])
      .flat()
      .find(
        (each) =>
          typeof each === "object" &&
          each !== null &&
          "name" in each &&
          each.name === "orpheum-loader-interface",
      );
    expect(plugin).toBeDefined();
    const transform = Reflect.get(plugin ?? {}, "transformIndexHtml") as () => unknown;
    expect(transform()).toEqual([
      {
        tag: "meta",
        attrs: { name: loaderMajorMetaName, content: String(loaderMajor) },
        injectTo: "head",
      },
    ]);
    // Go's webclient.LoaderMajor reads it by this name.
    expect(loaderMajorMetaName).toBe("orpheum-loader-major");
  });
});

describe("what runs the page, as the client finds it (D586 §9)", () => {
  it("tells no loader from one it does not recognise, which it refuses in words", () => {
    expect(loaderFoundOn({})).toEqual({ kind: "none" });
    expect(loaderFoundOn({ [loaderProperty]: null })).toEqual({ kind: "none" });
    expect(loaderStartRefusal(loaderFoundOn({}))).toBeUndefined();
    // A loader of a release whose shape this client does not know: once taken for none, and the
    // client started as on the core's own origin, where none of its requests reach the core.
    const unrecognised = loaderFoundOn({ [loaderProperty]: { major: 1 } });
    expect(unrecognised).toEqual({ kind: "unrecognised" });
    expect(loaderStartRefusal(unrecognised)?.refusal).toEqual({
      words:
        "The site that opened this page is of a release this server's page does not recognise. Ask the person who runs your server to update them both.",
      recover: "",
    });
  });

  it("refuses a loader of another major on the could-not-start page, and runs under its own", () => {
    const shaped = {
      minor: 0,
      core: {},
      session: {},
      fetch: () => undefined,
      openTogetherSocket: () => undefined,
      onPathMove: () => undefined,
      setMediaCredentials: () => undefined,
      switchHousehold: () => undefined,
    };
    const own = loaderFoundOn({ [loaderProperty]: { ...shaped, major: loaderMajor } });
    expect(own.kind).toBe("loader");
    expect(loaderStartRefusal(own)).toBeUndefined();
    const other = loaderFoundOn({ [loaderProperty]: { ...shaped, major: loaderMajor + 1 } });
    expect(loaderStartRefusal(other)?.refusal.words).toBe(
      `This server's client needs version ${String(loaderMajor)} of the page that reaches it, which serves version ${String(loaderMajor + 1)}. Ask the person who runs your server to update it.`,
    );
  });
});
