// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { microphoneFailureOf } from "./together-voice-call.ts";

describe("microphoneFailureOf", () => {
  it("names each way a microphone fails to open", () => {
    const failureOf = (name: string): string => microphoneFailureOf(new DOMException("", name));
    expect(failureOf("NotAllowedError")).toBe("refused");
    expect(failureOf("SecurityError")).toBe("refused");
    expect(failureOf("NotFoundError")).toBe("none");
    expect(failureOf("NotReadableError")).toBe("busy");
    expect(failureOf("NotSupportedError")).toBe("unsupported");
    expect(failureOf("Whatever")).toBe("failed");
    expect(microphoneFailureOf("not an error")).toBe("failed");
  });
});
