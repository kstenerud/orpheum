// SPDX-License-Identifier: MPL-2.0

import type { NewPeer } from "@orpheum/sdk/rtc-types";
import type { ShownPage } from "@orpheum/sdk/shown-page";

/** The browser's peer connections, the NewPeer a page gives connectRtc. */
export const newBrowserPeer: NewPeer = (config) => new RTCPeerConnection(config);

/** The page this runs in, whose showing a WebRTC transport's tries follow; undefined outside one. */
export function browserPage(): ShownPage | undefined {
  return typeof document === "undefined" ? undefined : document;
}
