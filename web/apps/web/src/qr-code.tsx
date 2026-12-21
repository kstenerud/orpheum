// SPDX-License-Identifier: MPL-2.0

import "./qr-code.css";

import { readLink } from "@orpheum/sdk/link";
import qrcode from "qrcode-generator";
import type { JSX } from "react";

/** The quiet zone around a QR code, in modules, as the standard asks. */
const quietZoneModules = 4;

/** What QR's alphanumeric mode holds: digits, upper-case letters, space and $%*+-./: alone. */
const alphanumeric = /^[0-9A-Z $%*+\-./:]*$/u;

/** A run of a QR code's text and the mode it is written in. */
interface Segment {
  readonly data: string;
  readonly mode: "Alphanumeric" | "Byte";
}

/**
 * The runs text's QR code is written in. A link a core makes is its origin and path upper case in
 * alphanumeric mode, its # in byte mode, and its secret upper case in alphanumeric, which a camera
 * opens as the link, since scheme, host, the path's letter and the secret all read in either case:
 * the production origin's link is 33×33 so, not 37×37 (D776 §3). Any other text, or a link whose
 * origin alphanumeric cannot hold (an IPv6 address), is one run of bytes, as written.
 */
export function qrSegments(text: string): readonly Segment[] {
  const link = readLink(text);
  if (link === undefined) {
    return [{ data: text, mode: "Byte" }];
  }
  const head = `${link.origin}/${link.kind}`.toUpperCase();
  if (!alphanumeric.test(head)) {
    return [{ data: text, mode: "Byte" }];
  }
  return [
    { data: head, mode: "Alphanumeric" },
    { data: "#", mode: "Byte" },
    { data: link.secret.toUpperCase(), mode: "Alphanumeric" },
  ];
}

/** The dark modules of text's QR code as one SVG path, and the code's size in modules. */
export function qrPath(text: string): { path: string; moduleCount: number } {
  const code = qrcode(0, "M");
  for (const segment of qrSegments(text)) {
    code.addData(segment.data, segment.mode);
  }
  code.make();
  const moduleCount = code.getModuleCount();
  const squares: string[] = [];
  for (let row = 0; row < moduleCount; row++) {
    for (let column = 0; column < moduleCount; column++) {
      if (code.isDark(row, column)) {
        squares.push(
          `M${String(column + quietZoneModules)} ${String(row + quietZoneModules)}h1v1h-1z`,
        );
      }
    }
  }
  return { path: squares.join(""), moduleCount };
}

/** Text's QR code as an SVG image's address: dark modules on light, with the quiet zone. */
export function qrDataUrl(text: string): string {
  const { path, moduleCount } = qrPath(text);
  const size = String(moduleCount + 2 * quietZoneModules);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">` +
    `<rect width="${size}" height="${size}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** Text as a QR code a phone's camera opens (D218 §1). */
export function QrCode(props: { readonly text: string; readonly label: string }): JSX.Element {
  return <img className="qr-code" src={qrDataUrl(props.text)} alt={props.label} />;
}
