// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";

import type { OfferedRung } from "@orpheum/player";
import type { TFunction } from "i18next";
import type { JSX, RefObject } from "react";
import { useTranslation } from "react-i18next";

import { ButtonByRole } from "./button-by-role.tsx";
import { RadioRows } from "./checkbox.tsx";

import {
  deviceDataCaps,
  gbPerHourOf,
  isWithinCap,
  rungUnderCap,
  type DataCaps,
} from "./data-cap.ts";
import { ListOption } from "./list-box.tsx";
import { DialogClose, ModalDialog } from "./modal-dialog.tsx";
import { StatusNote } from "./status-note.tsx";
import { Switch } from "./switch.tsx";
import { useCapNow, useOfferedRungs } from "./quality-choices.ts";

/**
 * ⚙'s Data saver (D538 §10, D769; the owner, 2026-12-21): one row, "Data saver: Off" where the
 * network is not limited, "Data saver: On · 480p" where it is, with the quality chosen for limited
 * networks, which opens the pop-up that sets them (DataSaverDialog). Before, a submenu mixed the
 * choices with a toggle, and its entry said the cap now while its list marked the limited choice, so
 * opening it showed another value chosen (the owner, 2026-12-21). Nothing while the film plays its
 * own file, which offers no rungs: a quality is chosen on a film on its ladder.
 */
export function DataSaverOption(props: {
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  readonly caps?: DataCaps | undefined;
  readonly onOpen: () => void;
}): JSX.Element | null {
  const caps = props.caps ?? deviceDataCaps();
  const now = useCapNow(caps);
  return (
    <DataSaverEntry
      rungs={useOfferedRungs(props.videoRef) ?? []}
      isLimited={now.isLimited}
      limitedNetworkCapKbps={now.limitedNetworkCapKbps}
      onOpen={props.onOpen}
    />
  );
}

/**
 * Data saver's row in a ⚙, the player's (DataSaverOption) and the cast's remote's over the device
 * cast to (cast-remote-data-saver.tsx, D850 §3): "Off", or "On" with the quality for limited
 * networks; nothing where no rungs are offered.
 */
export function DataSaverEntry(props: {
  readonly rungs: readonly OfferedRung[];
  readonly isLimited: boolean;
  /** The quality for limited networks, kbit/s; undefined for Automatic. */
  readonly limitedNetworkCapKbps: number | undefined;
  readonly onOpen: () => void;
}): JSX.Element | null {
  const { t } = useTranslation();
  const { rungs } = props;
  if (rungs.length === 0) {
    return null;
  }
  const value = props.isLimited
    ? t("play.dataSaver.on", { quality: limitedWordsOf(rungs, props.limitedNetworkCapKbps, t) })
    : t("play.dataSaver.off");
  return <ListOption onChoose={props.onOpen}>{t("play.dataSaver.entry", { value })}</ListOption>;
}

/** The quality for limited networks in a word: its rung's height, else its GB per hour, else Automatic. */
function limitedWordsOf(
  rungs: readonly OfferedRung[],
  limitedNetworkCapKbps: number | undefined,
  t: TFunction,
): string {
  const kbps = rungUnderCap(
    rungs.map((rung) => rung.kbps),
    limitedNetworkCapKbps,
  );
  const rung = rungs.find((each) => each.kbps === kbps);
  if (limitedNetworkCapKbps === undefined || rung === undefined) {
    return t("play.quality.automatic");
  }
  return rung.height === undefined
    ? t("play.quality.perHour", { gb: gbPerHourOf(rung.kbps).toFixed(1) })
    : t("play.dataSaver.height", { height: rung.height });
}

/** Automatic's value among Data saver's choices. */
const automatic = "auto";

/**
 * Data saver's pop-up (DataSaverOption): a switch, This network is limited, the person's override
 * either way (D769 §2), with "Remembered for this network · Forget" where the core remembers their
 * word (D769 §3); then, one widget alone, the choices "On limited networks": Automatic, no limit, and
 * one per rung the core offers the film, highest first, each its height with its GB per hour, of two
 * that say the same one row (rowsOf, D774 §5). The quality chosen is this device's own, for the films
 * after, another device of the person's keeping its own (D850 §1).
 */
export function DataSaverDialog(props: {
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  readonly caps?: DataCaps | undefined;
  readonly onClose: () => void;
}): JSX.Element {
  const caps = props.caps ?? deviceDataCaps();
  const now = useCapNow(caps);
  return (
    <DataSaverChoices
      rungs={useOfferedRungs(props.videoRef) ?? []}
      isLimited={now.isLimited}
      isRemembered={now.isRemembered}
      limitedNetworkCapKbps={now.limitedNetworkCapKbps}
      onMarkLimited={(isLimited) => {
        caps.markLimited(isLimited);
      }}
      onChoose={(kbps) => {
        caps.choose(kbps);
      }}
      onClose={props.onClose}
    />
  );
}

