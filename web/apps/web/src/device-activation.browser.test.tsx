// SPDX-License-Identifier: MPL-2.0

/**
 * A device's activation as a real browser draws it: the answers under the check code, the pair "they
 * match / they don't" and a scanned device's Claim, Cast and Cancel, stand a step of the space scale
 * apart (a Cluster's, layout.tsx), across their row and, where it is too narrow for them, down.
 */

import "./i18n.ts";
import "./tokens.css";
import "./base.css";

import { afterEach, describe, expect, it } from "vitest";

import { ActivateDevice } from "./device-activation.tsx";
import {
  buttonWithText,
  enter,
  mount,
  servedBy,
  settleUntil,
  submit,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

/** The answers' gap: the space scale's step 3 at the browser's 16px rem (tokens.css). */
const answersGapPx = 12;

/** A width wide enough for the answers on one row, and one too narrow for two of them. */
const wide = 800;
const narrow = 180;

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** The button reading text, drawn. */
function drawnButton(text: string): DOMRect {
  const button = mounted === undefined ? undefined : buttonWithText(mounted.container, text);
  if (button === undefined) {
    throw new Error(`no button reads ${text}`);
  }
  return button.getBoundingClientRect();
}

/** A scanned device's question, in a box width pixels wide. */
async function scannedAt(width: number): Promise<void> {
  mounted = await mount(
    withServices(
      <div style={{ width }}>
        <ActivateDevice
          onActivated={() => undefined}
          scanned={{ code: "abcd-efgh", keyHash: "k" }}
        />
      </div>,
      servedBy({
        "POST /pairings/code": [
          200,
          { checkCode: "", deviceName: "Tizen", platform: "Tizen", askedSecondsAgo: 5 },
        ],
      }),
    ),
  );
  await settleUntil(() => drawnOrNot("Claim this device"));
}

/** The check code's question, the code and name entered, in a box width pixels wide. */
async function checkingAt(width: number): Promise<void> {
  mounted = await mount(
    withServices(
      <div style={{ width }}>
        <ActivateDevice onActivated={() => undefined} />
      </div>,
      servedBy({
        "POST /pairings/code": [
          200,
          { checkCode: "wxyz-0123", deviceName: "TV", platform: "Tizen", askedSecondsAgo: 30 },
        ],
      }),
    ),
  );
  const inputs = mounted.container.querySelectorAll("input");
  await enter(inputs[0], "ABCD EFGH");
  await enter(inputs[1], "TV");
  await submit(mounted.container.querySelector("form"));
  await settleUntil(() => drawnOrNot("Yes, they match"));
}

/** Whether a button reading text is drawn. */
function drawnOrNot(text: string): boolean {
  return mounted !== undefined && buttonWithText(mounted.container, text) !== undefined;
}

describe("the answers to a device's activation stand a step of the space scale apart", () => {
  it("across the row, the check code's pair", async () => {
    await checkingAt(wide);
    const [yes, no] = [drawnButton("Yes, they match"), drawnButton("They don't match")];
    expect(no.top).toBeCloseTo(yes.top, 0);
    expect(no.left - yes.right).toBeCloseTo(answersGapPx, 0);
  });

  it("across the row, a scanned device's Claim, Cast and Cancel", async () => {
    await scannedAt(wide);
    const claim = drawnButton("Claim this device");
    const cast = drawnButton("Cast to this device");
    const cancel = drawnButton("Cancel");
    expect(cast.left - claim.right).toBeCloseTo(answersGapPx, 0);
    expect(cancel.left - cast.right).toBeCloseTo(answersGapPx, 0);
  });

  it("down, where the row is too narrow for the check code's pair", async () => {
    await checkingAt(narrow);
    const [yes, no] = [drawnButton("Yes, they match"), drawnButton("They don't match")];
    expect(no.top).toBeGreaterThan(yes.bottom);
    expect(no.top - yes.bottom).toBeCloseTo(answersGapPx, 0);
  });

  it("down, where the row is too narrow for a scanned device's answers", async () => {
    await scannedAt(narrow);
    const [claim, cast] = [drawnButton("Claim this device"), drawnButton("Cast to this device")];
    expect(cast.top).toBeGreaterThan(claim.bottom);
    expect(cast.top - claim.bottom).toBeCloseTo(answersGapPx, 0);
  });
});
