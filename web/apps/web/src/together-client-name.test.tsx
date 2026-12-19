// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { deviceFrom } from "./device.ts";
import { LiveProvider } from "./live.tsx";
import { mount, servedBy } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { fakeTogetherServer } from "./test-together.ts";
import { useVoice } from "./use-voice.ts";
import { useTogether } from "./use-together.ts";

/**
 * A page a discovery's loader runs the core's client on (D308): the discovery's meta, the loader's
 * own script, and the core's client the loader added by its "?client" address.
 */
function pageUnderALoader(): void {
  document.head.innerHTML =
    '<meta name="orpheum-discovery-client-api" content="https://api.example/client/v1">' +
    '<script type="module" crossorigin src="/assets/index-L0ader1.js"></script>' +
    '<script type="module" crossorigin src="/assets/index-C0re22.js?client"></script>';
}

/** A device's connection to its session, as a guest's page has it. */
function Device(): JSX.Element {
  useTogether({ credential: "viewer-credential", role: "video" });
  return <p>device</p>;
}

/** A person's voice, as a page has it. */
function Voice(): JSX.Element {
  useVoice({ sessionId: 1, credential: "viewer-credential" }, undefined);
  return <p>voice</p>;
}

afterEach(() => {
  document.head.innerHTML = "";
});

describe("the client a Watch Together device names in its hello, for the core's log (agent-failures A28)", () => {
  it("is the core's client the loader runs, on a discovery's page: a guest's AirPlay grant (VQ364) was tied to no build, the log saying client=\"\"", async () => {
    pageUnderALoader();
    const server = fakeTogetherServer();
    const mounted = await mount(
      withServices(<Device />, { ...servedBy({}), openTogetherSocket: server.openSocket }),
    );
    await server.accept();
    expect(server.heard[0]).toMatchObject({ type: "hello", clientScript: "index-C0re22.js" });
    mounted.unmount();
  });

  it("is the core's client the loader runs for the voice's connection too", async () => {
    pageUnderALoader();
    const server = fakeTogetherServer();
    const mounted = await mount(
      withServices(<Voice />, { ...servedBy({}), openTogetherSocket: server.openSocket }),
    );
    await server.accept();
    expect(server.heard[0]).toMatchObject({ type: "hello", clientScript: "index-C0re22.js" });
    mounted.unmount();
  });
});

describe("the device a Watch Together connection names in its hello, by which two people of one name are told apart (D742 §3)", () => {
  it("is this browser's name, as it signs in by, on the page's connection and the voice's alike", async () => {
    for (const Connection of [Device, Voice]) {
      const server = fakeTogetherServer();
      const mounted = await mount(
        withServices(<Connection />, { ...servedBy({}), openTogetherSocket: server.openSocket }),
      );
      await server.accept();
      expect(server.heard[0]).toMatchObject({
        type: "hello",
        deviceName: deviceFrom(navigator.userAgent).name,
      });
      mounted.unmount();
    }
  });
});

describe("the client the page's live connection names in its hello, for the core's log", () => {
  it("is the core's client the loader runs, on a discovery's page, as the Watch Together hellos are", async () => {
    pageUnderALoader();
    const server = fakeTogetherServer();
    const mounted = await mount(
      withServices(
        <LiveProvider>
          <p>page</p>
        </LiveProvider>,
        { ...servedBy({}, [], "token"), openTogetherSocket: server.openSocket },
      ),
    );
    await server.accept();
    expect(server.heard[0]).toMatchObject({ type: "hello", clientScript: "index-C0re22.js" });
    mounted.unmount();
  });
});
