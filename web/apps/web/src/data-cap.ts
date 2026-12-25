// SPDX-License-Identifier: MPL-2.0

/**
 * The cap a film on this device plays under (D488, D769, D850): none on an unlimited network; on a
 * limited one, this device's quality for limited networks, chosen in ⚙'s Data saver in GB per hour
 * from the rungs the core offers a film (offeredRungsOf), kept as the chosen rung's rate, kbit/s, its
 * sound's with it. The quality is the device's own, kept by the core at the device (D850 §1), so a
 * phone and a television of one person's are set apart; this browser keeps a copy, refreshed at each
 * read of who is signed in, for hls.js's ceiling and ⚙'s choices, and a choice changes both.
 * A network is limited where the browser says the device is on mobile data (navigator.connection's
 * type, Chrome on Android in practice), whatever its address (D769 §5); else where the person said
 * it is, which the core remembers by the address it sees the device at, for every device of theirs
 * on it (D769 §3); else, where that address names no network (through the TURN relay, or
 * unreadable), where the person said so on this device, which this browser alone remembers (D769
 * §4). "This network is limited" is the person's override, either way (D769 §2). A network's kind is
 * never guessed from the link's speed. The film's own picture is one more rung, and its own file
 * plays under a cap at or above its rate (D491).
 */

import { reportFailure } from "@orpheum/sdk/problem";

import { browserStorage, type StringStorage } from "./browser-storage.ts";
import { latestWrite, type LatestWrite } from "./latest-write.ts";

/** Where this browser keeps its copy of this device's quality for limited networks, kbit/s. */
export const limitedNetworkCapKbpsKey = "orpheum.dataCap.limitedNetworkCapKbps";

/** The copy's value for a quality of no limit, which the core keeps as 0. */
const noLimit = "none";

/**
 * Where this browser keeps the person's word on whether its network is limited, where the core
 * cannot remember it: "1" limited, "0" not, absent unsaid.
 */
export const isNetworkLimitedKey = "orpheum.dataCap.isNetworkLimited";

/**
 * The quality for limited networks a device has until one is chosen for it, kbit/s: Data saver's, 480p
 * with its sound, about 0.6 GB per hour; the core's DefaultLimitedNetworkCapKbps, here until the
 * core is read.
 */
export const defaultLimitedNetworkCapKbps = 1296;

/**
 * The kind of network the browser says the device is on, which the core's log keeps beside a start:
 * Wi-Fi (a wired link with it), mobile data, or one the browser does not say.
 */
export type NetworkKind = "wifi" | "mobile" | "unknown";

/** The browser's NetworkInformation, where it gives one: an EventTarget, told `change`. */
export function connectionOf(navigatorNow: object): EventTarget | undefined {
  const connection: unknown = Reflect.get(navigatorNow, "connection");
  return connection instanceof EventTarget ? connection : undefined;
}

/** The kind of network connection says it is on: its type, which only some browsers give. */
export function networkKindOf(connection: EventTarget | undefined): NetworkKind {
  const type: unknown = connection === undefined ? undefined : Reflect.get(connection, "type");
  if (type === "cellular") {
    return "mobile";
  }
  return type === "wifi" || type === "ethernet" ? "wifi" : "unknown";
}

/** A film's rate, kbit/s, as GB per hour, to one decimal: what a monthly plan is counted in. */
export function gbPerHourOf(kbps: number): number {
  return Math.round((kbps * 3600) / 8 / 100_000) / 10;
}

/**
 * Of rungs, a film's (offeredRungsOf), the one capKbps plays: the highest within it, the lowest
 * where none is; undefined for no cap, or no rungs (underDataCap, @orpheum/player).
 */
export function rungUnderCap(
  rungs: readonly number[],
  capKbps: number | undefined,
): number | undefined {
  if (capKbps === undefined) {
    return undefined;
  }
  return rungs.filter((rung) => rung <= capKbps).at(-1) ?? rungs[0];
}

/**
 * Whether a film's own file, of fileKbps (the core's fileBitRateKbps, every track of it), plays under
 * capKbps (D491): with no cap, or where its rate, known, is within it; one whose rate is not known,
 * 0, is over every cap.
 */
export function isWithinCap(fileKbps: number, capKbps: number | undefined): boolean {
  return capKbps === undefined || (fileKbps > 0 && fileKbps <= capKbps);
}

