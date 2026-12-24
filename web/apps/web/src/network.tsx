// SPDX-License-Identifier: MPL-2.0

import "./system.css";

import type { JSX } from "react";

import { useAddressAtHome } from "./address-at-home.ts";
import { AdminAwaySetting } from "./network-admin-away.tsx";
import { useNetworkSettingsRead } from "./network-settings.ts";
import { OwnRelaySection } from "./own-relay.tsx";
import { useSettingChanges, useServerSettings } from "./server-config.ts";
import { SettingRowsView } from "./server-settings.tsx";
import type { Setting } from "./setting-values.ts";
import { SystemAddressAtHome } from "./system-address-at-home.tsx";
import { SystemDiscovery } from "./system-discovery.tsx";
import { HouseNetworkSection, NetworkSettingsWarnings } from "./system-network.tsx";
import { SystemReachability } from "./system-reachability.tsx";

/** The settings whose home is Network (K44), in its order. */
const networkPageKeys: readonly string[] = ["serverUploadMbps", "shouldMapPorts"];

/**
 * Network, a page of its own (D528 §1, named so by D538 §11, drawn by D834 §5): what is wrong first,
 * each with its action (K42); the address at home with how it came to be known (plan answer 3.4);
 * linking the server to a discovery, so the household reaches it from outside the house; the admin's
 * own choice of administering from away (K43), the upload speed and the router's port (K44); and,
 * closed, Connection details, with the house's ports and the check from outside (K41). It was the
 * System page's last section, where the first-time pages' link dropped the admin at the top of a long
 * page about something else (the OpenMediaVault mock install, 2026-11-20). Below it, the household's
 * own relay (the household relay plan's §5), whose failing test stands outside the details too.
 */
export function Network(): JSX.Element {
  const [house, readHouseAgain] = useNetworkSettingsRead();
  const [addressAtHome, readAddressAgain] = useAddressAtHome();
  const houseRead = house.state === "loaded" ? house.value : undefined;
  return (
    <div className="system">
      <SystemDiscovery
        warnings={houseRead === undefined ? null : <NetworkSettingsWarnings state={houseRead} />}
        addressAtHome={
          addressAtHome.state === "loaded" ? (
            <SystemAddressAtHome addressAtHome={addressAtHome.value} onChanged={readAddressAgain} />
          ) : null
        }
        settings={
          <>
            <AdminAwaySetting />
            <NetworkSettingRows />
          </>
        }
        details={
          <>
            {houseRead === undefined ? null : (
              <HouseNetworkSection state={houseRead} onChanged={readHouseAgain} />
            )}
            <SystemReachability />
          </>
        }
      />
      <OwnRelaySection />
    </div>
  );
}

/** The upload speed and "Let Orpheum open a port on the router", one to a row (K44). */
function NetworkSettingRows(): JSX.Element | null {
  const settings = useServerSettings();
  return settings.state === "loaded" ? <ChangingRows loaded={settings.value} /> : null;
}

/** Network's settings as they change, each saved and reset on its own. */
function ChangingRows(props: { readonly loaded: readonly Setting[] }): JSX.Element {
  const changes = useSettingChanges(props.loaded);
  return (
    <SettingRowsView
      settings={networkPageKeys.flatMap((key) =>
        changes.settings.filter((setting) => setting.key === key),
      )}
      problems={changes.problems}
      saved={changes.saved}
      onSave={changes.save}
      onReset={changes.reset}
      arrival=""
    />
  );
}
