// SPDX-License-Identifier: MPL-2.0

import { useEffect } from "react";

import { type CoreLimits, deviceDataCaps } from "./data-cap.ts";
import { putMyPreferences } from "./my-preferences.ts";
import { useServices } from "./services.ts";

/**
 * Settles the person's limits with the core's at each read of who is signed in (D769): their quality
 * for limited networks and whether they said this network is limited taken into this browser, each
 * choice after kept on the core too (DataCaps.settleWithCore). Before the read, or with none, a
 * guest's, they are kept here alone.
 */
export function useDataCapsSettledWithTheCore(core: CoreLimits | undefined): void {
  const { api } = useServices();
  useEffect(() => {
    if (core === undefined) {
      return;
    }
    deviceDataCaps().settleWithCore(core, async (change) => {
      await putMyPreferences(api, change);
    });
  }, [api, core]);
}
