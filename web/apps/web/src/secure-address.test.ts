// SPDX-License-Identifier: MPL-2.0

import { expect, it } from "vitest";

import { secureAddressOf } from "./secure-address.ts";

const servedAt = ["https://loader.example", "https://{core}.client.example"];

it("moves a loader's page opened over plain http to the same address over https", () => {
  expect(
    secureAddressOf({ href: "http://loader.example/join?a=1#k=2", isSecure: false }, servedAt),
  ).toBe("https://loader.example/join?a=1#k=2");
});

it("moves a client's page opened over plain http too", () => {
  expect(secureAddressOf({ href: "http://abc.client.example/", isSecure: false }, servedAt)).toBe(
    "https://abc.client.example/",
  );
});

it("leaves a page the browser counts as secure where it is", () => {
  expect(secureAddressOf({ href: "https://loader.example/", isSecure: true }, servedAt)).toBe(
    undefined,
  );
});

it("leaves a page at an address the loader is not served at over https", () => {
  for (const href of [
    "http://localhost:3000/",
    "http://192.0.2.7:8441/",
    "http://a.b.client.example/",
    "http://client.example/",
    "http://loader.example.evil.example/",
  ]) {
    expect(secureAddressOf({ href, isSecure: false }, servedAt)).toBe(undefined);
  }
  expect(
    secureAddressOf({ href: "http://192.0.2.7:8441/", isSecure: false }, ["http://192.0.2.7:8441"]),
  ).toBe(undefined);
});
