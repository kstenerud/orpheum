// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it } from "vitest";

import { trustedScriptAddress } from "./trusted-script-address.ts";

interface Rules {
  readonly createScriptURL: (address: string) => string;
}

/** Puts a Trusted Types on the page's globals that keeps each policy made, as Chromium has. */
function givenTrustedTypes(): { name: string; rules: Rules }[] {
  const policies: { name: string; rules: Rules }[] = [];
  Reflect.set(globalThis, "trustedTypes", {
    createPolicy: (name: string, rules: Rules) => {
      policies.push({ name, rules });
      return {
        createScriptURL: (address: string) => ({ trusted: rules.createScriptURL(address) }),
      };
    },
  });
  return policies;
}

afterEach(() => {
  Reflect.deleteProperty(globalThis, "trustedTypes");
});

describe("a script's address through a Trusted Types policy", () => {
  it("is given through the named policy, which gives its address alone and refuses any other", () => {
    const policies = givenTrustedTypes();

    expect(trustedScriptAddress("given", "/assets/worker.js")).toEqual({
      trusted: "/assets/worker.js",
    });
    expect(policies.map((policy) => policy.name)).toEqual(["given"]);
    expect(() => policies[0]?.rules.createScriptURL("https://elsewhere.example/worker.js")).toThrow(
      TypeError,
    );
  });

  it("makes its policy once, and refuses a second address asked under the same name", () => {
    const policies = givenTrustedTypes();

    trustedScriptAddress("once", "/assets/worker.js");
    trustedScriptAddress("once", "/assets/worker.js");

    expect(policies.map((policy) => policy.name)).toEqual(["once"]);
    expect(() => trustedScriptAddress("once", "/assets/other.js")).toThrow(TypeError);
  });

  it("is the address itself where the browser has no Trusted Types", () => {
    expect(trustedScriptAddress("absent", "/assets/worker.js")).toBe("/assets/worker.js");
  });
});
