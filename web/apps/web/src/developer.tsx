// SPDX-License-Identifier: MPL-2.0

import "./system.css";

import { use, type JSX } from "react";

import { DebugToolsSetting } from "./debug-tools.tsx";
import { IsAdminContext } from "./is-admin.ts";

/**
 * Server › Developer (R72): an admin's page holding this device's debug switch, which was everyone's
 * on their account and followed them to every device; it is now an admin's, per device (D755 §4).
 * Empty to anyone else, whom the switch would not serve.
 */
export function Developer(): JSX.Element | null {
  if (!use(IsAdminContext)) {
    return null;
  }
  return (
    <div className="system">
      <DebugToolsSetting />
    </div>
  );
}
