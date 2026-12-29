// SPDX-License-Identifier: MPL-2.0

import type { CastSending } from "@orpheum/sdk/live-messages";
import { describe, expect, it } from "vitest";

import { i18n } from "./i18n.ts";
import {
  actionsOf,
  asks,
  hereKey,
  isPressable,
  keptOrder,
  movedOf,
  rowsOf,
  type DeviceRow,
  type Here,
} from "./local-devices.ts";
import { buttonWordsOf, questionOf, stateLineOf, type Pressed } from "./local-devices-words.ts";
import type { LocalDevice } from "./my-playing.ts";

const t = i18n.t.bind(i18n);

const nobody: Here = {
  film: undefined,
  lastPlayed: undefined,
  sending: undefined,
  isReceiverWaitingForOK: false,
  receiving: undefined,
  isOnAirPlay: false,
  isGuest: false,
  guests: undefined,
};

const ownFilm = {
  fileId: 9,
  title: "Film 0",
  positionMs: 1000,
  durationMs: 60_000,
  isPlaying: true,
};

function device(id: number, extra: Partial<LocalDevice> = {}): LocalDevice {
  return {
    deviceId: id,
    name: `Device ${String(id)}`,
    kind: "orpheum",
    isThisDevice: false,
    canCastTo: true,
    lastSeenAtMs: 0,
    ...extra,
  };
}

function filmOf(fileId: number, extra: Partial<NonNullable<LocalDevice["film"]>> = {}) {
  return {
    fileId,
    filmName: "Sintel",
    itemId: fileId,
    sessionId: 100 + fileId,
    positionMs: 0,
    durationMs: 60_000,
    isPlaying: true,
    isSeat: false,
    ...extra,
  };
}

function sending(extra: Partial<CastSending> = {}): CastSending {
  return {
    castId: 7,
    receiverDeviceId: 50,
    receiverName: "Den TV",
    fileId: 9,
    itemName: "Film 0",
    durationMs: 60_000,
    isAccepted: true,
    isGuestReceiver: false,
    ...extra,
  };
}

function rowFor(listed: LocalDevice[], here: Here, id: number): DeviceRow {
  const row = rowsOf(listed, here).find((each) => each.key === `device-${String(id)}`);
  if (row === undefined) {
    throw new Error(`no row for ${String(id)}`);
  }
  return row;
}

describe("rowsOf", () => {
  it("lists this device first, then the devices with a film, then the idle ones", () => {
    const listed = [
      device(1),
      device(2, { film: filmOf(5) }),
      device(3, { isThisDevice: true }),
      device(4, { film: filmOf(6) }),
    ];
    expect(rowsOf(listed, nobody).map((row) => row.key)).toEqual([
      hereKey,
      "device-2",
      "device-4",
      "device-1",
    ]);
  });

  it("draws this device from the tab, even where the core leaves it out", () => {
    const [row] = rowsOf([], { ...nobody, film: ownFilm, sending: sending({ isAccepted: false }) });
    expect(row).toMatchObject({
      isThisDevice: true,
      film: ownFilm,
      link: { way: "on", name: "Den TV" },
      starting: "connecting",
    });
  });

  it("lists no AirPlay row while this device plays on it: This device's says so", () => {
    const listed = [device(3, { isThisDevice: true, name: "Phone" })];
    const rows = rowsOf(listed, { ...nobody, film: ownFilm, isOnAirPlay: true });
    expect(rows.map((row) => [row.kind, row.name, row.link])).toEqual([
      ["orpheum", "", { way: "on", name: "AirPlay" }],
    ]);
  });

  it("names a device with its number, and its cast on or from", () => {
    const listed = [
      device(1, {
        nameNumber: 2,
        film: filmOf(5),
        receiver: { kind: "googleCast", name: "Den TV", canFollow: true, castId: 4 },
      }),
      device(2, { film: filmOf(5), sender: { castId: 4, deviceId: 1, name: "Laptop" } }),
    ];
    const rows = rowsOf(listed, nobody);
    expect(rows[1]).toMatchObject({ name: "Device 1 (2)", link: { way: "on", name: "Den TV" } });
    expect(rows[2]).toMatchObject({ link: { way: "from", name: "Laptop" } });
  });
});

