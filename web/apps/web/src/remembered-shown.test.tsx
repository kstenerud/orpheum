// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { Remembered, useRemembered } from "./remembered.ts";
import type { Resource } from "./resource.ts";
import { click, mount, type Mounted } from "./test-dom.tsx";

const loading: Resource<string> = { state: "loading" };

/**
 * A page at one key whose resource loads at its first press and loads again at its second, as a
 * series's does when its season changes: what the page shows of it.
 */
function Page(props: { readonly remembered: Remembered<string> }): React.JSX.Element {
  const [resource, setResource] = useState(loading);
  const shown = useRemembered("series-1", resource, props.remembered);
  return (
    <button
      type="button"
      onClick={() => {
        setResource(
          resource.state === "loading" ? { state: "loaded", value: "the series" } : loading,
        );
      }}
    >
      {shown.state === "loaded" ? shown.value : shown.state}
    </button>
  );
}

describe("a page's resource shown as its last value while it loads again", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("shows what the page itself loaded, which the tab had not when it opened", async () => {
    mounted = await mount(<Page remembered={new Remembered<string>()} />);
    const button = mounted.container.querySelector("button");
    expect(button?.textContent).toBe("loading");
    await click(button);
    expect(button?.textContent).toBe("the series");
    await click(button);
    expect(button?.textContent).toBe("the series");
  });

  it("shows what the tab remembered as the page opens", async () => {
    const remembered = new Remembered<string>();
    remembered.set("series-1", "from before");
    mounted = await mount(<Page remembered={remembered} />);
    expect(mounted.container.querySelector("button")?.textContent).toBe("from before");
  });
});
