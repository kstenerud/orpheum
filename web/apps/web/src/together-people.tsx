// SPDX-License-Identifier: MPL-2.0

import type { RosterMember } from "@orpheum/sdk";
import type { TFunction } from "i18next";
import { useId, useState, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Checkbox } from "./checkbox.tsx";
import { ConfirmButton } from "./confirm-button.tsx";
import { useDeviceForm } from "./device-on-root.ts";
import { TextField } from "./field.tsx";
import { missingText, useFormFields } from "./form-fields.ts";
import { submitWith } from "./form-row.tsx";
import { DialogClose, ModalDialog } from "./modal-dialog.tsx";
import { minutesSince, useNowMs } from "./minutes-since.ts";
import { lettersOf } from "./person-chip.tsx";
import { SessionPanel, type PanelLayout, type PanelPerson } from "./session-panel.tsx";
import { StatusNote } from "./status-note.tsx";
import { useHostRequests, type HostRequests } from "./together-hosting.ts";
import type { Issued, Rights } from "./together-inviting.ts";
import { SubmitButton } from "./submit-button.tsx";
import type { SessionDetails } from "./hosted-details.ts";
import { rosterNamesShown, type SessionState } from "./together-state.ts";
import type { VoiceInUse } from "./use-voice.ts";

/** A member as the session's details list them. */
type SessionMember = NonNullable<SessionDetails["members"]>[number];

/** A session link as the host's view lists it. */
type SessionLink = NonNullable<SessionDetails["links"]>[number];

/** What rights give, in a few words for the host's list of people. */
function rightsText(t: (key: string) => string, rights: Rights): string {
  const playback = playbackRightsText(t, rights);
  if (rights.canNext !== true) {
    return playback ?? t("watchTogether.rights.none");
  }
  const next = t("watchTogether.rights.next");
  return playback === undefined ? next : `${playback}; ${next}`;
}

/** What rights give over the film playing, in a few words; undefined where they give nothing. */
function playbackRightsText(t: (key: string) => string, rights: Rights): string | undefined {
  if (rights.canPlayPause && rights.canSeek) {
    return t("watchTogether.rights.both");
  }
  if (rights.canPlayPause) {
    return t("watchTogether.rights.playPause");
  }
  return rights.canSeek ? t("watchTogether.rights.seek") : undefined;
}

/**
 * A dialog over the session's controls (D281 §5): what is done to one person, a link made or one to
 * pass on, opened from the list and gone once done, or on a press outside it. Its heading stays at
 * its top and its foot at its bottom while its body scrolls (D538 §2): Done, where it is not told
 * another foot, and no cross. One opened from the session's dialog replaces it (D538 §5).
 */
function ActionDialog(props: {
  readonly heading: string;
  readonly onClose: () => void;
  /** Its foot's buttons, the main one last; Done where undefined. */
  readonly footer?: ReactNode;
  /** Said under the foot's buttons, of what pressing them does. */
  readonly footNote?: ReactNode;
  /** Whether it is drawn wide, for what lies side by side in it. */
  readonly isWide?: boolean;
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <ModalDialog
      label={props.heading}
      heading={props.heading}
      isWide={props.isWide === true}
      onClose={props.onClose}
      footer={props.footer ?? <DialogClose onClose={props.onClose} />}
      footNote={props.footNote}
    >
      <div className="watch-together__dialog">{props.children}</div>
    </ModalDialog>
  );
}

/** What rights let a guest do, as the invite's folded rights say it: "play and pause". */
function canDoText(t: (key: string) => string, rights: Rights): string[] {
  const can = [
    rights.canPlayPause ? t("watchTogether.canDo.playPause") : undefined,
    rights.canSeek ? t("watchTogether.canDo.seek") : undefined,
    rights.canNext === true ? t("watchTogether.canDo.next") : undefined,
  ].filter((each) => each !== undefined);
  return can.length === 0 ? [t("watchTogether.canDo.none")] : can;
}

/**
 * Invite someone (D740's slice 5): who the link is for, the one field, and what they may do, folded
 * under a line saying it; Cancel and Make link at its foot. Making it starts the session where none
 * is on, and the dialog says so (willStartSession); a failure keeps it open and says why. Once
 * made, the link to pass on replaces it.
 */
