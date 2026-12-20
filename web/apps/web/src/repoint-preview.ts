// SPDX-License-Identifier: MPL-2.0

/**
 * A repoint's dry run (POST /repoints/preview, D429 §2): what saying a folder moved would do, asked
 * of the server, which changes nothing.
 */

import type { Api } from "@orpheum/sdk/client";
import type { components } from "@orpheum/sdk/gen/api";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { idempotent, newIdempotencyKey } from "./idempotent.ts";
import { dataOrThrow, problemText } from "./problem.ts";
import { useServices } from "./services.ts";
import type { Place } from "./node-folders.ts";

/** A repoint's dry run, as the server answers it: what would move, and why it would be refused. */
export type RepointReport = components["schemas"]["RepointPreviewOutputBody"];

/**
 * Asks the server what saying from moved to to would do, changing nothing (D429 §2); a press of
 * Check, keyed as every click's request is (D244 §4).
 */
async function previewRepoint(api: Api, from: Place, to: Place): Promise<RepointReport> {
  return dataOrThrow(
    await api.POST("/repoints/preview", {
      ...idempotent(newIdempotencyKey()),
      body: {
        nodeName: from.nodeName,
        path: from.path,
        newNodeName: to.nodeName,
        newPath: to.path,
      },
    }),
  );
}

/** Asks for a repoint's dry run through this page's API (previewRepoint). */
function useRepointPreview(): (from: Place, to: Place) => Promise<RepointReport> {
  const { api } = useServices();
  return (from, to) => previewRepoint(api, from, to);
}

/** Whether two places are one: the same node and path. */
export function isSamePlace(a: Place, b: Place): boolean {
  return a.nodeName === b.nodeName && a.path === b.path;
}

/** A dry run of a move to one place: its report, or why it could not be checked. */
export interface Checked {
  readonly to: Place;
  readonly report?: RepointReport;
  readonly failure?: string;
}

/**
 * The dry run of moving from to chosen: check asks the server, its answer or failure kept for that
 * place alone, so choosing another shows none until it is checked; forget drops it. Only the latest
 * check's answer is kept: one to an earlier check, come back late, is dropped.
 */
export function useRepointCheck(
  from: Place,
  chosen: Place | undefined,
): {
  readonly report: Checked | undefined;
  readonly check: () => void;
  readonly forget: () => void;
} {
  const { t } = useTranslation();
  const previewRepoint = useRepointPreview();
  const [checked, setChecked] = useState<Checked | undefined>(undefined);
  const latestCheckRef = useRef(0);
  const report =
    checked !== undefined && chosen !== undefined && isSamePlace(checked.to, chosen)
      ? checked
      : undefined;
  const check = (): void => {
    if (chosen === undefined) {
      return;
    }
    latestCheckRef.current += 1;
    const asked = latestCheckRef.current;
    const keep = (answer: Checked): void => {
      if (asked === latestCheckRef.current) {
        setChecked(answer);
      }
    };
    previewRepoint(from, chosen).then(
      (answer) => {
        keep({ to: chosen, report: answer });
      },
      (cause: unknown) => {
        keep({ to: chosen, failure: problemText(t, cause) });
      },
    );
  };
  return {
    report,
    check,
    forget: () => {
      latestCheckRef.current += 1;
      setChecked(undefined);
    },
  };
}
