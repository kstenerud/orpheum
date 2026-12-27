// SPDX-License-Identifier: MPL-2.0

/**
 * The cast this device's browser makes itself, which the server never sends and could not know of
 * otherwise (D871 §8): a device says it as it starts and stops, and a move of its part away offers the
 * device moved to that cast again (castAgain in the move's answer), which only a person's tap starts.
 */

/** A cast a browser makes: to a Google Cast device it names, or by AirPlay, whose receiver a page never learns. */
export type Casting =
  { readonly kind: "googleCast"; readonly receiverName: string } | { readonly kind: "airPlay" };

/** A connection that tells its session the cast this device's browser makes (D871 §8). */
export interface TellsCasting {
  /** Says, from now on, the cast this device's browser makes; undefined for none. */
  readonly setCasting: (casting: Casting | undefined) => void;
}

/** The longest receiver's name the server takes, in characters; a longer one is cut to it. */
const maxReceiverNameChars = 100;

/**
 * What a connection says of its browser's cast (TellsCasting), said by send only as it changes, and
 * again to a server that has just welcomed it, which knows nothing of it. send says whether it was sent.
 */
export class CastingSaying {
  #casting: Casting | undefined;
  /** What was said last: a new device to the server casts nothing until it says otherwise. */
  #said: Casting | undefined;
  readonly #send: (casting: Casting | undefined) => boolean;

  constructor(send: (casting: Casting | undefined) => boolean) {
    this.#send = send;
  }

  /** Takes the cast the browser makes now (TellsCasting.setCasting). */
  readonly tell = (casting: Casting | undefined): void => {
    this.#casting = fitted(casting);
    this.#say();
  };

  /** Says it anew to a server that has just welcomed the connection. */
  welcomed(): void {
    this.#said = undefined;
    this.#say();
  }

  #say(): void {
    if (!isSame(this.#casting, this.#said) && this.#send(this.#casting)) {
      this.#said = this.#casting;
    }
  }
}

/** casting as the server takes it: a Google Cast device unnamed is no cast it can offer again. */
function fitted(casting: Casting | undefined): Casting | undefined {
  if (casting?.kind !== "googleCast") {
    return casting;
  }
  const name = Array.from(casting.receiverName.trim()).slice(0, maxReceiverNameChars).join("");
  return name === "" ? undefined : { kind: "googleCast", receiverName: name };
}

function isSame(one: Casting | undefined, other: Casting | undefined): boolean {
  if (one === undefined || other === undefined) {
    return one === other;
  }
  return one.kind === other.kind && receiverOf(one) === receiverOf(other);
}

function receiverOf(casting: Casting): string {
  return casting.kind === "googleCast" ? casting.receiverName : "";
}
