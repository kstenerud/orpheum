// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { components } from "@orpheum/sdk/gen/api";
import { afterEach, expect, it } from "vitest";

import { NodeCardChoice, namedCardThatFailed } from "./system-card.tsx";
import { buttonWithText, click, mount, servedBy, type Heard, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

type Hardware = components["schemas"]["HardwareBody"];

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** What a node with two cards found, and its trials on each. */
const found = {
  gpus: [
    { devicePath: "/dev/dri/card0" },
    { devicePath: "/dev/dri/renderD128" },
    { devicePath: "/dev/dri/renderD129" },
  ],
  trials: [
    { encoder: "h264_vaapi", card: "/dev/dri/renderD128" },
    { encoder: "h264_vaapi", card: "/dev/dri/renderD129" },
  ],
  isTooSlowToConvert: false,
} as const satisfies Omit<Hardware, "chosenEncoder">;

/** That node encoding with VAAPI on its first card, chosen with no card named. */
const twoCards: Hardware = {
  ...found,
  gpus: [...found.gpus],
  trials: [...found.trials],
  chosenEncoder: "h264_vaapi",
  chosenCard: "/dev/dri/renderD128",
};

/** That node encoding on the processor. */
const inSoftware: Hardware = { ...twoCards, chosenEncoder: "x264" };
delete inSoftware.chosenCard;

it("offers Automatic and each card the node found, says the card in use, and saves a card chosen (D599 §2)", async () => {
  const heard: Heard[] = [];
  mounted = await mount(
    withServices(
      <NodeCardChoice nodeName="local" hardware={twoCards} />,
      servedBy({ "PUT /nodes/local/card": [204, null] }, heard),
    ),
  );
  const { container } = mounted;
  expect(container.textContent).toContain("Card for VAAPI");
  expect(container.textContent).toContain("Automatic: the first card that works");
  expect(container.textContent).toContain("VAAPI encodes on /dev/dri/renderD128.");
  await click(container.querySelector(".route-chooser__button"));
  // Only render nodes are offered: /dev/dri/card0 is not one VAAPI encodes on.
  expect(buttonWithText(container, "/dev/dri/card0")).toBeUndefined();
  await click(buttonWithText(container, "/dev/dri/renderD129"));
  expect(heard).toEqual([
    { methodAndPath: "PUT /nodes/local/card", body: { card: "/dev/dri/renderD129" } },
  ]);
  expect(container.textContent).toContain("Saved");
  expect(container.textContent).toContain("is starting again to try the card chosen");
});

it("gives the choice back when the server refuses it", async () => {
  mounted = await mount(
    withServices(
      <NodeCardChoice nodeName="local" hardware={twoCards} />,
      servedBy({
        "PUT /nodes/local/card": [
          400,
          { error: { code: "invalidRequest", message: "the node did not find that card" } },
        ],
      }),
    ),
  );
  const { container } = mounted;
  await click(container.querySelector(".route-chooser__button"));
  await click(buttonWithText(container, "/dev/dri/renderD129"));
  expect(container.querySelector(".route-chooser__button")?.textContent).toBe(
    "Automatic: the first card that works",
  );
  expect(container.textContent).toContain("VAAPI encodes on /dev/dri/renderD128.");
});

it("shows nothing for a node with no card to choose", async () => {
  mounted = await mount(
    withServices(
      <NodeCardChoice
        nodeName="local"
        hardware={{ chosenEncoder: "h264_nvenc", gpus: [], trials: [], isTooSlowToConvert: false }}
      />,
    ),
  );
  expect(mounted.container.textContent).toBe("");
});

it("keeps a card named that the node no longer finds, said so", async () => {
  mounted = await mount(
    withServices(
      <NodeCardChoice
        nodeName="local"
        hardware={{
          ...inSoftware,
          gpus: [{ devicePath: "/dev/dri/renderD128" }],
          namedCard: "/dev/dri/renderD129",
          cardChosenBy: "/dev/dri/renderD129",
        }}
      />,
    ),
  );
  expect(mounted.container.querySelector(".route-chooser__button")?.textContent).toBe(
    "/dev/dri/renderD129, which this machine no longer has",
  );
});

it("says a node encodes in software because the card named failed, and not otherwise (D599 §2)", () => {
  expect(namedCardThatFailed({ ...inSoftware, cardChosenBy: "/dev/dri/renderD129" })).toBe(
    "/dev/dri/renderD129",
  );
  expect(namedCardThatFailed({ ...twoCards, cardChosenBy: "/dev/dri/renderD128" })).toBeUndefined();
  expect(namedCardThatFailed(inSoftware)).toBeUndefined();
});
