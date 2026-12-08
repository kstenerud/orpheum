// SPDX-License-Identifier: MPL-2.0

/** Whether the person signed in runs the server, as warning signs and notes read it (D278 §3). */

import { createContext, type Context } from "react";

/**
 * Whether the person signed in runs the server, so a warning sign says what is wrong and how to fix
 * it, or only that something is and to tell whoever does (D278 §3). Anyone not known to be one is
 * not.
 */
export const IsAdminContext: Context<boolean> = createContext(false);
