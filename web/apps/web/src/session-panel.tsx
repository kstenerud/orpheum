// SPDX-License-Identifier: MPL-2.0

import "./session-panel.css";

import type { JSX, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { IconButton } from "./icon-button.tsx";
import { MoreIcon } from "./icons.tsx";
import { PersonChip, PersonRow } from "./person-chip.tsx";
import { Switch } from "./switch.tsx";
import { PersonVoiceRange } from "./together-voice.tsx";
import type { VoiceInUse } from "./use-voice.ts";

/** One row of the session's people, as the panel draws it: a member, or a link not used yet. */
export interface PanelPerson {
  /** Unique among the rows: "member-2", "link-4". */
  readonly key: string;
  /** The name line: "You", a member's shown name, who a link is for. */
  readonly name: string;
  /** The words under the name: "Host", "Here · talking", "Not here yet". */
  readonly detail: string;
  readonly letters: string;
  /** Their place in the join order, which gives their colour (D740 §2); undefined until known. */
  readonly joinOrder: number | undefined;
  /** Whether they talk now, which rings their chip (D742 §1, D745 §2). */
  readonly isTalking?: boolean | undefined;
  /** Whether their connection is poor: their chip's weak-signal mark, and the words (D740 §10). */
  readonly isLinkPoor?: boolean | undefined;
  /** Whether it is a link not used yet: its chip the dashed one of someone not here yet (D740 §2). */
  readonly isInvited?: boolean | undefined;
  /** The member whose voice the row's slider sets; none for you, nor for a link. */
  readonly voiceOf?: { readonly memberId: number; readonly label: string } | undefined;
  /**
   * A guest's Can control switch, on the host's rows alone: off at every join, and absent, not
   * greyed, where the row is not a guest's (R24, D752 §7).
   */
  readonly control?:
    | { readonly label: string; readonly isOn: boolean; readonly onSwitch: (isOn: boolean) => void }
    | undefined;
  /** What ⋮ opens, "Options for ‹name›"; no ⋮ where undefined, as on your own row. */
  readonly options?: { readonly label: string; readonly onOpen: () => void } | undefined;
}

/**
 * Where it is drawn: "page", the session's pop-up on a desktop and its sheet on a phone, the same
 * panel laid out by the width it is given (D740 §1), each other person's voice slider in their row
 * and Your sound under the people; "player", the player's panel, whose overlay's 🔈 holds each
 * person's volume (D440 §2), so no slider, and the panel's place over the film holding the sound.
 */
export type PanelLayout = "page" | "player";

/**
 * The Watch Together session's panel, the one view of it for the desktop's pop-up, the phone's sheet
 * and the player's panel (D740 §1, its slice 6): what plays, the people, a row each, its chip lit
 * while that person talks (D745 §2), on the page each other person's voice slider beside them, ⋮ for
 * what is done with them where the role may; Invite someone where the role may; Your sound, Talk
 * and the film's volume; then, apart, End session for everyone or Leave. It holds no state: what it
 * shows and what each press does are given.
 */
export function SessionPanel(props: {
  readonly layout: PanelLayout;
  /** What plays and the way back to it, or a guest's word of whose session it is. */
  readonly lead: ReactNode;
  readonly people: readonly PanelPerson[];
  /** Said where people has no one but you: "No one is invited yet." */
  readonly nobody?: string | undefined;
  /** The voice each row's slider sets; no sliders where undefined or in the player. */
  readonly voice: VoiceInUse | undefined;
  /** Invite someone, where the role may; not offered where undefined. */
  readonly onInvite?: (() => void) | undefined;
  /** Your sound: Talk, then the film's volume; over the film, the panel's place, which holds them. */
  readonly sound: ReactNode;
  /** End session for everyone, or Leave, apart from the rest so it is never pressed for another. */
  readonly end: ReactNode;
  /** What opens over the panel or is said under it: the people's dialogs, a problem. */
  readonly children?: ReactNode;
}): JSX.Element {
  const { t } = useTranslation();
  const voice = props.layout === "page" ? props.voice : undefined;
  const hasSliders =
    voice !== undefined && props.people.some((person) => person.voiceOf !== undefined);
  return (
    <div className="session-panel" data-layout={props.layout}>
      {props.lead}
      <section className="session-panel__part" aria-label={t("watchTogether.people")}>
        <h3 className="session-panel__heading">{t("watchTogether.people")}</h3>
        {props.layout === "player" ? (
          <p className="session-panel__hint">{t("watchTogether.panel.playsForEveryone")}</p>
        ) : null}
        {hasSliders ? (
          <p className="session-panel__hint">{t("watchTogether.panel.slidersHint")}</p>
        ) : null}
        <ul className="session-panel__people">
          {props.people.map((person) => (
            <PanelRow key={person.key} person={person} voice={voice} />
          ))}
        </ul>
        {props.nobody === undefined ? null : <p>{props.nobody}</p>}
        {props.onInvite === undefined ? null : (
          <button type="button" className="session-panel__invite" onClick={props.onInvite}>
            {t("watchTogether.makeLinkHeading")}
          </button>
        )}
      </section>
      {props.sound === null || props.sound === undefined ? null : (
        <section className="session-panel__part" aria-label={t("watchTogether.panel.yourSound")}>
          <h3 className="session-panel__heading">{t("watchTogether.panel.yourSound")}</h3>
          {props.sound}
        </section>
      )}
      {props.children}
      <div className="session-panel__end">{props.end}</div>
    </div>
  );
}

/**
 * One person's row: their chip and name, what more is said of them, "Poor connection" where it is
 * (D740 §10), their voice's slider, a guest's Can control switch for the host, and ⋮.
 */
function PanelRow(props: {
  readonly person: PanelPerson;
  readonly voice: VoiceInUse | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const { person, voice } = props;
  return (
    <li className="session-panel__person">
      <PersonRow
        chip={
          <PersonChip
            letters={person.letters}
            joinOrder={person.joinOrder}
            isTalking={person.isTalking}
            isInvited={person.isInvited}
            isLinkPoor={person.isLinkPoor}
          />
        }
        detail={
          person.isLinkPoor === true
            ? t("together.link.poorDetail", { detail: person.detail })
            : person.detail
        }
      >
        {person.name}
      </PersonRow>
      {voice === undefined || person.voiceOf === undefined ? null : (
        <span className="session-panel__voice">
          <PersonVoiceRange
            voice={voice.voice}
            snapshot={voice.snapshot}
            tap={voice.tap}
            memberId={person.voiceOf.memberId}
            label={person.voiceOf.label}
          />
        </span>
      )}
      {person.control === undefined ? null : (
        <span className="session-panel__control">
          <Switch
            label={person.control.label}
            isOn={person.control.isOn}
            onSwitch={person.control.onSwitch}
          />
        </span>
      )}
      {person.options === undefined ? null : (
        <IconButton
          label={person.options.label}
          icon={<MoreIcon />}
          onClick={person.options.onOpen}
        />
      )}
    </li>
  );
}
