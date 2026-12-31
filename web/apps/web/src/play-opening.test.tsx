// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { describe, expect, it } from "vitest";

import { resumes } from "./router.ts";
import { OpenedAsContext } from "./around-file.ts";
import { titleKey } from "./item-detail.ts";
import { Play } from "./play.tsx";
import { mount, servedBy, unanswered } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { rememberAnswer } from "./use-resource.ts";

const film = { id: 31, kind: "film", name: "Metropolis", libraries: [{ id: 4, name: "Classics" }] };

/** The film's page, left behind: its read held by the tab as the Play page draws. */
function HeldByItsPage(): null {
  rememberAnswer(titleKey(31), film);
  return null;
}

describe("the Play page while its playback opens (the owner, 2026-11-28)", () => {
  it("names the film and its way up from the title the tab holds, not a lone Loading…", async () => {
    // The bar reads the title afresh as the film being started goes in it (D787 §1).
    const services = servedBy({ "POST /playback": [unanswered], "GET /items/31": [200, film] });
    const page = await mount(
      withServices(
        <OpenedAsContext value={31}>
          <HeldByItsPage />
          <Play fileId={2} start={resumes} />
        </OpenedAsContext>,
        services,
      ),
    );
    expect(page.container.textContent).toContain("Loading");
    expect(page.container.querySelector("h1.play__title")?.textContent).toBe("Metropolis");
    const back = page.container.querySelector(".player-back");
    expect([back?.getAttribute("href"), back?.getAttribute("aria-label")]).toEqual([
      "/titles/31",
      "Back to Metropolis",
    ]);
    page.unmount();
  });

  it("draws Loading… alone where the tab holds no title it was opened from", async () => {
    const services = servedBy({ "POST /playback": [unanswered] });
    const page = await mount(withServices(<Play fileId={2} start={resumes} />, services));
    expect(page.container.textContent).toContain("Loading");
    expect(page.container.querySelector("h1.play__title")).toBeNull();
    page.unmount();
  });
});