/**
 * What the core keeps of the limits on this device, as GET /me's preferences say them: the device's
 * quality for limited networks, kbit/s, 0 for no limit (D850 §1), and whether its person said the
 * network the device is on is limited, absent where its address names no network (D769).
 */
export interface CoreLimits {
  readonly limitedNetworkCapKbps: number;
  readonly isNetworkLimited?: boolean | undefined;
}

/**
 * A change to the limits on this device kept on the core: a PUT of /me/preferences (putMyPreferences),
 * which keeps a quality as the asking device's (D850 §1).
 */
export type KeepOnCore = (change: {
  readonly limitedNetworkCapKbps?: number;
  readonly isNetworkLimited?: boolean;
}) => Promise<void>;

/**
 * The quality kept in storage, kbit/s, undefined for no limit; absent, the default. A copy that holds
 * what is neither a positive rate nor no limit is gone bad (D494): it is said to the core's log and
 * dropped, so said once.
 */
function limitedNetworkCapKbpsIn(storage: StringStorage): number | undefined {
  const kept = storage.getItem(limitedNetworkCapKbpsKey);
  if (kept === null) {
    return defaultLimitedNetworkCapKbps;
  }
  if (kept === noLimit) {
    return undefined;
  }
  const kbps = Number(kept);
  if (Number.isSafeInteger(kbps) && kbps > 0 && String(kbps) === kept) {
    return kbps;
  }
  reportFailure(
    `the device's kept quality for limited networks is no rate, read as the default: ${JSON.stringify(kept)}`,
    "Orpheum:",
  );
  storage.removeItem(limitedNetworkCapKbpsKey);
  return defaultLimitedNetworkCapKbps;
}

/** Whether the person's network is limited, the cap a film plays under, and who is told of either. */
export class DataCaps {
  readonly #storage: () => StringStorage;
  readonly #connection: EventTarget | undefined;
  readonly #listeners = new Set<() => void>();
  // Whether the person said the network the core last saw this device at is limited; undefined
  // where its address names no network, or before the core is read.
  #isLimitedOnCore: boolean | undefined;
  // Each choice kept on the core, the latest only, one write at a time; none before the core is known.
  #qualityWrites: LatestWrite<number | undefined> | undefined;
  #networkWrites: LatestWrite<boolean> | undefined;

  /** The quality kept in storage, for the network connection says, where it says one. */
  constructor(storage: () => StringStorage, connection: EventTarget | undefined) {
    this.#storage = storage;
    this.#connection = connection;
  }

