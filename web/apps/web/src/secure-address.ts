// SPDX-License-Identifier: MPL-2.0

/** What a page knows of where it was opened. */
export interface OpenedAt {
  /** The page's whole address. */
  readonly href: string;
  /** Whether the browser counts the page as secure: https, or the device's own address. */
  readonly isSecure: boolean;
}

/**
 * The https address of a loader's page opened over plain http, or undefined where it need not move.
 * A browser that is given a bare name and tries http first is answered there too,
 * and a page on plain http has no service worker and no key store, so the loader cannot run: the
 * owner's tester saw an empty page in Firefox and Opera on an iPhone (2026-12-03). Only a page at
 * one of servedAt's hosts moves, each an https origin the loader is served at, a client's with
 * "{core}" where its core's name stands; any other address (a development server's) stays.
 */
export function secureAddressOf(opened: OpenedAt, servedAt: readonly string[]): string | undefined {
  if (opened.isSecure) {
    return undefined;
  }
  const address = new URL(opened.href);
  if (address.protocol !== "http:" || !servedAt.some((origin) => isHostOf(address.host, origin))) {
    return undefined;
  }
  address.protocol = "https:";
  return address.href;
}

/** Whether host is the host of origin, an https origin whose "{core}" stands for one name. */
function isHostOf(host: string, origin: string): boolean {
  const prefix = "https://";
  if (!origin.startsWith(prefix)) {
    return false;
  }
  const [before, after, ...more] = origin.slice(prefix.length).split("{core}");
  if (after === undefined) {
    return host === before;
  }
  const name = host.slice(before?.length ?? 0, host.length - after.length);
  return (
    more.length === 0 &&
    host.startsWith(before ?? "") &&
    host.endsWith(after) &&
    name !== "" &&
    !name.includes(".")
  );
}
