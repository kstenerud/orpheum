// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { RosterMember } from "@orpheum/sdk";
import { afterEach, describe, expect, it } from "vitest";

import type { SessionDetails } from "./hosted-details.ts";
import { personColourOf } from "./person-chip.tsx";
import { mount, servedBy, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { SessionPeople } from "./together-people.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const details = {
  sessionId: 1,
  members: [
    { id: 1, name: "Karl", isHost: true },
    { id: 5, name: "Gran", isHost: false, hostNote: "Mum" },
  ],
  links: [
    { id: 4, rights: { canPlayPause: true, canSeek: false }, hostNote: "Grandma", joinOrder: 4 },
  ],
  nextRights: { canPlayPause: false, canSeek: false },
} as unknown as SessionDetails;

const actions = {
  details,
  run: () => undefined,
  onChanged: () => undefined,
  onIssued: () => undefined,
};

/** Each row's chip of the host's list of people, in the list's order. */
function chips(on: Mounted): HTMLElement[] {
  return [...on.container.querySelectorAll<HTMLElement>(".watch-together__people .person-chip")];
}

describe("the host's list of people, each with their chip (D740 §2)", () => {
  it("colours a member by the join order the roster gives, and draws a waiting link's person dashed in the colour its link keeps for them (D742 §2)", async () => {
    const roster = [
      { id: 1, name: "Karl", joinOrder: 0, isHost: true, devices: [] },
      { id: 5, name: "Gran", joinOrder: 3, isHost: false, devices: [] },
    ] as const satisfies readonly RosterMember[];
    mounted = await mount(
      withServices(<SessionPeople {...actions} roster={roster} />, servedBy({})),
    );

    const [gran, grandma] = chips(mounted);
    expect(gran?.dataset["colour"]).toBe(String(personColourOf(3)));
    expect(gran?.hasAttribute("data-invited")).toBe(false);
    expect(grandma?.hasAttribute("data-invited")).toBe(true);
    expect(grandma?.dataset["colour"]).toBe(String(personColourOf(4)));
    // Two whose names start alike: two letters each.
    expect([gran?.textContent, grandma?.textContent]).toEqual(["Gr", "Gr"]);
  });

  it("draws a member uncoloured until the roster is known", async () => {
    mounted = await mount(withServices(<SessionPeople {...actions} />, servedBy({})));

    expect(chips(mounted)[0]?.hasAttribute("data-colour")).toBe(false);
  });
});