export function MakeLinkDialog(props: {
  /** What a new link gives at first, what the host's last gave (D740 §3); undefined, the server's. */
  readonly nextRights: Rights | undefined;
  readonly willStartSession: boolean;
  readonly isBusy: boolean;
  readonly problem: string | undefined;
  readonly onMake: (hostNote: string, rights: Rights | undefined) => void;
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const formId = useId();
  // A television's 540 rows hold the field and the rights side by side, not one under another
  // (D740's slice 12, board 46).
  const isOnTelevision = useDeviceForm() === "television";
  return (
    <ActionDialog
      heading={t("watchTogether.inviteHeading")}
      onClose={props.onClose}
      isWide={isOnTelevision}
      footer={
        <>
          <button type="button" onClick={props.onClose}>
            {t("dialog.cancel")}
          </button>
          <SubmitButton label={t("watchTogether.makeLink")} isBusy={props.isBusy} form={formId} />
        </>
      }
      // Under the buttons it speaks of, as the boards' FlowInvite places it.
      footNote={props.willStartSession ? t("watchTogether.startsTheSession") : undefined}
    >
      <MakeLink formId={formId} nextRights={props.nextRights} onMake={props.onMake} />
      {props.problem === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: props.problem }} />
      )}
    </ActionDialog>
  );
}

/**
 * Making one person's link: the host's note of who it is for, which only the host sees, and what
 * they may do to playback, starting with what the last link gave (D740 §3), folded under a line
 * saying it; sent by the button of formId at its dialog's foot (MakeLinkDialog).
 */
