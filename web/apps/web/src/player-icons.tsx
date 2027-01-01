// SPDX-License-Identifier: MPL-2.0

import "./player-icons.css";

import { useId, type JSX } from "react";

import { Icon } from "./icon.tsx";
import { castPath } from "./icons.tsx";

/*
 * The player's icons (D369 §1), each drawn by Icon in the colour of where it is, for an IconButton:
 * in place of the text characters ▶, ❚❚, ⤢, ⤡, ×, ⏮, ⏭, 💬, 🔊, ⚙ and ‹, which a television's font
 * may lack (D407).
 */

/** Play: a triangle pointing on; className sizes it where it is not a button's (How it plays). */
export function PlayIcon(props: { readonly className?: string }): JSX.Element {
  return (
    <Icon className={props.className ?? "player-icons__icon"}>
      <path d="M8 4.5v15l12-7.5z" />
    </Icon>
  );
}

/** Pause: two bars. */
export function PauseIcon(): JSX.Element {
  return (
    <Icon className="player-icons__icon">
      <path d="M6 4.5h4v15H6zm8 0h4v15h-4z" />
    </Icon>
  );
}

/** Full screen: four corners pointing out. */
export function FullScreenIcon(): JSX.Element {
  return (
    <Icon className="player-icons__icon">
      <path d="M3 3h7v2.5H5.5V10H3zm11 0h7v7h-2.5V5.5H14zM3 14h2.5v4.5H10V21H3zm15.5 0H21v7h-7v-2.5h4.5z" />
    </Icon>
  );
}

/** Leave full screen: four corners pointing in. */
export function LeaveFullScreenIcon(): JSX.Element {
  return (
    <Icon className="player-icons__icon">
      <path d="M7.5 3H10v7H3V7.5h4.5zM14 3h2.5v4.5H21V10h-7zM3 14h7v7H7.5v-4.5H3zm11 0h7v2.5h-4.5V21H14z" />
    </Icon>
  );
}

/** Close: a cross. */
export function CloseIcon(): JSX.Element {
  return (
    <Icon className="player-icons__icon">
      <path d="M5.6 4.2 12 10.6l6.4-6.4 1.4 1.4-6.4 6.4 6.4 6.4-1.4 1.4-6.4-6.4-6.4 6.4-1.4-1.4 6.4-6.4-6.4-6.4z" />
    </Icon>
  );
}

/** Back a step: an arrow turning back round a circle. */
export function SeekBackIcon(): JSX.Element {
  return (
    <Icon className="player-icons__icon">
      <path d="M11 2v7L6 5.5z" />
      <path
        d="M11 5.5a7.5 7.5 0 1 1-7.5 7.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.25"
        strokeLinecap="round"
      />
    </Icon>
  );
}

/** Forward a step: an arrow turning on round a circle. */
export function SeekForwardIcon(): JSX.Element {
  return (
    <Icon className="player-icons__icon">
      <path d="M13 2v7l5-3.5z" />
      <path
        d="M13 5.5a7.5 7.5 0 1 0 7.5 7.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.25"
        strokeLinecap="round"
      />
    </Icon>
  );
}

/** Sound on: a speaker and its waves. */
export function SoundIcon(): JSX.Element {
  return (
    <Icon className="player-icons__icon">
      <path d="M3 9h4l5-4.5v15L7 15H3z" />
      <path
        d="M15.5 8.5a5 5 0 0 1 0 7M18 5.5a9 9 0 0 1 0 13"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </Icon>
  );
}

/** The cast remote's Volume down (D548 §11): a speaker with one wave, two being the Sound menu's. */
export function VolumeDownIcon(): JSX.Element {
  return (
    <Icon className="player-icons__icon">
      <path d="M3 9h4l5-4.5v15L7 15H3z" />
      <path
        d="M15.5 8.5a5 5 0 0 1 0 7"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </Icon>
  );
}

/** The cast remote's Volume up (D548 §11): a speaker with three waves. */
export function VolumeUpIcon(): JSX.Element {
  return (
    <Icon className="player-icons__icon">
      <path d="M2 9h3.5l4.5-4.5v15L5.5 15H2z" />
      <path
        d="M13 9.5a3.5 3.5 0 0 1 0 5M15.75 7a7 7 0 0 1 0 10M18.5 4.5a10.5 10.5 0 0 1 0 15"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </Icon>
  );
}

