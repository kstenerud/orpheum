// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

/** A title's File information, an admin's, in its page's "…" (R70). */

import "./i18n.ts";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { IsAdminContext } from "./is-admin.ts";
import { buttonNamed, buttonWithText, click, mount } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { TitleView, type TitleDetail } from "./title.tsx";

const metropolis: TitleDetail = {
  id: 10,
  kind: "film",
  name: "Metropolis",
  year: 1927,
  runtimeMs: 170 * 60_000,
  tagline: "A Los Angeles crime saga",
  overview: "A crime saga.",
  identificationState: "identified",
  art: { posterSha256: "p1", backdropSha256: "b1" },
  versions: [
    {
      id: 1,
      files: [
        {
          id: 1,
          path: "/m/Metropolis (1927).mkv",
          streams: [
            { id: 1, kind: "video", codec: "h264" },
            { id: 2, kind: "audio", codec: "truehd", language: "en", channelCount: 8 },
            { id: 3, kind: "attachment", codec: "ttf" },
          ],
        },
      ],
    },
  ],
  extras: [
    { id: 30, name: "Metropolis trailer", extraType: "trailer" },
    { id: 31, name: "Making Metropolis", extraType: "behind_the_scenes" },
  ],
};

/** An admin's title page with its "…"'s File information open (R70), and the dialog it opened. */
async function fileInformationOf(
  title: TitleDetail,
  onRetireFile?: (fileId: number) => void,
): Promise<{ readonly dialog: Element | null; readonly unmount: () => void }> {
  const mounted = await mount(
    withServices(
      <IsAdminContext value={true}>
        <TitleView title={title} {...(onRetireFile === undefined ? {} : { onRetireFile })} />
      </IsAdminContext>,
    ),
  );
  await click(buttonNamed(mounted.container, "More actions"));
  await click(buttonWithText(mounted.container, "File information"));
  return { dialog: mounted.container.querySelector(".modal-dialog"), unmount: mounted.unmount };
}

describe("a title's File information", () => {
  it("names its sound's channels as the player does: mono, not 1 channels (the demo library, 2026-11-08)", async () => {
    // The title's facts said "AAC · 1 channels" for a mono file: it counted channels itself,
    // rather than through the player's sound line, which names mono, stereo, 5.1 and 7.1.
    const withSound = (channelCount: number): TitleDetail => ({
      ...metropolis,
      versions: [
        {
          id: 1,
          files: [
            {
              id: 1,
              path: "/m/a.mkv",
              streams: [{ id: 2, kind: "audio", codec: "aac", channelCount }],
            },
          ],
        },
      ],
    });
    // An admin's, in File information (R70).
    for (const [channelCount, words] of [
      [1, "AAC · mono"],
      [8, "AAC · 7.1"],
    ] as const) {
      const shown = await fileInformationOf(withSound(channelCount));
      expect(shown.dialog?.querySelector(".title__sound")?.textContent).toBe(words);
      shown.unmount();
    }
  });

  it("offers an admin to retire a file that cannot be read now, in File information, and no one else (D241 §5, R70)", async () => {
    const missing = {
      ...metropolis,
      unavailable: { reason: "nodeAway" as const, nodeName: "devnas" },
    };
    const retire = (): void => undefined;
    const forAdmin = await fileInformationOf(missing, retire);
    expect(forAdmin.dialog?.textContent).toContain("This file is gone for good…");
    forAdmin.unmount();
    const readable = await fileInformationOf(metropolis, retire);
    expect(readable.dialog?.textContent).not.toContain("This file is gone for good…");
    readable.unmount();
    const forUser = await mount(withServices(<TitleView title={missing} onRetireFile={retire} />));
    expect(forUser.container.textContent).not.toContain("This file is gone for good…");
    expect(buttonNamed(forUser.container, "More actions")).toBeUndefined();
    forUser.unmount();
  });

  // R70: a title's technical detail lives in one place, an admin's File information.
  it("keeps its files' detail in an admin's File information alone, none on the page or a viewer's …", async () => {
    const twoVersions: TitleDetail = {
      ...metropolis,
      versions: [
        ...(metropolis.versions ?? []),
        { id: 2, files: [{ id: 5, path: "/m/Metropolis (1927) 4K.mkv", streams: [] }] },
      ],
    };
    const forViewer = await mount(withServices(<TitleView title={twoVersions} />));
    expect(forViewer.container.querySelector(".title__version")).toBeNull();
    await click(buttonNamed(forViewer.container, "More actions"));
    expect(forViewer.container.querySelector(".list-box__submenu-entry")?.textContent).toContain(
      "Versions",
    );
    expect(buttonWithText(forViewer.container, "File information")).toBeUndefined();
    forViewer.unmount();
    const shown = await fileInformationOf(twoVersions);
    expect(shown.dialog?.querySelectorAll(".title__version > .card")).toHaveLength(2);
    expect([...(shown.dialog?.querySelectorAll("h3") ?? [])].map((h) => h.textContent)).toEqual([
      "Version 1",
      "Version 2",
    ]);
    shown.unmount();
  });

  it("keeps a file's path and streams in an admin's File information, with Play first in the actions row (R70)", async () => {
    const markup = renderToStaticMarkup(withServices(<TitleView title={metropolis} />));
    const shown = await fileInformationOf(metropolis);
    const details = shown.dialog?.textContent;
    shown.unmount();
    expect(details).toContain("/m/Metropolis (1927).mkv");
    expect(details).toContain("Sound: truehd English 8 channels");
    expect(details).not.toContain("ttf");
    expect(details).not.toContain("Play");
    // Play is the actions row's first, above the synopsis, not a file's below the cast (R8): the
    // one Play, a link (D755 §3), its triangle alone, named Play (the owner, 2026-12-20).
    expect(markup).toMatch(
      /<div class="page-actions title-head__actions"[^>]*><span class="title-head__main"[^>]*><a [^>]*class="icon-button title__play-link"[^>]*aria-label="Play"[^>]*><svg[^]*?<\/svg><\/a>/u,
    );
    expect(markup.match(/title__play-link"/gu)).toHaveLength(1);
  });
});
