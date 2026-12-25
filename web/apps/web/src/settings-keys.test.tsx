// SPDX-License-Identifier: MPL-2.0

import "./settings-words.ts";
import "./i18n.ts";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { Secret } from "./server-secrets.ts";
import { KeysView } from "./settings-keys.tsx";
import { withServices } from "./test-services.tsx";

const ignore = (): void => undefined;

function key(name: string): Secret {
  return {
    name,
    description: "k",
    isSet: false,
    needsReentry: false,
    isMadeByServer: false,
    isInUse: true,
  };
}

/** Each key's row in order: whether it is marked as where focus arrives. */
function arrivals(named: string | undefined): boolean[] {
  const markup = renderToStaticMarkup(
    withServices(
      <KeysView
        problems={new Map()}
        onSave={ignore}
        onRemove={ignore}
        arrival={named}
        secrets={[key("tmdbApiKey"), key("opensubtitlesPassword")]}
      />,
    ),
  );
  return [...markup.matchAll(/<section [^>]*class="setting-line"[^>]*>/gu)].map(([row]) =>
    row.includes('data-focus-start="arrival"'),
  );
}

describe("where focus arrives among the keys and passwords", () => {
  it("is the key the address names, and with none named the first, as on a page of settings", () => {
    expect(arrivals(undefined)).toEqual([true, false]);
    expect(arrivals("opensubtitlesPassword")).toEqual([false, true]);
  });
});
