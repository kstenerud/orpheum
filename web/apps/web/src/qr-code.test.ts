// SPDX-License-Identifier: MPL-2.0

import qrcode from "qrcode-generator";
import { describe, expect, it } from "vitest";

import { qrPath, qrSegments } from "./qr-code.tsx";

/** The production origin of a per-core client, as the Go vectors name it (link-v2.json). */
const productionOrigin = "https://0123456789abcdefghjkmnpqrs.orpheum-client.com";
const secret = "0123456789abcdefghjkmnpqrstvw";

describe("a link's QR code (D776 §3)", () => {
  // D776 §3 says bytes throughout would be 37×37; the link is 85 characters, 692 bits with the mode
  // and count, four more than version 5's 688 at level M, so it is version 6, 41×41.
  it("is 33×33 for the production origin, written in modes, where bytes throughout are 41×41", () => {
    const link = `${productionOrigin}/t#${secret}`;
    expect(qrPath(link).moduleCount).toBe(33);
    const bytes = qrcode(0, "M");
    bytes.addData(link, "Byte");
    bytes.make();
    expect(bytes.getModuleCount()).toBe(41);
  });

  it("writes the origin and path and the secret upper case around a # in bytes", () => {
    expect(qrSegments(`${productionOrigin}/r#${secret}`)).toEqual([
      { data: `${productionOrigin.toUpperCase()}/R`, mode: "Alphanumeric" },
      { data: "#", mode: "Byte" },
      { data: secret.toUpperCase(), mode: "Alphanumeric" },
    ]);
  });

  it("writes other text, and a link whose origin alphanumeric cannot hold, as bytes as given", () => {
    for (const text of [
      "https://example.test/settings",
      `http://[fd00::1]:8096/t#${secret}`,
      "ABCD-1234",
    ]) {
      expect(qrSegments(text)).toEqual([{ data: text, mode: "Byte" }]);
    }
  });
});
