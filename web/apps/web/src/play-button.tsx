// SPDX-License-Identifier: MPL-2.0

/**
 * The one Play (D740 §1, D755 §3): a link, whose words say what it does now. Where it plays is
 * chosen in the session sheet the bar's pill opens (R31), not here. Drawn as its triangle alone, on a
 * title's page and a series' (PlayIconLink; the owner, 2026-12-20: "Replace the worded play button").
 */

import "./play-words.ts";

import type { JSX } from "react";

import { resumeTheBarsFilm } from "./bar-plays.ts";
import { Link } from "./link.tsx";
import { PlayIcon } from "./player-icons.tsx";

import { usePlayAction, type PlayedFilm } from "./play-button-hooks.ts";

/**
 * The one Play drawn as its triangle alone, between an episode's ⏮ and ⏭ as the bar's is (the owner,
 * 2026-12-20: the words "clutter things up"): a link that plays (actionOf), its words its name for a
 * screen reader and a pointer's hover. The film the bar shows paused plays as it opens (resumeTheBarsFilm).
 */
export function PlayIconLink(props: {
  readonly film: PlayedFilm;
  /** Its name while this film is not on and no screen is picked: "Play", "Play S1 E1". */
  readonly words: string;
}): JSX.Element {
  const action = usePlayAction(props.film, props.words);
  return (
    <Link
      to={action.to}
      className="icon-button title__play-link"
      label={action.name}
      onFollow={() => {
        resumeTheBarsFilm(props.film.fileId);
      }}
    >
      <PlayIcon />
    </Link>
  );
}