/**
 * Data saver's pop-up as it looks wherever it is opened, the player's (DataSaverDialog) and the cast's
 * remote's over the device cast to (cast-remote-data-saver.tsx, D850 §3), over a device's rungs and
 * data saver: first problem, the line saying why the last change was not kept, where one was not (a
 * problem comes first, ui.md); then the switch, Remembered for this network where it is, and the
 * choices.
 */
export function DataSaverChoices(props: {
  readonly rungs: readonly OfferedRung[];
  readonly isLimited: boolean;
  readonly isRemembered: boolean;
  /** The quality for limited networks, kbit/s; undefined for Automatic. */
  readonly limitedNetworkCapKbps: number | undefined;
  readonly onMarkLimited: (isLimited: boolean) => void;
  /** Told the quality chosen, kbit/s; undefined for Automatic. */
  readonly onChoose: (kbps: number | undefined) => void;
  readonly onClose: () => void;
  readonly problem?: string | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const { rungs, onMarkLimited } = props;
  const rungWordsOf = useRungWords();
  const chosenKbps = rungUnderCap(
    rungs.map((rung) => rung.kbps),
    props.limitedNetworkCapKbps,
  );
  const rows = rowsOf(rungs, chosenKbps, rungWordsOf);
  const chosen = rows.find((row) => row.isCurrent);
  return (
    <ModalDialog
      label={t("play.dataSaver.heading")}
      heading={t("play.dataSaver.heading")}
      onClose={props.onClose}
      footer={<DialogClose onClose={props.onClose} />}
    >
      {props.problem === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: props.problem }} />
      )}
      <Switch
        label={t("play.quality.networkLimited")}
        isOn={props.isLimited}
        onSwitch={onMarkLimited}
      />
      {props.isRemembered ? (
        <ButtonByRole
          onClick={() => {
            onMarkLimited(false);
          }}
        >
          {t("play.quality.remembered")}
        </ButtonByRole>
      ) : null}
      <RadioRows
        legend={t("play.quality.onLimitedNetworks")}
        name="data-saver"
        choices={[
          { value: automatic, label: t("play.quality.automatic") },
          ...rows.map((row) => ({ value: String(row.kbps), label: row.words })),
        ]}
        chosen={chosen === undefined ? automatic : String(chosen.kbps)}
        onChoose={(value) => {
          props.onChoose(value === automatic ? undefined : Number(value));
        }}
      />
    </ModalDialog>
  );
}

/** One of Data saver's rows: what it says, the rung it chooses, and whether the device's quality plays it. */
interface QualityRow {
  readonly words: string;
  readonly kbps: number;
  readonly isCurrent: boolean;
}

/**
 * Data saver's rows of rungs, highest first, each said by wordsOf (its height with its GB per hour,
 * D774 §5): of rungs that say the same, one row, choosing the highest of them, and marked where
 * chosen is any of them.
 */
function rowsOf(
  rungs: readonly OfferedRung[],
  chosen: number | undefined,
  wordsOf: (rung: OfferedRung) => string,
): readonly QualityRow[] {
  const rows: QualityRow[] = [];
  for (const rung of [...rungs].reverse()) {
    const words = wordsOf(rung);
    const index = rows.findIndex((row) => row.words === words);
    const alike = rows[index];
    if (alike === undefined) {
      rows.push({ words, kbps: rung.kbps, isCurrent: rung.kbps === chosen });
    } else if (rung.kbps === chosen) {
      rows[index] = { ...alike, isCurrent: true };
    }
  }
  return rows;
}

/** How a rung's row is said, its height first where its playlist gives one ("1080p · 0.9 GB per hour", D774 §5). */
function useRungWords(): (rung: OfferedRung) => string {
  const { t } = useTranslation();
  return (rung: OfferedRung): string => {
    const perHour = t("play.quality.perHour", { gb: gbPerHourOf(rung.kbps).toFixed(1) });
    return rung.height === undefined
      ? perHour
      : t("play.quality.rung", { height: rung.height, perHour });
  };
}

/**
 * Whether the cap now lets a film's own file of fileKbps play (isWithinCap): the original is offered
 * only then (D488 §4, D491).
 */
export function useIsWithinCap(fileKbps: number, caps: DataCaps = deviceDataCaps()): boolean {
  return isWithinCap(fileKbps, useCapNow(caps).capKbps);
}