/** Sound off: a speaker and a cross. */
export function MutedIcon(): JSX.Element {
  return (
    <Icon className="player-icons__icon">
      <path d="M3 9h4l5-4.5v15L7 15H3z" />
      <path
        d="m15.5 9 5.5 6m0-6-5.5 6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </Icon>
  );
}

/** The previous film: a bar and a triangle pointing back to it. */
export function PreviousIcon(): JSX.Element {
  return (
    <Icon className="player-icons__icon">
      <path d="M5 5h2.5v14H5zm3.5 7L19 4.5v15z" />
    </Icon>
  );
}

/** The next film: a triangle pointing on to a bar. */
export function NextIcon(): JSX.Element {
  return (
    <Icon className="player-icons__icon">
      <path d="M16.5 5H19v14h-2.5zM5 4.5 15.5 12 5 19.5z" />
    </Icon>
  );
}

/**
 * Audio & subtitles: a speech bubble, its point down to the left, two centred lines cut out of it
 * (the owner, 2027-01-01, design A2b: easier to know than the screen with lines of words it replaced).
 * The point is a path of its own: it overlaps the oval, and evenodd in one path would cut a hole
 * where they meet.
 */
export function SubtitlesIcon(): JSX.Element {
  return (
    <Icon className="player-icons__icon">
      <path
        fillRule="evenodd"
        d="M12 2a10 8 0 1 1 0 16 10 8 0 1 1 0-16zM6.5 6.5v2h11v-2zm2.5 4.5v2h6v-2z"
      />
      <path d="M4.2 13.9 4.8 22.4 10.7 17.3z" />
    </Icon>
  );
}

/** Audio: a note of music. */
export function AudioIcon(): JSX.Element {
  return (
    <Icon className="player-icons__icon">
      <path d="M11 3h8v4h-6v10.5a3.5 3.5 0 1 1-2-3.16z" />
    </Icon>
  );
}

/** Settings: a gear of eight teeth around a hole (D418 §4). */
export function SettingsIcon(): JSX.Element {
  return (
    <Icon className="player-icons__icon">
      <path
        fillRule="evenodd"
        d="M9.4 5.1 9.8 2.2 14.2 2.2 14.6 5.1 15.1 5.3 17.4 3.6 20.4 6.6 18.7 8.9 18.9 9.4 21.8 9.8 21.8 14.2 18.9 14.6 18.7 15.1 20.4 17.4 17.4 20.4 15.1 18.7 14.6 18.9 14.2 21.8 9.8 21.8 9.4 18.9 8.9 18.7 6.6 20.4 3.6 17.4 5.3 15.1 5.1 14.6 2.2 14.2 2.2 9.8 5.1 9.4 5.3 8.9 3.6 6.6 6.6 3.6 8.9 5.3z M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7z"
      />
    </Icon>
  );
}

/** Back: a chevron pointing back. */
export function BackIcon(): JSX.Element {
  return (
    <Icon className="player-icons__icon">
      <path
        d="M15 4.5 7.5 12l7.5 7.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Icon>
  );
}

/**
 * End the cast (D803): the Cast icon (castPath) struck through from its top left to its bottom right,
 * the icon cut back either side of the stroke so the line stands clear of the screen and its waves,
 * as sound off and the other struck-through icons people know. The cut is a clip, the band either side
 * of the stroke left out, so the icon paints nothing but the text colour (icon.test.tsx); the clip's
 * id is the icon's own, as one page may draw two.
 */
export function EndCastIcon(): JSX.Element {
  const clipId = `end-cast-${useId().replace(/[^\w-]/g, "")}`;
  const stroke = "M110-850 850-110";
  return (
    <Icon className="player-icons__icon" viewBox="0 -960 960 960">
      <clipPath id={clipId}>
        <path d="M141-960H960V-141ZM0-819V0H819Z" />
      </clipPath>
      <path d={castPath} clipPath={`url(#${clipId})`} />
      <path d={stroke} fill="none" stroke="currentColor" strokeWidth="80" strokeLinecap="round" />
    </Icon>
  );
}

/** The connection: rising signal bars, sized by className (How it plays). */
export function ConnectionIcon(props: { readonly className: string }): JSX.Element {
  return (
    <Icon className={props.className}>
      <path d="M3 17h3v4H3zm5-4h3v8H8zm5-4h3v12h-3zm5-5h3v17h-3z" />
    </Icon>
  );
}
