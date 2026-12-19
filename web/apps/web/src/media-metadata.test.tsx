// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it } from "vitest";

import { useMediaMetadata } from "./media-metadata.ts";
import { mount } from "./test-dom.tsx";

/** What a MediaMetadata was made with, as the browser keeps it. */
class KeptMetadata {
  readonly title: string;
  readonly artwork: readonly MediaImage[];
  constructor(init: MediaMetadataInit) {
    this.title = init.title ?? "";
    this.artwork = init.artwork ?? [];
  }
}

/** A Media Session that keeps its metadata, as a browser's does. */
function keptSession(): { metadata: KeptMetadata | null } {
  const session = { metadata: null };
  Object.defineProperty(navigator, "mediaSession", { configurable: true, value: session });
  Object.defineProperty(window, "MediaMetadata", { configurable: true, value: KeptMetadata });
  return session;
}

function Named(props: { readonly title: string; readonly posterSha256?: string }): null {
  useMediaMetadata(props.title, props.posterSha256);
  return null;
}

describe("the film named to the browser's media controls (R90)", () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, "mediaSession");
    Reflect.deleteProperty(window, "MediaMetadata");
  });

  it("names the film with its poster as the artwork, and clears it as the player goes", async () => {
    const session = keptSession();
    const mounted = await mount(<Named title="the movie" posterSha256="ab12" />);
    expect(session.metadata?.title).toBe("the movie");
    expect(session.metadata?.artwork.map((image) => image.src)).toEqual([
      "/api/v1/bytes/art/ab12/portrait-m.jpeg",
    ]);
    mounted.unmount();
    expect(session.metadata).toBeNull();
  });

  it("names a film without a poster with no artwork", async () => {
    const session = keptSession();
    const mounted = await mount(<Named title="the movie" />);
    expect(session.metadata?.artwork).toEqual([]);
    mounted.unmount();
  });
});
