// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it } from "vitest";

import { jassubTimeOffset, jassubWorkerAddress } from "./subtitles.ts";

describe("the subtitle offset", () => {
  it("draws earlier cues to show subtitles later, and later cues to show them earlier", () => {
    expect(jassubTimeOffset(1500)).toBe(-1.5);
    expect(jassubTimeOffset(-250)).toBe(0.25);
  });
});

describe("JASSUB's worker", () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, "trustedTypes");
  });

  it("is started from the bundled worker's address through a Trusted Types policy that refuses any other", () => {
    // Staging, 2026-12-12 to 12-18: each styled subtitle noted "the policy would refuse
    // (require-trusted-types-for): Worker constructor", JASSUB starting its worker from a plain URL.
    const policies: { name: string; rules: { createScriptURL: (address: string) => string } }[] =
      [];
    Reflect.set(globalThis, "trustedTypes", {
      createPolicy: (name: string, rules: { createScriptURL: (address: string) => string }) => {
        policies.push({ name, rules });
        return {
          createScriptURL: (address: string) => ({ trusted: rules.createScriptURL(address) }),
        };
      },
    });

    const address: unknown = jassubWorkerAddress();

    expect(policies.map((policy) => policy.name)).toEqual(["jassubWorker"]);
    const trusted: unknown =
      typeof address === "object" && address !== null ? Reflect.get(address, "trusted") : undefined;
    expect(trusted).toMatch(/worker\.js/);
    expect(() => policies[0]?.rules.createScriptURL("https://elsewhere.example/worker.js")).toThrow(
      TypeError,
    );
  });
});