  /** The kind of network the browser says the device is on, for the core's log. */
  kind(): NetworkKind {
    return networkKindOf(this.#connection);
  }

  /**
   * Whether the network the device is on is limited (D769): mobile data unless the person said this
   * device's is not; else what the core remembers of the person's word for it; else this device's.
   */
  isLimited(): boolean {
    const said = this.#storage().getItem(isNetworkLimitedKey);
    if (this.kind() === "mobile") {
      return said !== "0";
    }
    return this.#isLimitedOnCore ?? said === "1";
  }

  /**
   * Whether the core remembers the person's word that the network the device is on is limited, for
   * every device of theirs on it, which they can forget (markLimited false): "Remembered for this
   * network · Forget" (D769 §3). Never on mobile data, limited by its kind.
   */
  isRemembered(): boolean {
    return this.kind() !== "mobile" && this.#isLimitedOnCore === true;
  }

  /**
   * Keeps the person's word on whether the network the device is on is limited, and tells each
   * listener: on the core, for every device of theirs on it, where the core names the network; on
   * this device alone where it does not, or on mobile data, limited by its kind (D769 §2, §4).
   */
  markLimited(isLimited: boolean): void {
    if (this.kind() === "mobile") {
      this.#keepSaidHere(isLimited ? undefined : "0");
    } else if (this.#isLimitedOnCore === undefined) {
      this.#keepSaidHere(isLimited ? "1" : undefined);
    } else {
      this.#isLimitedOnCore = isLimited;
      this.#networkWrites?.write(isLimited);
    }
    this.#tell();
  }

  /** The cap now, kbit/s: this device's quality on a limited network; undefined for no limit. */
  capKbps(): number | undefined {
    return this.isLimited() ? this.limitedNetworkCapKbps() : undefined;
  }

  /** This device's quality for limited networks, kbit/s; undefined for no limit (D850 §1). */
  limitedNetworkCapKbps(): number | undefined {
    return limitedNetworkCapKbpsIn(this.#storage());
  }

  /**
   * Keeps kbps as this device's quality for limited networks, here and on the core; undefined is no
   * limit.
   */
  choose(kbps: number | undefined): void {
    this.#keepQualityHere(kbps);
    this.#qualityWrites?.write(kbps);
  }

  /**
   * Takes what the core keeps of the limits on this device, core, as GET /me says them, into this
   * browser, and keeps each choice after on the core by keepOnCore (D769, D850): the core's are the
   * truth.
   */
  settleWithCore(core: CoreLimits, keepOnCore: KeepOnCore): void {
    const heard = { kept: () => undefined, failed: reportFailure };
    this.#qualityWrites = latestWrite(
      async (kbps) => {
        await keepOnCore({ limitedNetworkCapKbps: kbps ?? 0 });
      },
      0,
      heard,
    );
    this.#networkWrites = latestWrite(
      async (isNetworkLimited) => {
        await keepOnCore({ isNetworkLimited });
      },
      0,
      heard,
    );
    const before = `${String(this.capKbps())} ${String(this.isRemembered())}`;
    this.#isLimitedOnCore = core.isNetworkLimited;
    const kbps = core.limitedNetworkCapKbps > 0 ? core.limitedNetworkCapKbps : undefined;
    if (kbps !== this.limitedNetworkCapKbps()) {
      this.#keepQualityHere(kbps);
    } else if (before !== `${String(this.capKbps())} ${String(this.isRemembered())}`) {
      this.#tell();
    }
  }

  /**
   * Settles once every choice made so far is kept on the core, or failed to be: a start waits for it,
   * so the core applies the cap just chosen (D489's re-ask, cause dataCapStarted). It never rejects.
   */
  async written(): Promise<void> {
    await Promise.all([this.#qualityWrites?.settled(), this.#networkWrites?.settled()]);
  }

  /** Keeps kbps as this browser's copy of the quality, and tells each listener. */
  #keepQualityHere(kbps: number | undefined): void {
    this.#storage().setItem(limitedNetworkCapKbpsKey, kbps === undefined ? noLimit : String(kbps));
    this.#tell();
  }

  /** Keeps said as this device's word on its network, absent for unsaid. */
  #keepSaidHere(said: "0" | "1" | undefined): void {
    if (said === undefined) {
      this.#storage().removeItem(isNetworkLimitedKey);
    } else {
      this.#storage().setItem(isNetworkLimitedKey, said);
    }
  }

  /** Tells each listener the cap now may differ. */
  #tell(): void {
    for (const listener of this.#listeners) {
      listener();
    }
  }

  /**
   * Tells listener of each choice and of each change of network, after which capKbps may differ;
   * returns the stopping.
   */
  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    this.#connection?.addEventListener("change", listener);
    return () => {
      this.#listeners.delete(listener);
      this.#connection?.removeEventListener("change", listener);
    };
  }

  /**
   * Tells onFall each time the cap falls under fileKbps where it was not (isWithinCap), by a choice or
   * a change of network: a cap starting to hold under it, or one lowered under it, at which a film
   * playing its own file of that rate moves to its ladder (D489, D491); returns the stopping.
   */
  whenCapFallsUnder(fileKbps: number, onFall: () => void): () => void {
    let wasWithin = isWithinCap(fileKbps, this.capKbps());
    return this.subscribe(() => {
      const isWithin = isWithinCap(fileKbps, this.capKbps());
      if (wasWithin && !isWithin) {
        onFall();
      }
      wasWithin = isWithin;
    });
  }
}

const page: { caps: DataCaps | undefined } = { caps: undefined };

/** The person's limits on this device, in this browser's storage, for the network it is on. */
export function deviceDataCaps(): DataCaps {
  page.caps ??= new DataCaps(browserStorage, connectionOf(navigator));
  return page.caps;
}

/** This device's cap now, kbit/s, for a playback to choose under (ChoosingOptions.dataCapKbps). */
export function deviceDataCapKbps(): number | undefined {
  return deviceDataCaps().capKbps();
}
