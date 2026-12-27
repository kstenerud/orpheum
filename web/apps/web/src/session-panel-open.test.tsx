// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { act, useState, type JSX } from "react";
import { describe, expect, it } from "vitest";

import {
  isSessionPanelOpen,
  openTakenOver,
  useClosesThePanelOnceNothingIsOn,
} from "./session-panel-open.ts";
import { mount, mountToRevisit } from "./test-dom.tsx";

describe("the session sheet closing once nothing is on", () => {
  let turn: (isOn: boolean) => void = () => undefined;
  function Bar(props: { readonly isOn: boolean }): JSX.Element {
    const [isOn, setIsOn] = useState(props.isOn);
    turn = setIsOn;
    useClosesThePanelOnceNothingIsOn(isOn);
    return <span />;
  }

  it("stays open as the bar is drawn with nothing on, as a take over's dialog on the way home (D872 §5)", async () => {
    const bar = await mountToRevisit(<Bar isOn={false} />);
    await bar.leave(); // the Play page, which draws no bar
    openTakenOver(4, "Chrome on Mac");
    await bar.comeBack(); // the home page, its bar drawn afresh
    expect(isSessionPanelOpen()).toBe(true);
    bar.unmount();
  });

  it("closes once the session on is left or ended", async () => {
    const bar = await mount(<Bar isOn />);
    openTakenOver(4, "Chrome on Mac");
    await act(async () => {
      turn(false);
      await Promise.resolve();
    });
    expect(isSessionPanelOpen()).toBe(false);
    bar.unmount();
  });
});