describe("keptOrder", () => {
  it("keeps each row's place, closes up after one gone, and puts a new one at the end", () => {
    const rows = rowsOf([device(1, { film: filmOf(5) }), device(2), device(4)], nobody);
    const shown = [hereKey, "device-2", "device-3", "device-1"];
    expect(keptOrder(shown, rows).map((row) => row.key)).toEqual([
      hereKey,
      "device-2",
      "device-1",
      "device-4",
    ]);
  });
});

describe("actionsOf", () => {
  it("offers only Cast to for an idle device", () => {
    const listed = [device(1)];
    expect(actionsOf(rowFor(listed, nobody, 1), nobody, listed)).toEqual(["castTo"]);
  });

  it("offers nothing for an idle device that cannot take a cast now", () => {
    const listed = [device(1, { canCastTo: false })];
    expect(isPressable(rowFor(listed, nobody, 1), nobody, listed)).toBe(false);
  });

  it("offers Move here and Cast to for a device playing on its own screen, Move to while I cast", () => {
    const listed = [device(1, { film: filmOf(5) })];
    const casting = { ...nobody, film: ownFilm, sending: sending() };
    expect(actionsOf(rowFor(listed, nobody, 1), nobody, listed)).toEqual(["moveHere", "castTo"]);
    expect(actionsOf(rowFor(listed, casting, 1), casting, listed)).toEqual([
      "moveHere",
      "moveTo",
      "castTo",
    ]);
  });

  it("offers Take over cast where the cast can follow, never for AirPlay", () => {
    const following = device(1, {
      film: filmOf(5),
      receiver: { kind: "googleCast", name: "Den TV", canFollow: true, castId: 4 },
    });
    const onAirPlay = device(2, {
      film: filmOf(6),
      receiver: { kind: "airPlay", canFollow: true },
    });
    const listed = [following, onAirPlay];
    expect(actionsOf(rowFor(listed, nobody, 1), nobody, listed)).toEqual([
      "takeOverCast",
      "moveHere",
      "castTo",
    ]);
    expect(actionsOf(rowFor(listed, nobody, 2), nobody, listed)).toEqual(["moveHere", "castTo"]);
  });

  it("moves a receiver's film as its sender's", () => {
    const listed = [
      device(1, {
        film: filmOf(5),
        receiver: { kind: "orpheum", name: "Device 2", canFollow: true, castId: 4 },
      }),
      device(2, { film: filmOf(5), sender: { castId: 4, deviceId: 1, name: "Device 1" } }),
    ];
    const row = rowFor(listed, nobody, 2);
    expect(actionsOf(row, nobody, listed)).toEqual(["takeOverCast", "moveHere", "castTo"]);
    expect(movedOf(row, listed)?.deviceId).toBe(1);
  });

  it("lists no row for the device taking this one's cast: This device's offers Stop casting", () => {
    const listed = [device(50, { film: filmOf(9) }), device(1)];
    const here = { ...nobody, film: ownFilm, sending: sending() };
    const rows = rowsOf(listed, here);
    expect(rows.map((row) => row.key)).toEqual([hereKey, "device-1"]);
    expect(actionsOf(rows[0]!, here, listed)).toEqual(["stopCasting"]);
  });

  it("offers Move here alone for the device casting to this one", () => {
    const listed = [
      device(1, {
        film: filmOf(5),
        receiver: { kind: "orpheum", name: "Here", canFollow: true, castId: 4 },
      }),
    ];
    const here = {
      ...nobody,
      film: ownFilm,
      receiving: { castId: 4, fromDeviceId: 1, fromDeviceName: "Device 1" },
    };
    expect(actionsOf(rowFor(listed, here, 1), here, listed)).toEqual(["moveHere"]);
  });

  it("never offers a seat, nor moves to a guest", () => {
    const listed = [
      device(1, { film: filmOf(5, { isSeat: true }) }),
      device(2, { film: filmOf(6) }),
    ];
    expect(actionsOf(rowFor(listed, nobody, 1), nobody, listed)).toEqual(["castTo"]);
    const guest = { ...nobody, isGuest: true };
    expect(actionsOf(rowFor(listed, guest, 2), guest, listed)).toEqual(["castTo"]);
  });

  it("offers AirPlay controls alone on every row while this device plays on AirPlay", () => {
    const listed = [device(1, { film: filmOf(5) })];
    const here = { ...nobody, film: ownFilm, isOnAirPlay: true };
    for (const row of rowsOf(listed, here)) {
      expect(actionsOf(row, here, listed)).toEqual(["airPlayControls"]);
    }
  });

  it("offers this device Stop casting, Stop casting here, or nothing", () => {
    const [plain] = rowsOf([], nobody);
    expect(isPressable(plain!, nobody, [])).toBe(false);
    const casting = { ...nobody, sending: sending() };
    expect(actionsOf(rowsOf([], casting)[0]!, casting, [])).toEqual(["stopCasting"]);
    const taking = {
      ...nobody,
      receiving: { castId: 4, fromDeviceId: 1, fromDeviceName: "Device 1" },
    };
    expect(actionsOf(rowsOf([], taking)[0]!, taking, [])).toEqual(["stopCastingHere"]);
  });
});

