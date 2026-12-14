// SPDX-License-Identifier: MPL-2.0

/**
 * Each row of buttons that stood 8 px apart, as a real browser lays it out with its stylesheets:
 * 12 px apart, the space scale's step 3, the gap the owner found a device activation's buttons
 * needed (D716 §3). A guest by link's top bar's Cast and Leave are measured with the bar
 * (together-viewer-bar.browser.test.tsx), a device activation's answers in
 * device-activation.browser.test.tsx. The remote pad's menus stay 8 px apart: at 12 a Watch
 * Together session's six no longer fit one line on a phone held upright (play-layout.browser.test.tsx).
 */

import "./tokens.css";
import "./base.css";
import "./cast.css";
import "./together-on-the-remote.css";
import "./i18n.ts";

import type { JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { Banner } from "./banner.tsx";
import { RemoteButtons } from "./castee-session.tsx";
import { RescanEverything } from "./libraries.tsx";
import { OfferCard } from "./offer-card.tsx";
import { mount, servedBy, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

/** The space scale's step 3 in pixels, at the browser's 16px rem (tokens.css). */
const step3Px = 12;

/** Two buttons, One then Two, for a row to lay out. */
function TwoButtons(): JSX.Element {
  return (
    <>
      <button type="button">One</button>
      <button type="button">Two</button>
    </>
  );
}

/** A row: its name, how its own part draws it holding One, and the name of the button after One. */
interface Row {
  readonly name: string;
  readonly draw: () => JSX.Element;
  readonly second: string;
}

const rows: readonly Row[] = [
  {
    name: "a banner's actions",
    second: "Two",
    draw: () => (
      <Banner
        notice={{
          key: "rows",
          tone: "information",
          text: "Words",
          actions: <TwoButtons />,
          putAway: { kind: "none" },
        }}
      />
    ),
  },
  {
    name: "the cast remote's buttons",
    second: "Two",
    draw: () => (
      <RemoteButtons isDisabled={false}>
        <TwoButtons />
      </RemoteButtons>
    ),
  },
  {
    name: "an offer card's buttons",
    second: "Two",
    draw: () => <OfferCard words="Words" buttons={<TwoButtons />} />,
  },
  {
    name: "Libraries' actions",
    second: "Rescan everything",
    draw: () =>
      withServices(
        <RescanEverything onStarted={() => undefined}>
          <button type="button">One</button>
        </RescanEverything>,
        servedBy({}),
      ),
  },
  // As TogetherOnTheRemote draws Talk and Watch Together's button.
  {
    name: "Watch Together's buttons on the remote",
    second: "Two",
    draw: () => (
      <div className="together-on-the-remote__buttons">
        <TwoButtons />
      </div>
    ),
  },
];

/** The drawn button whose text is text. */
function buttonBox(container: HTMLElement, text: string): DOMRect {
  const found = [...container.querySelectorAll("button")].find((each) => each.textContent === text);
  if (found === undefined) {
    throw new Error(`no ${text} drawn`);
  }
  return found.getBoundingClientRect();
}

describe("a row of buttons, laid out by a real browser (D716 §3)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  for (const row of rows) {
    it(`stands ${row.name} ${String(step3Px)} px apart`, async () => {
      mounted = await mount(<div style={{ width: "900px" }}>{row.draw()}</div>);
      const [first, second] = [
        buttonBox(mounted.container, "One"),
        buttonBox(mounted.container, row.second),
      ];
      expect(second.top).toBeCloseTo(first.top, 0);
      expect(second.left - first.right).toBeCloseTo(step3Px, 0);
    });
  }
});
