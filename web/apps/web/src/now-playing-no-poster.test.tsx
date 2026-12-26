// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, expect, it } from "vitest";

import { CastsKeptOnEveryPage } from "./cast-start-sign.tsx";
import { putDeviceFilm } from "./device-film.ts";
import { NowPlayingPlace } from "./now-playing.tsx";
import { cast, sending, welcome } from "./test-castee.tsx";
import { settleUntil, type Answers, type Mounted } from "./test-dom.tsx";
import { barIn, placeBar } from "./test-now-playing.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  window.sessionStorage.clear();
  window.localStorage.clear();
});

/** Title id, played as fileId, a film with no poster but a still of its video, as GET /items/{id} answers it. */
function noPosterFilm(id: number, fileId: number): Answers {
  return {
    [`GET /items/${String(id)}`]: [
      200,
      {
        id,
        kind: "film",
        name: "Metropolis",
        art: { noPosterStillSha256: "dd40" },
        extras: null,
        identificationState: "identified",
        runtimeMs: 1_000_000,
        versions: [{ id: 1, files: [{ id: fileId, streams: null, resumePositionMs: 500_000 }] }],
      },
    ],
  };
}

/** The bar's poster place: the "No poster" card with its still, as Home's tiles draw it. */
async function stillInTheCard(): Promise<string | null | undefined> {
  const thumb = (): Element | null => barIn(mounted).querySelector(".now-playing__thumb");
  await settleUntil(() => (thumb()?.querySelector(".poster__still") ?? null) !== null);
  return thumb()?.querySelector(".poster--with-still .poster__still")?.getAttribute("src");
}

// The owner, 2026-12-26: "For films with no poster, the bottom bar doesn't show the screenshot that
// gets shown in its place". The bar drew the still's hash as a poster, asking for a portrait size a
// still is never made in, so the blank card showed with no still in it.
it("shows a film with no poster on the idle bar as Home's tiles do: the No poster card with its still", async () => {
  putDeviceFilm({ fileId: 3, itemId: 10, playCountAtStart: 0 });
  const placed = await placeBar(<NowPlayingPlace form="rail" hasFilm />, noPosterFilm(10, 3), null);
  mounted = placed.mounted;
  expect(await stillInTheCard()).toContain("/bytes/art/dd40/");
});

it("shows a cast film with no poster on the bar as Home's tiles do: the No poster card with its still", async () => {
  const placed = await placeBar(
    <>
      <CastsKeptOnEveryPage />
      <NowPlayingPlace form="rail" hasFilm={false} />
    </>,
    noPosterFilm(cast.itemId, cast.fileId),
    null,
  );
  mounted = placed.mounted;
  await placed.sockets.live.say({ type: "sending", sending });
  await placed.sockets.session.accept();
  await placed.sockets.session.say(welcome);
  expect(await stillInTheCard()).toContain("/bytes/art/dd40/");
});