function MakeLink(props: {
  readonly formId: string;
  readonly nextRights: Rights | undefined;
  readonly onMake: (hostNote: string, rights: Rights | undefined) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const [hostNote, setHostNote] = useState("");
  // What the host chose, else what the next link starts with: known once /me is read, which may
  // be after the invite is drawn.
  const [chosenRights, setChosenRights] = useState<Rights | undefined>(undefined);
  const rights = chosenRights ?? props.nextRights;
  const fields = useFormFields(undefined, []);
  return (
    <form
      id={props.formId}
      className="watch-together__make-link"
      noValidate
      onSubmit={submitWith(() => {
        if (
          fields.check([
            ["hostNote", missingText(t, t("watchTogether.whoForName"), hostNote.trim())],
          ])
        ) {
          props.onMake(hostNote, rights);
        }
      })}
    >
      <TextField
        {...fields.fieldOf("hostNote")}
        label={t("watchTogether.whoFor")}
        hint={t("watchTogether.noteHint")}
        maxLength={200}
        value={hostNote}
        onChange={fields.editing("hostNote", setHostNote)}
      />
      {rights === undefined ? null : (
        <details className="watch-together__rights">
          <summary>{t("watchTogether.whatTheyCanDo", { rights: canDoText(t, rights) })}</summary>
          <RightBox
            rights={rights}
            right="canPlayPause"
            label={t("watchTogether.mayPlayPause")}
            onChange={setChosenRights}
          />
          <RightBox
            rights={rights}
            right="canSeek"
            label={t("watchTogether.maySeek")}
            onChange={setChosenRights}
          />
          <RightBox
            rights={rights}
            right="canNext"
            label={t("watchTogether.mayNext")}
            onChange={setChosenRights}
          />
        </details>
      )}
    </form>
  );
}

/** The box of one right a link gives, on or off. */
function RightBox(props: {
  readonly rights: Rights;
  readonly right: "canPlayPause" | "canSeek" | "canNext";
  readonly label: string;
  readonly onChange: (rights: Rights) => void;
}): JSX.Element {
  return (
    <Checkbox
      label={props.label}
      isChecked={props.rights[props.right] === true}
      onChange={(isChecked) => {
        props.onChange({ ...props.rights, [props.right]: isChecked });
      }}
    />
  );
}

/** What the people's list and its dialogs act with: the session, and how a change is sent and told. */
interface PeopleActions {
  readonly sessionId: number;
  readonly run: (request: (idempotencyKey: string) => Promise<void>) => void;
  readonly onChanged: () => void;
  /** Told a link to pass on: shown again (D267 §5), or new, which takes its member's place once used. */
  readonly onIssued: (issued: Issued) => void;
}

/** Sends request, then has the session read again. */
function sendThenReload(
  actions: PeopleActions,
  request: (idempotencyKey: string) => Promise<void>,
): void {
  actions.run(async (idempotencyKey) => {
    await request(idempotencyKey);
    actions.onChanged();
  });
}

/**
 * Gives member a new link for their place: someone moving to another device, not signed in, comes
 * back by one. They stay in until it is used; whoever joins by it then takes their place, with its
 * note and rights, and the devices they came in on are cut off (D311 §5, D312 §3; the owner,
 * 2026-10-19). Returns the link to pass on.
 */
async function relink(
  requests: HostRequests,
  member: SessionMember & { readonly sessionId: number },
  idempotencyKey: string,
): Promise<Issued> {
  const made = await requests.relink(
    { sessionId: member.sessionId, memberId: member.id },
    idempotencyKey,
  );
  return {
    note: member.hostNote ?? member.name,
    secret: made.secret,
    link: made.link,
    expiresAt: made.expiresAt,
  };
}

/** A new link for a member's place, which takes it over once used (D311 §5, D312 §3). */
function RelinkButton(props: PeopleActions & { readonly member: SessionMember }): JSX.Element {
  const { t } = useTranslation();
  const requests = useHostRequests();
  const { member, sessionId } = props;
  return (
    <button
      type="button"
      onClick={() => {
        props.run(async (idempotencyKey) => {
          props.onIssued(await relink(requests, { ...member, sessionId }, idempotencyKey));
          props.onChanged();
        });
      }}
    >
      {t("watchTogether.relink")}
    </button>
  );
}

/**
 * What the host does with one member, from ⋮ on their row (D281 §5): the link they joined by to
 * show again, which brings them back on the browser that joined (D267 §5), a new link (§4), or
 * removing them. How loud their voice plays is their row's slider (SessionPanel).
 */
function PersonDialog(
  props: PeopleActions & {
    readonly member: SessionMember;
    /** The name the member is shown by (shownName). */
    readonly name: string;
    readonly joinedBy: SessionLink | undefined;
    readonly onClose: () => void;
  },
): JSX.Element {
  const { t } = useTranslation();
  const { eject } = useHostRequests();
  const { member, joinedBy, sessionId } = props;
  return (
    <ActionDialog heading={props.name} onClose={props.onClose}>
      <p>
        {member.hostNote ?? ""}
        {joinedBy === undefined ? null : `, ${rightsText(t, joinedBy.rights)}`}
      </p>
      <p>{t("watchTogether.relinkExplain", { name: props.name })}</p>
      <div className="watch-together__actions">
        {joinedBy === undefined ? null : (
          <button
            type="button"
            onClick={() => {
              props.onIssued({ note: joinedBy.hostNote, secret: joinedBy.secret });
            }}
          >
            {t("watchTogether.showLink")}
          </button>
        )}
        <RelinkButton {...props} />
        <ConfirmButton
          label={t("watchTogether.eject")}
          question={t("watchTogether.ejectQuestion", { name: props.name })}
          consequence={t("watchTogether.ejectConsequence", { name: props.name })}
          confirmLabel={t("watchTogether.ejectConfirm")}
          onConfirm={() => {
            props.onClose();
            sendThenReload(props, (idempotencyKey) =>
              eject({ sessionId, memberId: member.id }, idempotencyKey),
            );
          }}
        />
      </div>
    </ActionDialog>
  );
}

/** What the host does with a link not used yet: show it again, or withdraw it. */
function LinkDialog(
  props: PeopleActions & { readonly link: SessionLink; readonly onClose: () => void },
): JSX.Element {
  const { t } = useTranslation();
  const { withdrawLink } = useHostRequests();
  const { link } = props;
  return (
    <ActionDialog
      heading={t("watchTogether.waitingLink", { note: link.hostNote })}
      onClose={props.onClose}
    >
      <p>{rightsText(t, link.rights)}</p>
      <div className="watch-together__actions">
        <button
          type="button"
          onClick={() => {
            props.onIssued({
              note: link.hostNote,
              secret: link.secret,
              link: link.link,
              expiresAt: link.expiresAt,
            });
          }}
        >
          {t("watchTogether.showLink")}
        </button>
        <ConfirmButton
          label={t("watchTogether.withdraw")}
          question={t("watchTogether.withdrawQuestion")}
          consequence={t("watchTogether.withdrawConsequence")}
          confirmLabel={t("watchTogether.withdrawConfirm")}
          onConfirm={() => {
            props.onClose();
            sendThenReload(props, () => withdrawLink(props.sessionId, link.id));
          }}
        />
      </div>
    </ActionDialog>
  );
}

/** Which row of the people's list has its dialog open. */
type Opened = { readonly memberId: number } | { readonly linkId: number } | undefined;

/**
 * Whether the session's roster has member with no device on the session's page: away, elsewhere in
 * the app or their page closed (D372 §9); false while the roster is not known or does not have them.
 */
function isAway(roster: readonly RosterMember[] | undefined, member: SessionMember): boolean {
  return roster?.find((each) => each.id === member.id)?.devices.length === 0;
}

/** member's place in the session's join order, as the roster gives it; undefined until it does. */
function joinOrderOf(
  roster: readonly RosterMember[] | undefined,
  member: SessionMember,
): number | undefined {
  return roster?.find((each) => each.id === member.id)?.joinOrder;
}

/** What the host's panel is told beside the session's details: as SessionPanel's, but its people. */
export type HostsPanelProps = Omit<PeopleActions, "sessionId"> & {
  readonly details: SessionDetails;
  /** The session's roster as the host's connection knows it; undefined until it does. */
  readonly roster?: readonly RosterMember[] | undefined;
  /** The session as its one store has it: who talks now (D742 §1); undefined until known. */
  readonly session?: SessionState | undefined;
  readonly layout?: PanelLayout | undefined;
  readonly voice?: VoiceInUse | undefined;
  readonly lead?: ReactNode;
  readonly onInvite?: (() => void) | undefined;
  readonly sound?: ReactNode;
  readonly end?: ReactNode;
  readonly children?: ReactNode;
};

/** Whether the session's one store has memberId talking now (D742 §1). */
function isTalkingIn(session: SessionState | undefined, memberId: number): boolean | undefined {
  return session?.people.find((each) => each.memberId === memberId)?.isTalking;
}

/** Whether the session's one store says memberId's connection is poor (D740 §10). */
function isLinkPoorIn(session: SessionState | undefined, memberId: number): boolean | undefined {
  return session?.people.find((each) => each.memberId === memberId)?.isLinkPoor;
}

/** What the rows of the host's panel are made from, beside the panel's own props. */
interface RowsMade {
  readonly t: TFunction;
  /** The page's clock, in Unix ms, which says how long ago a link was made (useNowMs). */
  readonly nowMs: number;
  readonly props: HostsPanelProps;
  /** Each member's name as the host's list shows it (rosterNamesShown). */
  readonly shown: (member: SessionMember) => string;
  readonly open: (opened: Opened) => void;
}

/** Where a member is: "Here · talking", "Away"; with what they may do, in the player's panel. */
function presenceOf(made: RowsMade, member: SessionMember): string {
  const { t, props } = made;
  const presence = isAway(props.roster, member)
    ? t("watchTogether.panel.away")
    : t(
        isTalkingIn(props.session, member.id) === true
          ? "watchTogether.panel.hereTalking"
          : "watchTogether.panel.here",
      );
  const joinedBy = props.details.links?.find((link) => link.usedByMemberId === member.id);
  if (props.layout !== "player" || joinedBy === undefined) {
    return presence;
  }
  return t("watchTogether.panel.withRights", { presence, rights: rightsText(t, joinedBy.rights) });
}

/** The host's own row, first: "You", the host, their chip lit while they talk. */
function hostsRow(made: RowsMade, host: SessionMember, letters: string): PanelPerson {
  return {
    key: `member-${String(host.id)}`,
    name: made.t("watchTogether.panel.you"),
    detail: made.t("watchTogether.panel.host"),
    letters,
    joinOrder: joinOrderOf(made.props.roster, host),
    isTalking: isTalkingIn(made.props.session, host.id),
    isLinkPoor: isLinkPoorIn(made.props.session, host.id),
  };
}

/** A member's row: their name and the host's note, where they are, their voice's slider, and ⋮. */
function membersRow(made: RowsMade, member: SessionMember, letters: string): PanelPerson {
  const { t } = made;
  const name = made.shown(member);
  return {
    key: `member-${String(member.id)}`,
    name: t("watchTogether.member", { name, note: member.hostNote ?? "" }),
    detail: presenceOf(made, member),
    letters,
    joinOrder: joinOrderOf(made.props.roster, member),
    isTalking: isTalkingIn(made.props.session, member.id),
    isLinkPoor: isLinkPoorIn(made.props.session, member.id),
    voiceOf: { memberId: member.id, label: t("together.voice.personVolume", { name }) },
    options: {
      label: t("watchTogether.panel.options", { name }),
      onOpen: () => {
        made.open({ memberId: member.id });
      },
    },
  };
}

/** A waiting link's row's words: not here yet, and how long ago its link was made. */
function madeAgo(made: RowsMade, link: SessionLink): string {
  const minutes = minutesSince(link.createdAt, made.nowMs);
  return minutes === 0
    ? made.t("watchTogether.panel.notHereYetJustMade")
    : made.t("watchTogether.panel.notHereYetMade", { minutes });
}

/** A link not used yet: who it is for, dashed, how long ago it was made (D740), and ⋮. */
function linksRow(made: RowsMade, link: SessionLink, letters: string): PanelPerson {
  const { t } = made;
  return {
    key: `link-${String(link.id)}`,
    name: link.hostNote,
    // The page's list says when it was made, as the boards do; the player's panel, narrower, not.
    detail:
      made.props.layout === "player" ? t("watchTogether.panel.notHereYet") : madeAgo(made, link),
    letters,
    joinOrder: link.joinOrder,
    isInvited: true,
    options: {
      label: t("watchTogether.panel.options", { name: link.hostNote }),
      onOpen: () => {
        made.open({ linkId: link.id });
      },
    },
  };
}

/** The session's people: who joined, the host first, and who a link waits for. */
function peopleIn(details: SessionDetails): {
  readonly host: SessionMember | undefined;
  readonly members: readonly SessionMember[];
  readonly links: readonly SessionLink[];
} {
  const everyMember = details.members ?? [];
  return {
    host: everyMember.find((member) => member.isHost),
    members: everyMember.filter((member) => !member.isHost),
    links: (details.links ?? []).filter((link) => link.usedByMemberId === undefined),
  };
}

/** The panel's rows: you first, then each member, then each link, lettered as one list. */
function rowsOf(made: RowsMade): PanelPerson[] {
  const { host, members, links } = peopleIn(made.props.details);
  const everyone = [...(host === undefined ? [] : [host]), ...members];
  const letters = lettersOf([
    ...everyone.map((member) => member.name),
    ...links.map((link) => link.hostNote),
  ]);
  const lettersAt = (at: number): string => letters[at] ?? "?";
  return [
    ...everyone.map((member, index) =>
      member.isHost
        ? hostsRow(made, member, lettersAt(index))
        : membersRow(made, member, lettersAt(index)),
    ),
    ...links.map((link, index) => linksRow(made, link, lettersAt(everyone.length + index))),
  ];
}

/**
 * The session's panel as its host has it (SessionPanel, D740's slice 6): you, the host, first; each
 * member who joined, their chip lit while they talk (D745 §2), said away while they have no device
 * on the session's page (D372 §9), their voice's slider beside them; each link not used yet, its
 * chip the dashed one of someone not here yet (D740 §2); each with ⋮, which opens its own dialog
 * (D281 §5).
 */
export function HostsSessionPanel(props: HostsPanelProps): JSX.Element {
  const { t } = useTranslation();
  const nowMs = useNowMs();
  const [opened, setOpened] = useState<Opened>(undefined);
  const close = (): void => {
    setOpened(undefined);
  };
  // A link to pass on takes the dialog's place.
  const actions = {
    ...props,
    sessionId: props.details.sessionId,
    onIssued: (issued: Issued) => {
      close();
      props.onIssued(issued);
    },
  };
  const { host, members, links } = peopleIn(props.details);
  // The host's list: the host is this tab's person.
  const shown = rosterNamesShown(t, props.roster ?? [], host?.id);
  const people = rowsOf({ t, nowMs, props, shown, open: setOpened });
  const openMember = members.find((member) => isOpened(opened, { memberId: member.id }));
  const openLink = links.find((link) => isOpened(opened, { linkId: link.id }));
  return (
    <SessionPanel
      layout={props.layout ?? "page"}
      lead={props.lead}
      people={people}
      nobody={links.length === 0 && members.length === 0 ? t("watchTogether.nobody") : undefined}
      voice={props.voice}
      onInvite={props.onInvite}
      sound={props.sound}
      end={props.end}
    >
      {props.children}
      {openMember === undefined ? null : (
        <PersonDialog
          {...actions}
          member={openMember}
          name={shown(openMember)}
          joinedBy={props.details.links?.find((link) => link.usedByMemberId === openMember.id)}
          onClose={close}
        />
      )}
      {openLink === undefined ? null : <LinkDialog {...actions} link={openLink} onClose={close} />}
    </SessionPanel>
  );
}

/** Whether row is the one whose dialog is open. */
function isOpened(opened: Opened, row: NonNullable<Opened>): boolean {
  if (opened === undefined) {
    return false;
  }
  return "memberId" in opened && "memberId" in row
    ? opened.memberId === row.memberId
    : "linkId" in opened && "linkId" in row && opened.linkId === row.linkId;
}
