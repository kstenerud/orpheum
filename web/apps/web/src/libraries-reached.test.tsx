// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { act, type JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { useLibrariesRead } from "./libraries-reached.ts";
import { BackgroundChangesContext, type Ask, type Poller } from "./polling.ts";
import { mount, settleAnswers, settleUntil, type Mounted } from "./test-dom.tsx";
import { testServices, withServices } from "./test-services.tsx";

/** The shared reading of the libraries, as the navigation lists it: their names, or how it stands. */
function Listed(): JSX.Element {
  const { libraries } = useLibrariesRead();
  return (
    <p>
      {libraries.state === "loaded"
        ? libraries.value.map((library) => library.name).join(", ")
        : libraries.state}
    </p>
  );
}

describe("the libraries the navigation lists (the plan's 'a failed read of the libraries empties the rail')", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("keeps the libraries it last read while a later poll of them fails", async () => {
    let isFailing = false;
    const server = testServices(undefined, "/", async () => {
      await Promise.resolve();
      if (isFailing) {
        const body = { error: { code: "unavailable", message: "a note for developers" } };
        return Response.json(body, { status: 503 });
      }
      return Response.json({ libraries: [{ id: 1, name: "Films", kind: "film" }] });
    });
    // A poller asking only when the test says.
    let asks: Ask[] = [];
    const byHand: Poller = {
      start: (ask) => {
        asks.push(ask);
        return () => {
          asks = asks.filter((each) => each !== ask);
        };
      },
    };
    mounted = await mount(
      <BackgroundChangesContext value={byHand}>
        {withServices(<Listed />, server)}
      </BackgroundChangesContext>,
    );
    const shown = (): string | null | undefined =>
      mounted?.container.querySelector("p")?.textContent;
    await settleUntil(() => shown() === "Films");
    isFailing = true;
    let outcome: string | undefined;
    await act(async () => {
      for (const ask of asks) {
        ask((said) => {
          outcome = said;
        });
      }
      await settleAnswers();
    });
    await settleUntil(() => outcome !== undefined);
    expect(outcome).toBe("failed");
    expect(shown()).toBe("Films");
  });

  it("reads no library, not a failure, where the core refuses a device that may not browse", async () => {
    const server = testServices(undefined, "/", async () => {
      await Promise.resolve();
      const body = { error: { code: "forbidden", message: "a note for developers" } };
      return Response.json(body, { status: 403 });
    });
    mounted = await mount(withServices(<Listed />, server));
    const shown = (): string | null | undefined =>
      mounted?.container.querySelector("p")?.textContent;
    await settleUntil(() => shown() !== "loading");
    expect(shown()).toBe("");
  });
});
