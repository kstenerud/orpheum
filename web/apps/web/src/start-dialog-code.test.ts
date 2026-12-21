// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { createElement } from "react";
import { describe, expect, it } from "vitest";

import { mount } from "./test-dom.tsx";
import * as togetherDialog from "./together-dialog-code.tsx";
import * as startDialogs from "./start-dialog-code.tsx";
import { closeSessionPanel, openSessionPanel, isSessionPanelOpen } from "./session-panel-open.ts";

describe("the starts' dialogs in a test (the shared module state note, test-architecture-2026-10-26.md)", () => {
  it("meet each mount cold and closed, never as an earlier test left them", async () => {
    const before = [startDialogs.SessionSheet, togetherDialog.TogetherDialog];
    openSessionPanel();
    const mounted = await mount(createElement("div"));
    expect([startDialogs.SessionSheet, togetherDialog.TogetherDialog]).not.toContain(before[0]);
    expect(togetherDialog.TogetherDialog).not.toBe(before[1]);
    expect(isSessionPanelOpen()).toBe(false);
    mounted.unmount();
    closeSessionPanel();
  });
});
