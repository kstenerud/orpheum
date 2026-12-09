// SPDX-License-Identifier: MPL-2.0

/**
 * This device's default subtitle style (D658 §2), as the person's account keeps it: read from who is
 * signed in (GET /me's preferences, which are the device asking's), and changed on the server at
 * once, who is signed in read again after it. It draws every film and series the person chose no
 * style for; with none chosen, the built-in one holds (subtitle-style-default.ts).
 */

import type { SubtitleStyle } from "@orpheum/player";
import { useState } from "react";

import { putMyPreferences } from "./my-preferences.ts";
import { useServices } from "./services.ts";
import { useMe } from "./signed-in-me.ts";
import { subtitleStyleInEffect } from "./subtitle-style-default.ts";

/** The device's default as the account holds it, changing it, and why the last change was refused. */
export interface DeviceSubtitleStyleChoice {
  /** The style in effect on this device for a work with none chosen; undefined until read. */
  readonly style: SubtitleStyle | undefined;
  readonly choose: (style: SubtitleStyle) => void;
  /** What refused the last change, undefined where nothing did. */
  readonly refusal: unknown;
}

/** This device's default subtitle style, and its changing. */
export function useDeviceSubtitleStyle(): DeviceSubtitleStyleChoice {
  const { api } = useServices();
  const { me, readMeAgain } = useMe();
  const [refusal, setRefusal] = useState<unknown>(undefined);
  return {
    style:
      me.state === "loaded"
        ? subtitleStyleInEffect(me.value.preferences?.subtitleStyle)
        : undefined,
    choose: (style) => {
      setRefusal(undefined);
      putMyPreferences(api, { subtitleStyle: style }).then(readMeAgain, setRefusal);
    },
    refusal,
  };
}
