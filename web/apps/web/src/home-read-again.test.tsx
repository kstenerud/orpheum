// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { act, useEffect, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { useReadsHomeAgainAsLastPlayedChanges } from "./home-read.ts";
import { mount, servedBy, settleAnswers, type Heard } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { forgetEveryAnswer, handAnswer } from "./use-resource.ts";

const home = { continueWatching: [], nextUp: [], newestFilms: [], newestSeries: [] };

afterEach(forgetEveryAnswer);

interface Told {
  readonly hides: number;
  readonly isConnected: boolean;
}

/** Sets what the page's live connection tells, as it changes. */
let tell: (told: Told) => void = () => undefined;

function ReadsAgain(): null {
  const [told, setTold] = useState<Told>({ hides: 0, isConnected: false });
  useEffect(() => {
    tell = setTold;
  }, []);
  useReadsHomeAgainAsLastPlayedChanges(told.hides, told.isConnected);
  return null;
}

describe("reading Home again for the bar's last thing played (D766 §B13)", () => {
  it("reads Home again as the live connection is back and as a hide is told, never as the page first connects", async () => {
    const heard: Heard[] = [];
    const mounted = await mount(
      withServices(<ReadsAgain />, servedBy({ "GET /home": [200, home] }, heard)),
    );
    act(() => {
      handAnswer("home", home); // as Home's page read it
    });
    const reads = (): number =>
      heard.filter((request) => request.methodAndPath === "GET /home").length;
    const told = async (now: Told): Promise<void> => {
      await act(async () => {
        tell(now);
        await settleAnswers();
      });
    };
    await told({ hides: 0, isConnected: true });
    expect(reads()).toBe(0); // the first connection: the page reads Home itself
    await told({ hides: 0, isConnected: false });
    await told({ hides: 0, isConnected: true });
    expect(reads()).toBe(1); // back: a hide may have gone unheard
    await told({ hides: 1, isConnected: true });
    expect(reads()).toBe(2);
    mounted.unmount();
  });
});
