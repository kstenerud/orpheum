// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { useState, type JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { OpenedAsContext, useTitleOpenedFrom } from "./around-file.ts";
import { titleKey } from "./item-detail.ts";
import { buttonWithText, click, mount, type Mounted } from "./test-dom.tsx";
import { rememberAnswer } from "./use-resource.ts";

/** A film as the title's page reads it. */
function film(id: number, name: string): Record<string, unknown> {
  return { id, kind: "film", name, versions: [] };
}

/** The title a Play page names as it opens. */
function Named(): JSX.Element {
  return <p>{useTitleOpenedFrom()?.name ?? "none"}</p>;
}

/** A Play page opened as the title a button names, drawn again by another, as the test presses. */
function PlayPage(): JSX.Element {
  const [openedAs, setOpenedAs] = useState<number | undefined>(undefined);
  const [drawn, setDrawn] = useState(0);
  return (
    <OpenedAsContext value={openedAs}>
      {[7, 8, 9].map((itemId) => (
        <button
          key={itemId}
          type="button"
          onClick={() => {
            setOpenedAs(itemId);
          }}
        >
          {`open ${String(itemId)}`}
        </button>
      ))}
      <button
        type="button"
        onClick={() => {
          setDrawn(drawn + 1);
        }}
      >
        draw again
      </button>
      <Named />
    </OpenedAsContext>
  );
}

/** Presses the button with text in the page. */
async function press(page: Mounted, text: string): Promise<void> {
  await click(buttonWithText(page.container, text));
}

describe("the title a Play page was opened from (useTitleOpenedFrom)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("is the tab's read as the page opens at it, read once for each title", async () => {
    mounted = await mount(<PlayPage />);
    const shown = mounted.container.querySelector("p");
    expect(shown?.textContent).toBe("none");
    rememberAnswer(titleKey(7), film(7, "Metropolis"));
    await press(mounted, "open 7");
    expect(shown?.textContent).toBe("Metropolis");
    // A later read of the same title is not taken: the top is the one the page opened with.
    rememberAnswer(titleKey(7), film(7, "Picnic"));
    await press(mounted, "draw again");
    expect(shown?.textContent).toBe("Metropolis");
    rememberAnswer(titleKey(8), film(8, "Picnic"));
    await press(mounted, "open 8");
    expect(shown?.textContent).toBe("Picnic");
  });

  it("is none where the tab held no read as the page opened", async () => {
    mounted = await mount(<PlayPage />);
    await press(mounted, "open 9");
    rememberAnswer(titleKey(9), film(9, "Metropolis"));
    await press(mounted, "draw again");
    expect(mounted.container.querySelector("p")?.textContent).toBe("none");
  });
});
