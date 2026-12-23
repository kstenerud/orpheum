// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act } from "react";
import { afterEach, beforeEach, describe, it, vi } from "vitest";

import { App } from "./app.tsx";
import { closeSessionPanel, openSessionSheet } from "./session-panel-open.ts";
import { mount, settleUntil } from "./test-dom.tsx";
import { linkGuest, welcome } from "./test-group-guest.tsx";
import { withServices } from "./test-services.tsx";
import { onTelevision } from "./test-television.ts";

onTelevision({ vi, beforeEach, afterEach });

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
});

describe("a guest by link alone on a television", () => {
  // The owner, 2026-12-23: on the television, the player's pill did nothing, no sheet being drawn
  // where the page has no bar; a guest by link's page left the place out too.
  it("has, on their page, the session sheet the player's pill opens drawn", async () => {
    const { services, server } = linkGuest("/together");
    const mounted = await mount(withServices(<App />, services));
    await settleUntil(() => server.openedCount() > 0);
    await server.acceptEach();
    await server.say(welcome);
    act(() => {
      openSessionSheet("playingOn");
    });
    await settleUntil(
      () => document.querySelector('dialog[aria-label="Playing on and watching with"]') !== null,
    );
    act(() => {
      closeSessionPanel();
    });
    mounted.unmount();
  });
});
