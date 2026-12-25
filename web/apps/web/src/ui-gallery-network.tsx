// SPDX-License-Identifier: MPL-2.0

import "./gallery-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import type { DiscoveryStanding } from "./discovery.ts";
import { AdminAwayView } from "./network-admin-away.tsx";
import { NetworkWarnings } from "./network-warnings.tsx";
import { SettingRowsView } from "./server-settings.tsx";
import type { Setting } from "./setting-values.ts";
import { GalleryState } from "./ui-gallery-settings.tsx";

const ignore = (): void => undefined;

/** A moment fixed for the gallery, so its dates never move: 2026-09-21. */
const atMs = 1_790_000_000_000;

/**
 * A standing that has every warning Network draws at once (K42, plan answer 3.2), each a rare state:
 * a copy refused and this one stood aside, removed, the key changed elsewhere, the address document
 * stale and refused, the discovery ending, the home port open away, dead ends, a failed call, the
 * router's refusal and no certificate yet.
 */
const everyWarning: DiscoveryStanding = {
  issuer: "https://discovery.example",
  state: "claimed",
  isSuggested: false,
  rootKeys: [],
  rootVersion: 0,
  documentAtMs: 0,
  fingerprint: "",
  published: [],
  probe: [],
  claimExpiresAtMs: 0,
  lastHeartbeatAtMs: 0,
  homeAddresses: [],
  isHomeAddressReady: false,
  houseNetworks: [],
  webrtcPaths: [],
  deadEndCauses: [],
  copyRefusedAtMs: atMs,
  copyRefusedFrom: "192.0.2.7",
  stoodAsideAtMs: atMs,
  removedAtMs: atMs,
  rekeyEquivocatedAtMs: atMs,
  documentStaleAtMs: atMs,
  documentProblem: "signature does not verify",
  deprecatedUntil: "2027-06-01",
  isHomePortExposed: true,
  awayPort: 443,
  deadEndsLastWeek: 3,
  wrongLinkSecretsLastHour: 0,
  problem: "connection refused",
  portMapping: {
    isWanted: true,
    checkedAtMs: atMs,
    mappings: [],
    problems: ["UPnP: the router refused the mapping"],
  },
  certificate: { name: "media.example.org" },
};

/** Network's own settings, the upload speed unanswered and the router port on (K44). */
const networkSettings: readonly Setting[] = [
  {
    key: "serverUploadMbps",
    kind: "integer",
    description: "",
    value: null,
    startingValue: null,
    isModified: false,
    isImportant: true,
    section: "general",
    setAtMs: 0,
  },
  {
    key: "shouldMapPorts",
    kind: "bool",
    description: "",
    value: true,
    startingValue: true,
    isModified: false,
    isImportant: true,
    section: "general",
    setAtMs: 0,
  },
];

/**
 * Network's rare states, by its own views with fixed values: every warning at once, the switch for
 * administering from away as an admin away from home sees it, and its settings unanswered.
 */
export function GalleryNetwork(): JSX.Element {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="gallery-network">
      <h2 id="gallery-network">{t("gallery.network")}</h2>
      <GalleryState heading={t("gallery.networkWarnings")}>
        <NetworkWarnings
          standing={everyWarning}
          isBusy={false}
          onAskAgain={ignore}
          onKeyChanged={ignore}
        />
      </GalleryState>
      <GalleryState heading={t("gallery.networkAwayHomeReady")}>
        <AdminAwayView
          adminAway="always"
          isFromHome={false}
          homeAddress="https://192-168-1-250.k7xq2.home.example:8443"
          problem={undefined}
          onChange={ignore}
        />
      </GalleryState>
      <GalleryState heading={t("gallery.networkAwayNoHome")}>
        <AdminAwayView
          adminAway="never"
          isFromHome={false}
          homeAddress=""
          problem={undefined}
          onChange={ignore}
        />
      </GalleryState>
      <GalleryState heading={t("gallery.networkSettings")}>
        <SettingRowsView
          settings={networkSettings}
          problems={new Map()}
          onSave={ignore}
          onReset={ignore}
          arrival=""
        />
      </GalleryState>
    </section>
  );
}
