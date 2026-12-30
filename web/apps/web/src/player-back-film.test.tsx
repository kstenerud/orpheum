// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./now-playing-words.ts";

import { afterEach, describe, expect, it } from "vitest";

import { i18n } from "./i18n.ts";
import { createNavigation } from "./navigation.ts";
import { BackArrow } from "./player-back.tsx";
import { wayBackLine } from "./player-back-model.ts";
import { click, mount, servedBy, type Heard, type Mounted } from "./test-dom.tsx";
import { fakePlace, withServices } from "./test-services.tsx";
import { titleCrumb } from "./upward.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const film = { posterSha256: undefined, title: "Episode 42", line: "18:02 / 44:10" };

describe("the way back given its film (P1, P2, P9; D787)", () => {
  it("is one link up, ‹, the poster and the two lines inside it", async () => {
    const place = fakePlace("/titles/42");
    const navigation = createNavigation(place, false, false);
    navigation.go({ screen: "play", fileId: 5, start: { kind: "resume" } });
    mounted = await mount(
      withServices(<BackArrow parent={titleCrumb(42, "Episode 42")} film={film} />, {
        ...servedBy({}),
        navigation,
      }),
    );
    const links = mounted.container.querySelectorAll("a");
    expect(links).toHaveLength(1);
    const way = links[0];
    expect(way?.getAttribute("aria-label")).toBe("Back to Episode 42");
    expect(way?.querySelector(".player-back__arrow")).not.toBeNull();
    expect(way?.querySelector(".player-back__poster")).not.toBeNull();
    expect(way?.querySelector(".player-back__title")?.textContent).toBe("Episode 42");
    expect(way?.querySelector(".player-back__line")?.textContent).toBe("18:02 / 44:10");
    await click(way);
    expect(place.location.pathname).toBe("/titles/42");
  });

  it("with no second line, has the title alone", async () => {
    mounted = await mount(
      withServices(
        <BackArrow parent={undefined} film={{ posterSha256: undefined, title: "Episode 42" }} />,
        servedBy({}),
      ),
    );
    expect(mounted.container.querySelector(".player-back__line")).toBeNull();
  });

  it("for a guest, is a button that asks to leave, sending nothing until the question's Leave (P17, P18)", async () => {
    const heard: Heard[] = [];
    const left: string[] = [];
    mounted = await mount(
      withServices(
        <BackArrow
          parent={undefined}
          film={film}
          leaving={{
            membership: { sessionId: 1, credential: "viewer-credential" },
            onLeft: (reason) => {
              left.push(reason);
            },
          }}
        />,
        servedBy({ "POST /together/leave": [204, undefined] }, heard),
      ),
    );
    expect(mounted.container.querySelector("a")).toBeNull();
    await click(mounted.container.querySelector("button.player-back"));
    expect(heard).toEqual([]);
    const question = document.querySelector<HTMLElement>("dialog[open]");
    expect(question?.textContent).toContain("Leave Watch Together?");
    const leave = [...(question?.querySelectorAll("button") ?? [])].find(
      (each) => each.textContent === "Leave",
    );
    await click(leave);
    expect(heard.map((each) => each.methodAndPath)).toEqual(["POST /together/leave"]);
    expect(left).toEqual(["left"]);
  });
});

describe("the way back's second line (P9)", () => {
  const t = i18n.t.bind(i18n);

  it("is an episode's show and place", () => {
    expect(wayBackLine(t, { showName: "The show", seasonNumber: 1, episodeNumber: 4 })).toBe(
      "The show · S1 E4",
    );
  });

  it("is a film's year and first two genres", () => {
    expect(wayBackLine(t, { year: 2019, genres: ["Drama", "Mystery", "Crime"] })).toBe(
      "2019 · Drama, Mystery",
    );
    expect(wayBackLine(t, { year: 2019, genres: [] })).toBe("2019");
    expect(wayBackLine(t, { genres: ["Drama"] })).toBe("Drama");
  });

  it("is none where nothing is known", () => {
    expect(wayBackLine(t, {})).toBeUndefined();
  });
});
