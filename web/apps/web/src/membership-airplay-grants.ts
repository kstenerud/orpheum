// SPDX-License-Identifier: MPL-2.0

/**
 * A Watch Together guest's AirPlay grants, asked for and revoked by their membership (POST and DELETE
 * /together/airplay-grants, D519 §1), as the signed-in person's are by their session
 * (airplay.ts's sessionAirPlayGrants).
 */

import { useMemo } from "react";

import { grantAt, grantBody } from "./airplay.ts";
import type { AirPlayGrants } from "./airplay-types.ts";
import { idempotent, newIdempotencyKey } from "@orpheum/sdk/idempotent";
import { dataOrThrow } from "./problem.ts";
import { membershipHeaders } from "./together-storage.ts";

/**
 * AirPlay's grants by the guest's membership credential, for the playback POST /together/playback
 * answered; each ask is one press's, under a key of its own (D244 §4).
 */
function membershipAirPlayGrants(credential: string): AirPlayGrants {
  return {
    make: async (doing, asked, origin) => {
      doing.log("asking for the guest's grant (POST /together/airplay-grants)");
      const made = dataOrThrow(
        await doing.api.POST("/together/airplay-grants", {
          headers: { ...idempotent(newIdempotencyKey()).headers, ...membershipHeaders(credential) },
          body: grantBody(asked),
        }),
      );
      return grantAt(made, origin, doing.log);
    },
    revoke: async (doing) => {
      doing.log("revoking the guest's grants (DELETE /together/airplay-grants)");
      const answered = await doing.api.DELETE("/together/airplay-grants", {
        headers: membershipHeaders(credential),
      });
      return dataOrThrow(answered).revoked;
    },
  };
}

/** The guest's AirPlay grants, where they may AirPlay as their membership (isOffered). */
export function useMembershipAirPlayGrants(
  credential: string,
  isOffered: boolean,
): AirPlayGrants | undefined {
  return useMemo(
    () => (isOffered ? membershipAirPlayGrants(credential) : undefined),
    [credential, isOffered],
  );
}
