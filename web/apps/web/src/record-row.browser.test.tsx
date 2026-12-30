// SPDX-License-Identifier: MPL-2.0

/**
 * A record's row as a real browser draws it (record-row.tsx, record-row.css): its title, details and
 * actions in that order, a row that wraps, on the surface or on the page, lined up by their text or
 * by their middles.
 */

import "./tokens.css";
import "./base.css";

import { afterEach, describe, expect, it } from "vitest";

import { RecordRow } from "./record-row.tsx";
import { mount, type Mounted } from "./test-dom.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** The one row drawn. */
function row(): HTMLElement {
  const drawn = document.querySelector<HTMLElement>(".record-row");
  if (drawn === null) {
    throw new Error("no row is drawn");
  }
  return drawn;
}

/** Where a part marked `data-part` is drawn. */
function part(name: string): DOMRect {
  const drawn = document.querySelector(`[data-part="${name}"]`);
  if (drawn === null) {
    throw new Error(`no ${name} is drawn`);
  }
  return drawn.getBoundingClientRect();
}

/** The surface's colour, as the browser computes it from tokens.css. */
function surfaceColour(): string {
  const probe = document.createElement("div");
  probe.style.background = "var(--color-surface)";
  document.body.append(probe);
  const colour = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return colour;
}

describe("a record's row (the client audit's §4.2, D895)", () => {
  it("is a list's item holding its title, its details and its actions, in that order, with nothing between", async () => {
    mounted = await mount(
      <ul>
        <RecordRow
          look="plain"
          align="center"
          title={<span data-part="title">Kitchen</span>}
          actions={<button type="button">More</button>}
        >
          <span data-part="detail">Online</span>
        </RecordRow>
      </ul>,
    );
    expect(row().tagName).toBe("LI");
    expect([...row().children].map((child) => child.textContent)).toEqual([
      "Kitchen",
      "Online",
      "More",
    ]);
  });

  it("sets its parts four steps apart along, and a step apart down when it wraps", async () => {
    mounted = await mount(
      <ul style={{ width: 160, padding: 0 }}>
        <RecordRow look="plain" align="baseline" title={<span data-part="title">Kitchen</span>}>
          <span data-part="detail">Seen</span>
          <span data-part="last" style={{ display: "inline-block", width: 150 }}>
            Long
          </span>
        </RecordRow>
      </ul>,
    );
    expect(part("detail").left - part("title").right).toBeCloseTo(16, 0);
    expect(part("last").top - part("title").bottom).toBeCloseTo(4, 0);
  });

  it("is drawn on the surface with the card's corners and padding two steps down and four along", async () => {
    mounted = await mount(
      <ul>
        <RecordRow look="card" align="baseline" title={<span>Films</span>} />
      </ul>,
    );
    const style = getComputedStyle(row());
    expect(style.backgroundColor).toBe(surfaceColour());
    expect(style.borderTopLeftRadius).toBe("6px");
    expect(style.paddingTop).toBe("8px");
    expect(style.paddingLeft).toBe("16px");
    expect(style.overflowWrap).toBe("anywhere");
  });

  it("is drawn on the page itself where plain, with no padding of its own", async () => {
    mounted = await mount(
      <ul>
        <RecordRow look="plain" align="center" title={<span>Kitchen</span>} />
      </ul>,
    );
    const style = getComputedStyle(row());
    expect(style.backgroundColor).toBe("rgba(0, 0, 0, 0)");
    expect(style.paddingTop).toBe("0px");
  });

  it("lines its parts up by their middles or by their text, as asked", async () => {
    mounted = await mount(
      <ul>
        <RecordRow look="plain" align="center" title={<span>Kitchen</span>} />
      </ul>,
    );
    expect(getComputedStyle(row()).alignItems).toBe("center");
    mounted.unmount();
    mounted = undefined;
    mounted = await mount(
      <ul>
        <RecordRow look="card" align="baseline" title={<span>Films</span>} />
      </ul>,
    );
    expect(getComputedStyle(row()).alignItems).toBe("baseline");
  });
});
