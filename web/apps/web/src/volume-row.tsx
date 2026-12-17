// SPDX-License-Identifier: MPL-2.0

import "./volume-row.css";
import "./play-words.ts";

import { useRef, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { VolumeButtonsNote } from "./film-volume-slider.tsx";
import { FilmStripIcon } from "./icons.tsx";
import { lettersOf, PersonChip, personColourOf } from "./person-chip.tsx";
import { useSliderFocusHeard } from "./volume-slider-focus.ts";
import { stepSound } from "./volume-step.ts";
import type { PlayerSound } from "./playback-target.ts";
import { SoundControls } from "./player-controls.tsx";
import type { OneControl } from "./popover-closing.ts";
import {
  partnerGainAfter,
  partnerGainOf,
  peopleOf,
  PersonVoiceRange,
  type VoicePerson,
} from "./together-voice.tsx";
import {
  useNamesShown,
  useSessionState,
  type SessionPerson,
  type SessionState,
} from "./together-state.ts";
import type { VoiceInUse } from "./use-voice.ts";

/** memberId as the session's one store has them; undefined where it has not. */
function sessionPersonOf(
  session: SessionState | undefined,
  memberId: number,
): SessionPerson | undefined {
  return session?.people.find((each) => each.memberId === memberId);
}

/** 🔈's row as the overlay's menu holds it: which slider has focus, and what Up, Down, Left and Right do. */
export interface VolumeRowState {
  /** Where in the row focus is: 0 the film's slider, then each person's in the roster's order. */
  readonly focusedAt: number;
  readonly setFocusedAt: (at: number) => void;
  readonly people: readonly VoicePerson[];
  /** Up and Down step the focused slider; Left and Right move along the row (Popover's OneControl). */
  readonly oneControl: OneControl;
}

/**
 * 🔈's row of sliders (D440 §2): the film's, then one per other person in the Watch Together
 * session, voice given, focus on the film's as it opens. Up and Down step the focused slider, the
 * film's by the volume's step as + and − do, a person's by the same step over their voice's span;
 * Left and Right move focus along the row, and, past its end, close it, as they close a pop-up of
 * one control.
 */
export function useVolumeRow(sound: PlayerSound, voice: VoiceInUse | undefined): VolumeRowState {
  const [focusedAt, setFocusedAt] = useState(0);
  const people = voice === undefined ? [] : peopleOf(voice.snapshot);
  // People gone from the row: focus is on a slider still in it.
  const at = Math.min(focusedAt, people.length);
  const focusedPerson = people[at - 1];
  const step = (direction: -1 | 1): void => {
    if (focusedPerson === undefined || voice === undefined) {
      stepSound(sound, direction);
      return;
    }
    const gain = partnerGainOf(voice.snapshot, focusedPerson.memberId);
    voice.voice.setPartnerGain(focusedPerson.memberId, partnerGainAfter(gain, direction));
  };
  return {
    focusedAt: at,
    setFocusedAt,
    people,
    oneControl: {
      up: () => {
        step(1);
      },
      down: () => {
        step(-1);
      },
      across: (direction) => {
        const next = at + direction;
        if (next < 0 || next > people.length) {
          return false;
        }
        setFocusedAt(next);
        return true;
      },
    },
  };
}

/**
 * The row of sliders 🔈 opens (D440 §2): the film's, marked by a film icon where a person's follows, mute under it, upright
 * as before (SoundControls), or, where the page cannot set the film's volume, the word that the
 * phone's buttons do; then each other person's in the session, upright, carrying their colour and
 * their first letter (two where first letters collide), the focused one their full name above it.
 * A finger or a mouse drags each slider. The browser's focus stays on the film's mute, where it
 * opened: the row marks the slider Up and Down move (data-focused), as the one control it is.
 */
export function VolumeRow(props: {
  readonly sound: PlayerSound;
  readonly voice: VoiceInUse | undefined;
  readonly row: VolumeRowState;
  /** What the film's mark says of its slider, where not the film's volume here (FilmSlider). */
  readonly filmTitle?: string | undefined;
}): JSX.Element {
  const { sound, voice, row } = props;
  const session = useSessionState(voice?.credential);
  const letters = lettersOf(row.people.map((person) => person.name));
  return (
    <div className="volume-row">
      <FilmSlider
        sound={sound}
        title={props.filmTitle}
        isMarked={voice !== undefined && row.people.length > 0}
        isFocused={row.focusedAt === 0}
        isFocusable={false}
      />
      {voice === undefined
        ? null
        : row.people.map((person, index) => (
            <PersonSlider
              key={person.memberId}
              voice={voice}
              person={person}
              letters={letters[index] ?? "?"}
              inSession={sessionPersonOf(session, person.memberId)}
              isFocused={row.focusedAt === index + 1}
              isFocusable={false}
            />
          ))}
    </div>
  );
}

/**
 * The slider row on a Watch Together guest's page while it casts the group's film (D440 §5): each
 * other person's in the session, as 🔈's row draws them (VolumeRow). The cast's own remote has the
 * overlay's 🔈 instead, the film's level on the receiver first (D444). Not a pop-up but part of the
 * page, so each slider takes the browser's focus as any control does, a finger or a mouse dragging
 * it; the one focused shows the person's name above it. Nothing where the session has no voices.
 */
export function RemoteVolumeRow(props: {
  readonly voice: VoiceInUse | undefined;
}): JSX.Element | null {
  const { voice } = props;
  const [focusedId, setFocusedId] = useState<number | undefined>(undefined);
  const people = voice === undefined ? [] : peopleOf(voice.snapshot);
  const session = useSessionState(voice?.credential);
  if (people.length === 0) {
    return null;
  }
  const letters = lettersOf(people.map((person) => person.name));
  return (
    <div className="volume-row volume-row--on-the-page">
      {voice === undefined
        ? null
        : people.map((person, index) => (
            <PersonSlider
              key={person.memberId}
              voice={voice}
              person={person}
              letters={letters[index] ?? "?"}
              inSession={sessionPersonOf(session, person.memberId)}
              isFocused={focusedId === person.memberId}
              isFocusable
              onFocusChange={(isFocused) => {
                setFocusedId((now) => {
                  if (isFocused) {
                    return person.memberId;
                  }
                  return now === person.memberId ? undefined : now;
                });
              }}
            />
          ))}
    </div>
  );
}

/**
 * The film's slider in a row, marked by a film icon where another's slider is beside it (the owner,
 * 2026-11-23: no icon "for the kind of volume if there's only one"), mute under it, upright (SoundControls), or,
 * where the page cannot set the film's volume, the word that the phone's buttons do. Focusable where
 * the row is part of a page; over the film, the row marks it focused instead. Its mark says what it
 * sets (title): the film's volume, or, on the cast's remote, the film's level on the receiver under
 * the TV's own (D440 §5, D444).
 */
function FilmSlider(props: {
  readonly sound: PlayerSound;
  readonly title?: string | undefined;
  /** Whether its film mark is drawn: only beside another's slider, which it tells it from. */
  readonly isMarked: boolean;
  readonly isFocused: boolean;
  readonly isFocusable: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const { sound } = props;
  return (
    <div
      className="volume-row__slider volume-row__film"
      data-volume-slider=""
      data-focused={props.isFocused ? "" : undefined}
    >
      {props.isMarked ? (
        <span className="volume-row__mark" title={props.title ?? t("playerControls.filmVolume")}>
          <FilmStripIcon />
        </span>
      ) : null}
      <SoundControls
        sound={sound}
        isOverVideo={false}
        isUpright
        isRangeFocusable={props.isFocusable}
      />
      {sound.canSetVolume ? null : <VolumeButtonsNote />}
    </div>
  );
}

/**
 * A person's slider in a row: their name above it while focused, their chip under it (PersonChip),
 * its track and focus ring in their colour.
 * Where isFocusable, its slider takes the browser's focus, told onFocusChange.
 */
function PersonSlider(props: {
  readonly voice: VoiceInUse;
  readonly person: VoicePerson;
  readonly letters: string;
  /**
   * Them as the session's one store has them: their place in its join order, which gives their
   * colour (D740 §2), and whether they talk, which rings their chip (D742 §1).
   */
  readonly inSession: SessionPerson | undefined;
  readonly isFocused: boolean;
  readonly isFocusable: boolean;
  readonly onFocusChange?: ((isFocused: boolean) => void) | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const { voice, person, onFocusChange } = props;
  const joinOrder = props.inSession?.joinOrder;
  const name = useNamesShown(t, voice.credential)(person);
  const label = t("together.voice.personVolume", { name });
  const sliderRef = useRef<HTMLDivElement>(null);
  useSliderFocusHeard(sliderRef, onFocusChange);
  return (
    <div
      ref={sliderRef}
      className="volume-row__slider volume-row__person"
      data-volume-slider=""
      data-colour={joinOrder === undefined ? undefined : personColourOf(joinOrder)}
      data-focused={props.isFocused ? "" : undefined}
    >
      <span className="volume-row__name" aria-hidden="true">
        {props.isFocused ? name : ""}
      </span>
      <PersonVoiceRange
        voice={voice.voice}
        snapshot={voice.snapshot}
        tap={voice.tap}
        memberId={person.memberId}
        label={label}
        isUpright
        isFocusable={props.isFocusable}
      />
      <span className="volume-row__mark volume-row__letters" aria-hidden="true">
        <PersonChip
          letters={props.letters}
          joinOrder={joinOrder}
          isTalking={props.inSession?.isTalking}
        />
      </span>
    </div>
  );
}
