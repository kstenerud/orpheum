// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

/**
 * Orpheum's wordmark is given its size before its file arrives (logo.ts): its
 * file's viewBox, so its box is drawn its shape from the first frame.
 */

import "./i18n.ts";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import wordmarkFile from "./assets/orpheum-logo.svg?raw";
import { AppShell } from "./app-shell.tsx";
import { CredentialsForm } from "./credentials-form.tsx";
import { mount } from "./test-dom.tsx";
import { atPhoneWidth } from "./test-phone-width.ts";
import { withServices } from "./test-services.tsx";

/** The width and height an SVG file's viewBox gives it. */
function viewBoxSize(file: string): readonly [number, number] {
  const box = /viewBox="([^"]+)"/u.exec(file)?.[1]?.split(" ").map(Number) ?? [];
  return [box[2] ?? Number.NaN, box[3] ?? Number.NaN];
}

/** The width and height an image is given, as numbers. */
function sizeOf(image: HTMLImageElement | null): readonly [number, number] {
  return [Number(image?.getAttribute("width")), Number(image?.getAttribute("height"))];
}

// The late-redraws audit, 2026-11-28: the wordmark, fetched apart, was 0 pixels until it came, and
// the sign-in form dropped by its height, the banner's places moved by its width.
describe("the logo's images, sized before they load", () => {
  it("gives the sign-in page's wordmark its viewBox's size", async () => {
    const mounted = await mount(
      <CredentialsForm heading="Sign in" onSubmit={() => undefined}>
        <p>fields</p>
      </CredentialsForm>,
    );
    try {
      const image = mounted.container.querySelector<HTMLImageElement>("img.credentials-form__logo");
      expect(sizeOf(image)).toEqual(viewBoxSize(wordmarkFile));
    } finally {
      mounted.unmount();
    }
  });
});

/** A shell signed in, drawn in the window the test runs in. */
const shell = withServices(
  <AppShell
    isAdmin={false}
    canHostWatchTogether={true}
    currentScreen="browse"
    onSignOut={() => undefined}
    signedInAs={{ name: "owner", deviceName: undefined }}
  >
    <p>screen</p>
  </AppShell>,
);

describe("the shell's wordmark, drawn its shape before its file arrives", () => {
  it("gives the wordmark at the head of the navigation's panel its viewBox's size", async () => {
    const mounted = await mount(shell);
    try {
      const image = mounted.container.querySelector<HTMLImageElement>("img.navigation__wordmark");
      expect(sizeOf(image)).toEqual(viewBoxSize(wordmarkFile));
    } finally {
      mounted.unmount();
    }
  });

  describe("in a phone's window, which keeps the banner (D722 §1)", () => {
    atPhoneWidth({ vi, beforeEach, afterEach });

    it("gives the banner's wordmark its viewBox's size", async () => {
      const mounted = await mount(shell);
      try {
        const image = mounted.container.querySelector<HTMLImageElement>(
          "img.app-shell__logo--wordmark",
        );
        expect(sizeOf(image)).toEqual(viewBoxSize(wordmarkFile));
      } finally {
        mounted.unmount();
      }
    });
  });
});