describe("asks", () => {
  const listed = [device(1), device(2, { film: filmOf(5) })];

  it("asks for Cast to only where the device has a film open", () => {
    expect(asks("castTo", rowFor(listed, nobody, 1), nobody)).toBe(false);
    expect(asks("castTo", rowFor(listed, nobody, 2), nobody)).toBe(true);
  });

  it("asks for a move only where this device has a film open", () => {
    const row = rowFor(listed, nobody, 2);
    expect(asks("moveHere", row, nobody)).toBe(false);
    expect(asks("takeOverCast", row, { ...nobody, film: ownFilm })).toBe(true);
  });

  it("asks for Move to and Stop casting only where the receiver has a film", () => {
    const row = rowFor(listed, nobody, 2);
    const ready = { ...nobody, sending: sending({ fileId: 0 }) };
    const playing = { ...nobody, film: ownFilm, sending: sending() };
    expect(asks("moveTo", row, ready)).toBe(false);
    expect(asks("stopCasting", row, ready)).toBe(false);
    expect(asks("moveTo", row, playing)).toBe(true);
    expect(asks("stopCasting", row, playing)).toBe(true);
    expect(asks("airPlayControls", row, playing)).toBe(false);
  });
});

describe("the words", () => {
  function pressed(row: DeviceRow, here: Here, listed: LocalDevice[]): Pressed {
    const moved = movedOf(row, listed);
    return { row, moved, movedFrom: moved?.deviceName ?? row.name, here };
  }

  it("says a row's state, and where its film goes", () => {
    const listed = [
      device(1, {
        film: filmOf(5, { isPlaying: false }),
        receiver: { kind: "googleCast", name: "Den TV", canFollow: true, castId: 4 },
      }),
      device(2),
    ];
    expect(stateLineOf(t, rowFor(listed, nobody, 1))).toEqual({
      state: "Paused",
      link: "on Den TV",
    });
    expect(stateLineOf(t, rowFor(listed, nobody, 2))).toEqual({ state: "Idle", link: undefined });
  });

  // The bar showed the film last played while This device's row showed none (the owner, 2026-12-29).
  it("shows the film this device last played on its row as the bar does, Idle, and asks nothing for it", () => {
    const here = { ...nobody, lastPlayed: { ...ownFilm, isPlaying: false, isIdle: true as const } };
    const [own] = rowsOf([], here);
    expect(own?.film?.title).toBe("Film 0");
    expect(stateLineOf(t, own!)).toEqual({ state: "Idle", link: undefined });
    expect(asks("moveHere", own!, here)).toBe(false);
  });

  it("says a cast not yet taken connects, and a cast taken or not waits for OK while its receiver, never pressed since it loaded, holds it (D468 §2)", () => {
    const asked = { ...nobody, film: ownFilm, sending: sending({ isAccepted: false }) };
    const [connecting] = rowsOf([], asked);
    expect(stateLineOf(t, connecting!)).toEqual({
      state: "Connecting to Den TV…",
      link: undefined,
    });
    const [waiting] = rowsOf([], { ...asked, isReceiverWaitingForOK: true });
    expect(stateLineOf(t, waiting!)).toEqual({
      state: "Waiting for OK on Den TV",
      link: undefined,
    });
    const [taken] = rowsOf([], { ...asked, sending: sending(), isReceiverWaitingForOK: true });
    expect(stateLineOf(t, taken!).state).toBe("Waiting for OK on Den TV");
    const [playing] = rowsOf([], { ...asked, sending: sending() });
    expect(stateLineOf(t, playing!).state).toBe("Playing");
  });

  it("says a cast with no film yet is ready", () => {
    const [row] = rowsOf([], { ...nobody, sending: sending({ fileId: 0 }) });
    expect(stateLineOf(t, row!).state).toBe("Ready on Den TV");
  });

  it("words Take over cast's button and question, with the guests who come along", () => {
    const listed = [
      device(1, {
        name: "Laptop",
        film: filmOf(5),
        receiver: { kind: "googleCast", name: "Den TV", canFollow: true, castId: 4 },
      }),
    ];
    const here = { ...nobody, film: ownFilm, guests: "Ann and Bo" };
    const press = pressed(rowFor(listed, here, 1), here, listed);
    expect(buttonWordsOf(t, "takeOverCast", press)).toEqual({
      label: "Take over cast",
      lines: ["Keeps playing on Den TV, controlled from here.", "Film 0 stops here."],
    });
    expect(questionOf(t, "takeOverCast", press)).toMatchObject({
      question: "Take over the cast to Den TV?",
      consequence: "Sintel keeps playing on Den TV, controlled from this device instead of Laptop.",
      lines: [
        { text: "Film 0 stops here. Its place is kept.", isLoud: false },
        { text: "Ann and Bo come along, and watch it with you.", isLoud: false },
      ],
      confirmLabel: "Take over cast",
      isHarmless: true,
    });
  });

  it("says a film taken while this device takes a cast goes back to its sender", () => {
    const listed = [device(1, { name: "Laptop", film: filmOf(5) })];
    const here = {
      ...nobody,
      film: ownFilm,
      receiving: { castId: 4, fromDeviceId: 8, fromDeviceName: "Phone" },
    };
    const question = questionOf(t, "moveHere", pressed(rowFor(listed, here, 1), here, listed));
    expect(question?.lines).toEqual([
      { text: "Film 0 goes back to Phone, paused.", isLoud: false },
    ]);
  });

  it("words Cast to's question by which film stops there", () => {
    const listed = [
      device(1, {
        name: "Laptop",
        film: filmOf(5),
        sender: { castId: 4, deviceId: 2, name: "Phone" },
      }),
    ];
    const here = { ...nobody, film: ownFilm, sending: sending() };
    expect(questionOf(t, "castTo", pressed(rowFor(listed, here, 1), here, listed))).toMatchObject({
      question: "Cast to Laptop?",
      consequence: "Film 0 moves from Den TV to Laptop.",
      lines: [{ text: "Sintel stops there, and Phone's cast ends.", isLoud: false }],
      confirmLabel: "Cast",
    });
  });

  it("keeps Stop casting's look, rewording only its consequence", () => {
    const listed = [device(50, { film: filmOf(9) })];
    const here = { ...nobody, film: { ...ownFilm, isPlaying: false }, sending: sending() };
    expect(
      questionOf(t, "stopCasting", pressed(rowsOf(listed, here)[0]!, here, listed)),
    ).toMatchObject({
      question: "Stop casting?",
      consequence: "Film 0 stops on Den TV, and comes back to this device, paused.",
      cancelLabel: "Keep casting",
      confirmLabel: "Stop casting",
      isHarmless: false,
    });
  });

  it("asks nothing for AirPlay controls, and says to bring the film back first elsewhere", () => {
    const listed = [device(1, { film: filmOf(5) })];
    const here = { ...nobody, film: ownFilm, isOnAirPlay: true };
    const press = pressed(rowFor(listed, here, 1), here, listed);
    expect(questionOf(t, "airPlayControls", press)).toBeUndefined();
    expect(buttonWordsOf(t, "airPlayControls", press).lines).toEqual([
      "Bring the film back here first. Then this device can cast, or take over what plays there.",
    ]);
  });
});
