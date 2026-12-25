// SPDX-License-Identifier: MPL-2.0

import "./system.css";
import "./system-words.ts";

import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { useAddressAtHome } from "./address-at-home.ts";
import { ConfirmDialog } from "./confirm-button.tsx";
import { useNetworkSettingsRead } from "./network-settings.ts";
import { OwnRelaySection } from "./own-relay.tsx";
import { useSettingChanges, useServerSettings } from "./server-config.ts";
import { SettingRowsView } from "./server-settings.tsx";
import type { Setting, SettingValue } from "./setting-values.ts";
import { useMe } from "./signed-in-me.ts";
import { SystemAddressAtHome } from "./system-address-at-home.tsx";
import { SystemDiscovery } from "./system-discovery.tsx";
import { HouseNetworkSection, NetworkSettingsWarnings } from "./system-network.tsx";
import { SystemReachability } from "./system-reachability.tsx";

/** The settings whose home is Network (K44), in its order. */
const networkPageKeys: readonly string[] = [
  "serverUploadMbps",
  "shouldMapPorts",
  "shouldAdministerFromAway",
];

/** The server's setting of whether an admin administers from away from home (D860 §1). */
const administerFromAwayKey = "shouldAdministerFromAway";

/**
 * Network, a page of its own (D528 §1, named so by D538 §11, drawn by D834 §5): what is wrong first,
 * each with its action (K42); the address at home with how it came to be known (plan answer 3.4);
 * linking the server to a discovery, so the household reaches it from outside the house; the upload
 * speed and the router's port (K44), and whether an admin administers from away from home, the
 * server's setting and no admin's own (D856 §2, D860 §1), asked first when an admin away turns it
 * off, which ends their own administration there (D860 §4); and,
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
        settings={<NetworkSettingRows />}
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

/**
 * The upload speed, "Open a port on the router" and administering from away, one to a row (K44,
 * D860 §1).
 */
function NetworkSettingRows(): JSX.Element | null {
  const settings = useServerSettings();
  return settings.state === "loaded" ? <ChangingRows loaded={settings.value} /> : null;
}

/**
 * Network's settings as they change, each saved and reset on its own. Administering from away turned
 * off by an admin not known to be at home saves nothing and asks first, in the one confirm (ui.md
 * rule 8): it ends their own administration here until they are at home, where alone it is turned on
 * again (D860 §4, D302 §2).
 */
function ChangingRows(props: { readonly loaded: readonly Setting[] }): JSX.Element {
  const { t } = useTranslation();
  const changes = useSettingChanges(props.loaded);
  const { me } = useMe();
  const isAtHome = me.state === "loaded" && me.value.isFromHome === true;
  const [isAsking, setIsAsking] = useState(false);
  const save = (key: string, value: SettingValue): void => {
    if (key === administerFromAwayKey && value === false && !isAtHome) {
      setIsAsking(true);
      return;
    }
    changes.save(key, value);
  };
  return (
    <>
      <SettingRowsView
        settings={networkPageKeys.flatMap((key) =>
          changes.settings.filter((setting) => setting.key === key),
        )}
        problems={changes.problems}
        saved={changes.saved}
        onSave={save}
        onReset={changes.reset}
        arrival=""
      />
      {isAsking ? (
        <ConfirmDialog
          question={t("system.network.awayOffQuestion")}
          consequence={t("system.network.awayOffConsequence")}
          confirmLabel={t("system.network.awayOffConfirm")}
          cancelLabel={t("system.network.awayOffKeep")}
          onConfirm={() => {
            changes.save(administerFromAwayKey, false);
          }}
          onClose={() => {
            setIsAsking(false);
          }}
        />
      ) : null}
    </>
  );
}
