// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, type JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { useDeviceFilm } from "./device-film.ts";
import { Play } from "./play.tsx";
import { resumes } from "./router.ts";
import { mount, servedBy, settleUntil, type Heard, type Mounted } from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import { playingVideo } from "./test-hidden.ts";
import { withServices } from "./test-services.tsx";
import { forgetEveryAnswer, handAnswer } from "./use-resource.ts";

const home = { continueWatching: [], nextUp: [], newestFilms: [], newestSeries: [] };

afterEach(forgetEveryAnswer);

/** Film 2's Play page, its video playing and its first report sent, what it asked heard in order. */
async function playing(heard: Heard[]): Promise<Mounted> {
  const mounted = await mount(
    withServices(
      <Play fileId={2} start={resumes} />,
      servedBy(
        {
          "POST /playback": [200, directDecision()],
          "GET /files/2/waits": [200, {}],
          "GET /files/2/up-next": [200, {}],
          "GET /files/2/trickplay": [404, {}],
          "GET /files/2/availability": [200, {}],
          "PUT /playback/t/wants": [204, null],
          "POST /playback/t/report": [200, {}],
          "DELETE /playback/t": [204, null],
          "GET /home": [200, home],
        },
        heard,
      ),
    ),
  );
  handAnswer("home", home); // as a page that read Home before the film left it
  await settleUntil(() => mounted.container.querySelector("video") !== null);
  const video = mounted.container.querySelector("video");
  if (video === null) {
    throw new Error("no video");
  }
  playingVideo(video, 60);
  await act(async () => {
    video.dispatchEvent(new Event("playing"));
    await Promise.resolve();
  });
  await settleUntil(() => heard.some((each) => each.methodAndPath === "POST /playback/t/report"));
  return mounted;
}

/** The bar's count of the last reports landed here (useDeviceFilm), drawn where a test reads it. */
function ReportsLanded(): JSX.Element {
  return <output>{useDeviceFilm().reportsLanded}</output>;
}

describe("leaving a film's Play page", () => {
  it("reads Home again once the report of where the film was left is answered, for the bar's last thing played (D763)", async () => {
    const heard: Heard[] = [];
    const asked = (): string[] => heard.map((each) => each.methodAndPath);
    const mounted = await playing(heard);
    const reportsBefore = asked().filter((what) => what === "POST /playback/t/report").length;
    expect(asked()).not.toContain("GET /home");
    mounted.unmount();
    await settleUntil(() => asked().includes("GET /home"));
    const reports = asked().filter((what) => what === "POST /playback/t/report").length;
    expect(reports).toBeGreaterThan(reportsBefore); // where it was left
    expect(asked().lastIndexOf("POST /playback/t/report")).toBeLessThan(
      asked().indexOf("GET /home"),
    );
  });

  it("tells the bar the film's last report landed, so it asks the server's verdict on its film again (D787 §1)", async () => {
    const bar = await mount(<ReportsLanded />);
    const landed = (): number => Number(bar.container.querySelector("output")?.textContent);
    const heard: Heard[] = [];
    const mounted = await playing(heard);
    const before = landed();
    mounted.unmount();
    await settleUntil(() => landed() > before);
    expect(landed()).toBe(before + 1);
    bar.unmount();
  });
});
