// SPDX-License-Identifier: MPL-2.0

/**
 * The session's panel as a real browser lays it out (session-panel.css): a guest's row on the host's
 * panel holds the name, the voice's slider, the Can control switch and ⋮, and the switch and ⋮ stay on
 * the name's line, on a wide panel and on a narrow one where the slider takes the line under it (R24,
 * D752 §7).
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import { type PanelPerson, SessionPanel } from "./session-panel.tsx";
import { mount, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import type { VoiceInUse } from "./use-voice.ts";

const voice = {
  credential: "host-credential",
  voice: { setPartnerGain: () => undefined },
  snapshot: { partnerGains: {} },
  tap: { isWaiting: false, play: () => undefined },
} as unknown as VoiceInUse;

const guest: PanelPerson = {
  key: "member-2",
  name: "Anna",
  detail: "Here",
  letters: "A",
  joinOrder: 1,
  voiceOf: { memberId: 2, label: "Anna's voice" },
  control: { label: "Can control", isOn: false, onSwitch: () => undefined },
  options: { label: "Options for Anna", onOpen: () => undefined },
};

/** Where element is drawn; it fails the test when there is none. */
function boxOf(element: Element | null | undefined): DOMRect {
  if (element === null || element === undefined) {
    throw new Error("an element the test measures is not drawn");
  }
  return element.getBoundingClientRect();
}

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

async function mountPanelOfWidth(width: string): Promise<HTMLElement> {
  mounted = await mount(
    withServices(
      <div style={{ width }}>
        <SessionPanel
          layout="page"
          lead={null}
          people={[guest]}
          voice={voice}
          sound={null}
          end={null}
        />
      </div>,
    ),
  );
  const row = mounted.container.querySelector<HTMLElement>(".session-panel__person");
  if (row === null) {
    throw new Error("the guest's row is not drawn");
  }
  return row;
}

/** Whether a and b share a line: each one's middle lies within the other's height. */
function isOnOneLine(a: DOMRect, b: DOMRect): boolean {
  const middleOfA = a.top + a.height / 2;
  const middleOfB = b.top + b.height / 2;
  return middleOfA >= b.top && middleOfA <= b.bottom && middleOfB >= a.top && middleOfB <= a.bottom;
}

describe("a guest's row on the host's panel (R24, D752 §7)", () => {
  for (const [panel, width] of [
    ["a wide panel", "40rem"],
    ["a narrow one", "20rem"],
  ] as const) {
    it(`keeps Can control and ⋮ on the name's line on ${panel}`, async () => {
      const row = await mountPanelOfWidth(width);
      const name = boxOf(row.querySelector(".person-row, .person-chip") ?? row.firstElementChild);
      const control = boxOf(row.querySelector(".session-panel__control"));
      const more = boxOf(row.querySelector(`[aria-label="Options for Anna"]`));
      expect(isOnOneLine(name, control), "the switch shares the name's line").toBe(true);
      expect(isOnOneLine(name, more), "⋮ shares the name's line").toBe(true);
      expect(more.left, "⋮ comes after the switch").toBeGreaterThanOrEqual(control.right);
    });
  }
});
