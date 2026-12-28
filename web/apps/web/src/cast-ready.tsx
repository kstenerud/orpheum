// SPDX-License-Identifier: MPL-2.0

import "./cast.css";
import "./play-words.ts";
import "./cast-words.ts";

import type { CastToReceive } from "@orpheum/sdk/live-messages";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { ControlledMode } from "./cast-receiver.tsx";
import { toggleReadyFullScreen } from "./cast-receiver-screen.ts";
import { useEndsAsTheCastDoes } from "./cast-receiver-session.ts";
import { useCastStateTold } from "./cast-state-told.ts";
import { arrivalMark } from "./focus-navigation.ts";
import { IconButton } from "./icon-button.tsx";
import { Link } from "./link.tsx";
import { FullScreenIcon, LeaveFullScreenIcon } from "./player-icons.tsx";
import { useToken } from "./services.ts";
import { StopCastingHere } from "./stop-casting-here.tsx";
import { FollowsTheGroupHere } from "./play-group.tsx";
import { useTogether } from "./use-together.ts";
import { useWarmsPlay } from "./warm-play.ts";
import { useLive } from "./page-live.ts";
import { useCastReceived } from "./session-store.ts";
import { useIsFullScreen } from "./full-screen.ts";

/**
 * A cast's receiver between videos (D364 §5): full screen, "Ready, controlled from ‹Device›", so the
 * next video the person plays starts full screen and with sound, with no press here. Its ⤢ leaves
 * full screen and goes back into it, as the player's does while a film plays, and leaving full
 * screen, by ⤢, Back or Escape, ends nothing (D445; ControlledMode): Stop casting here, at its top,
 * or the device that cast ends the cast (D446 §1), which goes to this device's home page, as every
 * end does (D384 §1). A guest's cast,
 * handed their part in the Watch Together session they are in, follows that session's film here, just
 * another follower, as the guest's own device did (D371 §4). Without a cast waiting ready, as a page
 * loaded again before it is handed its cast again, it says so.
 */
export function CastReady(): JSX.Element {
  const { t } = useTranslation();
  const receiving = useCastReceived();
  if (receiving?.fileId !== 0) {
    return (
      <section className="cast-ready-none">
        <p>{t("cast.notReceiving")}</p>
        <Link to={{ screen: "home" }}>{t("cast.toHome")}</Link>
      </section>
    );
  }
  return <ReadyFor key={receiving.castId} cast={receiving} />;
}

/** The ready page of one cast, which hears how the cast ends from its session. */
function ReadyFor(props: { readonly cast: CastToReceive }): JSX.Element {
  const { t } = useTranslation();
  const token = useToken();
  const { leaveReceiving } = useLive();
  const { cast } = props;
  useWarmsPlay(); // the next video plays here: its Play page's code is ready for it
  const { connection, snapshot } = useTogether({
    credential: cast.membershipCredential,
    sessionToken: token,
    role: "panel", // it plays nothing; it hears the cast's end
  });
  // Taken, it runs with nothing on, which its remote shows as Ready on it (D555 §4): the page's one
  // connection would else say again, at each connection, the waitingForOK its press said.
  useCastStateTold(connection, "running");
  // The cast's end goes home, however it ends (D384 §1).
  useEndsAsTheCastDoes(
    snapshot?.status === "ended" ? snapshot.endReason : undefined,
    leaveReceiving,
  );
  const { togetherCredential } = cast;
  return (
    <div className="cast-ready">
      <StopCastingHere />
      {togetherCredential !== undefined && cast.isTogetherFollower === true ? (
        <FollowsTheGroupHere credential={togetherCredential} />
      ) : (
        <p className="cast-ready__line">{t("cast.ready", { name: cast.fromDeviceName })}</p>
      )}
      <ControlledMode />
      <ReadyFullScreen />
    </div>
  );
}

/**
 * The ready page's ⤢: in full screen it leaves, as the page's own asking; out of it, it puts the
 * page back, which the next video's player keeps (askPageFullScreen, D364 §3, §5). A receiver with
 * nothing playing could leave full screen only by Escape, which ended its cast (the owner,
 * 2026-11-07). Focus arrives on it, never on Stop casting here above (D446 §3).
 */
function ReadyFullScreen(): JSX.Element {
  const { t } = useTranslation();
  const isFullScreen = useIsFullScreen();
  return (
    <div className="cast-ready__full-screen" {...arrivalMark}>
      <IconButton
        isOverVideo
        label={isFullScreen ? t("playerControls.leaveFullScreen") : t("playerControls.fullScreen")}
        icon={isFullScreen ? <LeaveFullScreenIcon /> : <FullScreenIcon />}
        onClick={() => {
          toggleReadyFullScreen(isFullScreen);
        }}
      />
    </div>
  );
}
