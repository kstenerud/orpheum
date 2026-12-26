// SPDX-License-Identifier: MPL-2.0

import type { PlaybackRights } from "@orpheum/sdk/together";
import type { TFunction } from "i18next";
import { useState, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Cluster } from "./layout.tsx";
import { useNowMs } from "./minutes-since.ts";
import { chipLetter } from "./person-letter.ts";
import { personStatusText } from "./person-status.ts";
import { resumes } from "./router.ts";
import { useServices } from "./services.ts";
import { SessionPanel, type PanelPerson } from "./session-panel.tsx";
import type { SessionPerson, SessionState } from "./session-store.ts";
import { ActionDialog } from "./together-people.tsx";
import { AdjustVolume, VoiceControls } from "./together-voice.tsx";
import { VoicesBalanceSlider } from "./voices-balance-slider.tsx";
import type { VoiceInUse } from "./use-voice.ts";

/** What a guest may do for everyone, as their own row says it (GuestOverlay's board). */
function youMayText(t: TFunction, rights: PlaybackRights | undefined): string {
  if (rights?.canPlayPause === true && rights.canSeek) {
    return t("watchTogether.panel.youMay.both");
  }
  if (rights?.canPlayPause === true) {
    return t("watchTogether.panel.youMay.playPause");
  }
  if (rights?.canSeek === true) {
    return t("watchTogether.panel.youMay.seek");
  }
  return t("watchTogether.panel.youMay.none");
}

/**
 * A person's row as a guest sees it: the host, themselves with what they may do, or another by their
 * status in words (D867 §1), whose ⋮ opens their voice's volume (D768 §4) where onOptions is given, the session's voice being on.
 */
function guestsRow(
  t: TFunction,
  person: SessionPerson,
  made: {
    readonly letters: string;
    readonly onOptions: ((memberId: number) => void) | undefined;
    /** The page's clock, in Unix ms, which counts a lost connection's minutes (useNowMs). */
    readonly nowMs: number;
  },
): PanelPerson {
  const row = {
    key: `member-${String(person.memberId)}`,
    letters: made.letters,
    joinOrder: person.joinOrder,
    isTalking: person.isTalking,
    isLinkPoor: person.isLinkPoor,
  };
  if (person.isYou) {
    return { ...row, name: t("watchTogether.panel.you"), detail: youMayText(t, person.rights) };
  }
  const detail = person.isHost
    ? t("watchTogether.panel.host")
    : (personStatusText(t, person.status, made.nowMs) ?? "");
  const { onOptions } = made;
  const options =
    onOptions === undefined
      ? undefined
      : {
          label: t("watchTogether.panel.options", { name: person.name }),
          onOpen: () => {
            onOptions(person.memberId);
          },
        };
  return { ...row, name: person.name, detail, options };
}

/** The way back to the session's film, fileId, or that nothing plays yet (0). */
function Onward(props: { readonly fileId: number }): JSX.Element {
  const { t } = useTranslation();
  const { navigation } = useServices();
  const { fileId } = props;
  if (fileId === 0) {
    return <p>{t("watchTogether.nothingPlays")}</p>;
  }
  return (
    <Cluster space="3">
      <button
        type="button"
        className="title__play"
        onClick={() => {
          navigation.go({ screen: "play", fileId, start: resumes });
        }}
      >
        {t("watchTogether.backToTheFilm")}
      </button>
    </Cluster>
  );
}

/** The host first, then each in the order they joined. */
function hostFirst(one: SessionPerson, other: SessionPerson): number {
  if (one.isHost !== other.isHost) {
    return one.isHost ? -1 : 1;
  }
  return one.joinOrder - other.joinOrder;
}

/**
 * The session's panel as a guest has it (SessionPanel, D740's slice 6): whose session it is and that
 * they choose what plays, then its people, the host first, the guest as You with what their link
 * lets them do for everyone, each other's chip lit while they talk (D745 §2) and their ⋮ holding how
 * loud their voice plays (D768 §4); the guest's own sound, Talk and the Voices ↔ Film slider (D768
 * §1); and Leave where the host's End stands. A guest invites no one.
 */
export function GuestsSessionPanel(props: {
  readonly session: SessionState | undefined;
  /** The film the session plays, 0 for none yet. */
  readonly fileId: number;
  readonly voice: VoiceInUse | undefined;
  readonly leave: ReactNode;
}): JSX.Element {
  const { t } = useTranslation();
  const [openedId, setOpenedId] = useState<number | undefined>(undefined);
  const nowMs = useNowMs();
  const { voice } = props;
  const people = [...(props.session?.people ?? [])].sort(hostFirst);
  const host = props.session?.host;
  const opened = people.find((person) => !person.isYou && person.memberId === openedId);
  return (
    <SessionPanel
      lead={
        <>
          <p className="session-panel__hint">
            {t("watchTogether.panel.guestLead", { host: host?.name ?? "" })}
          </p>
          <Onward fileId={props.fileId} />
        </>
      }
      people={people.map((person) =>
        guestsRow(t, person, {
          letters: chipLetter(person.name),
          onOptions: voice === undefined ? undefined : setOpenedId,
          nowMs,
        }),
      )}
      sound={
        voice === undefined ? null : (
          <>
            <VoiceControls {...voice} />
            <VoicesBalanceSlider />
          </>
        )
      }
      end={props.leave}
    >
      {opened === undefined || voice === undefined ? null : (
        <ActionDialog
          heading={opened.name}
          onClose={() => {
            setOpenedId(undefined);
          }}
        >
          <AdjustVolume voice={voice} memberId={opened.memberId} name={opened.name} />
        </ActionDialog>
      )}
    </SessionPanel>
  );
}
