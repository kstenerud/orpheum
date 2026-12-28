// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"net/http"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/core/playback"
	"github.com/kstenerud/orpheum/internal/core/preferences"
	"github.com/kstenerud/orpheum/internal/core/textindex"
	"github.com/kstenerud/orpheum/internal/core/together"
	"github.com/kstenerud/orpheum/internal/core/turn"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// tagTogether groups Watch Together's operations.
const tagTogether = "Watch Together"

// OpenTogetherOutput is the host's session, started now, nothing playing, and a membership
// credential their devices say hello with (D246 §5). It carries the session's details, as GET
// /together/{id} answers them, so the session's page draws them without asking again (D478).
type OpenTogetherOutput struct {
	Body struct {
		SessionID            int64                     `json:"sessionId"`
		MembershipCredential string                    `json:"membershipCredential"`
		Details              TogetherDetailsOutputBody `json:"details"`
		CastAgain            *CastAgainBody            `doc:"Where the session moved here from another of your devices, the cast that device said its browser made, which the move ended: this device is offered to make it again (D871 §8)" json:"castAgain,omitempty" required:"false"` //nolint:lll // one struct tag
		PositionMs           *int64                    `doc:"Where the session moved here, where its film stood at the move, which this device resumes it from (D872 §3)" json:"positionMs,omitempty" required:"false"`                                                                   //nolint:lll // one struct tag
		IsCastFollowing      bool                      `doc:"Where the session moved here, whether a cast of it followed, sent from this device now: else this device plays it (D871 §6, D873 §2)" json:"isCastFollowing,omitempty" required:"false"`                                     //nolint:lll // one struct tag
		IsPaused             bool                      `doc:"Where the session moved here, whether its film stood paused at the move, which this device takes on: paused, it waits paused (D874 §6)" json:"isPaused,omitempty" required:"false"`                                          //nolint:lll // one struct tag
	}
}

// TogetherInput names a session its host acts on.
type TogetherInput struct {
	AuthorizationHeader
	SessionID int64 `minimum:"1" path:"id"`
}

// TogetherHereInput moves a part to the device that asks by the button pressed, which says what
// becomes of each cast (D875 §4, §20), checked against what the device was shown (D875 §5). It may
// name the credential it held the part by before it moved away: that one holds it again, nothing new
// made (D871 §2); none, or a credential the part was not taken from, makes one.
type TogetherHereInput struct {
	TogetherInput
	Body struct {
		HeldCredential string         `doc:"The membership this device held as the part moved away" json:"heldCredential,omitempty" maxLength:"100" required:"false"`                                                                                                                                                                                                 //nolint:lll // one struct tag
		Move           string         `doc:"The button pressed (D875 §4): takeOverCast, the part's cast going on from here, this device's own ending first; moveHere, the film on this screen, every cast of the part's and this device's ending; moveTo, the film where this device casts, the part's casts ending" enum:"takeOverCast,moveHere,moveTo" json:"move"` //nolint:lll // one struct tag
		Shown          *HereShownBody `doc:"What this device was shown as the button was pressed; the move is refused, stale, where that has changed, nothing changed (D875 §5)" json:"shown,omitempty" required:"false"`                                                                                                                                             //nolint:lll // one struct tag
	}
}

// HereShownBody is what a device was shown as its person pressed a move (D875 §5).
type HereShownBody struct {
	FileID   int64 `doc:"The film the part plays" json:"fileId" minimum:"1"`
	CastID   int64 `doc:"The cast the part sends it by; absent for none" json:"castId,omitempty" required:"false"` //nolint:lll // one struct tag
	MyCastID int64 `doc:"The cast this device sends; absent for none" json:"myCastId,omitempty" required:"false"`  //nolint:lll // one struct tag
}

// hereAsk is the move input asks of userID's part in its session, to its device named toDevice,
// with the casts in following that may follow it.
func (input *TogetherHereInput) hereAsk(principal auth.Principal, toDevice string, following []int64) together.HereAsk {
	ask := together.HereAsk{
		SessionID: input.SessionID, UserID: principal.UserID, DeviceID: principal.DeviceID, ToDevice: toDevice,
		Following: following, HeldCredential: input.Body.HeldCredential, Move: input.Body.Move,
	}
	if shown := input.Body.Shown; shown != nil {
		ask.Shown = &together.Shown{FileID: shown.FileID, CastID: shown.CastID, MyCastID: shown.MyCastID}
	}
	return ask
}

// TogetherLinkBody is one person's link, as the host sees it.
type TogetherLinkBody struct {
	ID       int64  `json:"id"`
	HostNote string `doc:"Who it is for; only the host sees it" json:"hostNote"`
	Secret   string `doc:"The link's secret, after # in its address, to pass on again (D267 §5)" json:"secret"`
	Link     string `doc:"The link to pass on, <origin>/t#<secret>, at the origin it was made at: the discovery's client while one had claimed the server, else the page that asked for it, else the server's public name (D776 §1)" json:"link,omitempty"` //nolint:lll // one struct tag
	// UsedByMemberID is the member who joined by it; absent while it waits.
	UsedByMemberID int64 `json:"usedByMemberId,omitempty"`
	// JoinOrder is the place in the session's join order whoever joins by it takes (D742 §2).
	JoinOrder int `doc:"The place in the session's join order whoever joins by it takes, from the link's making: their colour (D742 §2)" json:"joinOrder"` //nolint:lll // one struct tag
	// CreatedAtMs is when it was made, which the host's list says while it waits (D740).
	CreatedAtMs int64 `doc:"Unix milliseconds when it was made" json:"createdAtMs"`
}

// TogetherRightsBody is what a guest may do to playback, each given or withheld by the host once
// they are in, none at every join (D271 §4, D471 §2, R24, D752 §7).
type TogetherRightsBody struct {
	CanPlayPause bool `doc:"Play and pause for everyone" json:"canPlayPause"`
	CanSeek      bool `doc:"Change the position for everyone" json:"canSeek"`
	CanNext      bool `doc:"Put on the next or previous episode for everyone, and see Up next; absent, withheld" json:"canNext" required:"false"` //nolint:lll // one struct tag
}

// TogetherMemberBody is one member, as the host sees them.
type TogetherMemberBody struct {
	ID       int64  `json:"id"`
	Name     string `doc:"The name they chose, which everyone sees" json:"name"`
	HostNote string `doc:"The note of the link they joined by; only the host sees it" json:"hostNote,omitempty"`
	IsHost   bool   `json:"isHost"`
}

// TogetherDetailsOutput is a session as its host sees it: its links and members, with the host's
// notes, and what plays.
type TogetherDetailsOutput struct {
	Body TogetherDetailsOutputBody
}

// TogetherDetailsOutputBody is a session's details, as GET /together/{id} answers them and POST
// /together carries them for the session it opened (D478).
type TogetherDetailsOutputBody struct {
	SessionID int64                `json:"sessionId"`
	Links     []TogetherLinkBody   `json:"links"`
	Members   []TogetherMemberBody `json:"members"`
	FileID    int64                `doc:"What plays; absent while nothing does" json:"fileId,omitempty"`
	// TitleName and DurationMs are what plays, for the remote on the session's page (D364 §15).
	TitleName  string `doc:"The name of what plays; absent while nothing does" json:"titleName,omitempty"`
	DurationMs int64  `doc:"How long what plays lasts, in ms; absent when unknown" json:"durationMs,omitempty"`
}

// TogetherLinkInput makes one person's link, with the host's note of who it is for (D246 §3).
type TogetherLinkInput struct {
	AuthorizationHeader
	PageOrigin
	SessionID int64 `minimum:"1" path:"id"`
	Body      struct {
		HostNote string `doc:"Who it is for: \"Grandma\"; only the host sees it" json:"hostNote" maxLength:"200" minLength:"1"` //nolint:lll // one struct tag
	}
}

// TogetherLinkOutput is the new link: its id, and its secret, which goes after # in the link (D243 §3).
// It admits as often as it is used until the session ends (D867 §4).
type TogetherLinkOutput struct {
	Body struct {
		LinkID    int64  `json:"linkId"`
		Secret    string `json:"secret"`
		Link      string `doc:"The link to pass on, <origin>/t#<secret>, at the origin it was made at: the discovery's client while one had claimed the server, else the page that asked for it, else the server's public name (D776 §1)" json:"link,omitempty"` //nolint:lll // one struct tag
		JoinOrder int    `doc:"The place in the session's join order whoever joins by it takes: their colour (D742 §2)" json:"joinOrder"`                                                                                                                        //nolint:lll // one struct tag
	}
}

// RemoveTogetherLinkInput names a link the host withdraws.
type RemoveTogetherLinkInput struct {
	AuthorizationHeader
	SessionID int64 `minimum:"1" path:"id"`
	LinkID    int64 `minimum:"1" path:"link"`
}

// TogetherMemberInput names a member of a session, for the host: one to remove, or to give a new link.
type TogetherMemberInput struct {
	AuthorizationHeader
	PageOrigin
	SessionID int64 `minimum:"1" path:"id"`
	MemberID  int64 `minimum:"1" path:"member"`
}

// ViewerPlaybackInput starts a viewer's playback of what the session plays now: the membership
// credential in the Authorization header, never in the URL (D154), and how this device plays, as
// POST /playback is told; no viewer is asked how they hear it (D336 §4). The sound's features are
// the viewer's own, sent with each ask, since no device the server knows keeps them for a guest by
// link (D598 §2): the range their sound is made at and the dialogue boost.
type ViewerPlaybackInput struct {
	AuthorizationHeader
	Body struct {
		PlayableFormats   PlayableFormatsBody `json:"playableFormats"`
		SoundRangeMode    string              `doc:"The range the viewer plays sound at: full, or narrowed by light compression or night mode; full where left out (D598 §2)" enum:"full,light,night" json:"soundRangeMode,omitempty" required:"false"` //nolint:lll // one struct tag
		IsDialogueBoostOn bool                `doc:"Whether the viewer plays with the dialogue boost; off where left out (D598 §2)" json:"isDialogueBoostOn,omitempty" required:"false"`                                                                //nolint:lll // one struct tag

		// A viewer's start asks a point ahead of its group and a window around it (D628 §4).
		StartPointBody
		StartWindowBody
	}
	ClientFacts
}

// viewersSound is the sound a viewer asks for (D598 §2): the full range where they say none.
func (input *ViewerPlaybackInput) viewersSound() *playback.ViewersSound {
	soundRangeMode := preferences.SoundRangeModeFull
	if input.Body.SoundRangeMode != "" {
		soundRangeMode = preferences.SoundRangeMode(input.Body.SoundRangeMode)
	}
	return &playback.ViewersSound{SoundRangeMode: soundRangeMode, IsDialogueBoostOn: input.Body.IsDialogueBoostOn}
}

// ViewerPlaybackOutput is the decision, as POST /playback answers, and the viewer cookie, which
// carries the membership to the byte paths for the player (D246 §3).
type ViewerPlaybackOutput struct {
	SetCookie []http.Cookie `header:"Set-Cookie"`
	Body      StartPlaybackOutputBody
}

// ICEInput asks for a member's voice relay credentials: their membership credential in the
// Authorization header, the host's or a viewer's.
type ICEInput struct {
	AuthorizationHeader
	SessionID int64 `minimum:"1" path:"id"`
}

// ICEServerBody is one of a browser's RTCIceServers.
type ICEServerBody struct {
	URLs        []string `json:"urls"`
	Username    string   `json:"username"`
	Credential  string   `json:"credential"`
	ExpiresAtMs int64    `doc:"Unix milliseconds; ask again before; 0 for a STUN server" json:"expiresAtMs"`
}

// ICEOutput is the member's ICE servers: the STUN servers, then the relay, when the server has one
// (D406).
type ICEOutput struct {
	Body struct {
		ICEServers []ICEServerBody `json:"iceServers"`
	}
}

// LeaveTogetherInput is a viewer leaving: their membership credential in the Authorization header.
type LeaveTogetherInput struct {
	AuthorizationHeader
}

func (server *Server) registerTogether() {
	tags := []string{tagTogether}
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "openTogether", Method: http.MethodPost, Path: "/together", Tags: tags,
		Summary: "Start a Watch Together session, nothing playing, ending the one you host and leaving one " +
			"you joined (D246 §5, D372 §8)",
		Extensions: callableBy(capabilityHostTogether),
	}, server.openTogether)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "listMyTogether", Method: http.MethodGet, Path: "/me/together", Tags: tags,
		Summary: "The sessions you are in, as host or as a member who joined signed in, each with a " +
			"credential for this device (D267 §2)",
		Extensions: callableBy(capabilitySignedIn),
	}, server.listMyTogether)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "getTogether", Method: http.MethodGet, Path: "/together/{id}", Tags: tags,
		Summary:    "The session's links and members, with your notes (host)",
		Extensions: callableBy(capabilitySignedIn),
	}, server.getTogether)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "addTogetherLink", Method: http.MethodPost, Path: "/together/{id}/links", Tags: tags,
		DefaultStatus: http.StatusCreated,
		Summary: "A link for one person to join by, as often as they open it until the session ends, with " +
			"a note of who it is for (host; D246 §3, D867 §4)",
		Extensions: callableBy(capabilitySignedIn),
	}, server.addTogetherLink)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "removeTogetherLink", Method: http.MethodDelete, Path: "/together/{id}/links/{link}",
		Tags: tags, DefaultStatus: http.StatusNoContent, Summary: "Withdraw a link (host)",
		Extensions: callableBy(capabilitySignedIn),
	}, server.removeTogetherLink)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "ejectFromTogether", Method: http.MethodPost, Path: "/together/{id}/members/{member}/eject",
		Tags: tags, DefaultStatus: http.StatusNoContent,
		Summary:    "Remove a member; their devices are told and their credential admits nothing (host; D119)",
		Extensions: callableBy(capabilitySignedIn),
	}, server.ejectFromTogether)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "giveTogetherRights", Method: http.MethodPut, Path: "/together/{id}/members/{member}/rights",
		Tags: tags, DefaultStatus: http.StatusNoContent,
		Summary: "Set what a guest may do to playback: none as they join, kept as their place moves, the " +
			"host's Can control giving or taking them all at once; every device is told by the roster " +
			"(host; R24, D752 §7, D867 §12)",
		Extensions: callableBy(capabilitySignedIn),
	}, server.giveTogetherRights)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "endTogether", Method: http.MethodDelete, Path: "/together/{id}", Tags: tags,
		DefaultStatus: http.StatusNoContent, Summary: "End the session for everyone (host)",
		Extensions: callableBy(capabilitySignedIn),
	}, server.endTogether)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "hostTogetherHere", Method: http.MethodPost, Path: "/together/{id}/host-here", Tags: tags,
		Summary: "Move the session you host to this device, which becomes your one device: the others " +
			"are told it moved and cut off, and a cast of yours ends (host; D442 §2); or take over another of " +
			"your devices' own play session (D872 §3)",
		Extensions: callableBy(capabilitySignedIn),
	}, server.hostTogetherHere)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "takeTogetherPartHere", Method: http.MethodPost, Path: "/together/{id}/part-here", Tags: tags,
		Summary: "Move your part in the session you joined signed in to this device, which becomes your one " +
			"device: the others are told it moved and cut off, and a cast of yours ends (guest; D555)",
		Extensions: callableBy(capabilitySignedIn),
	}, server.takeTogetherPartHere)
	server.registerTogetherMembers(tags)
}

// registerTogetherMembers registers what a member who came by a link calls: joining, and once in.
func (server *Server) registerTogetherMembers(tags []string) {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "joinTogether", Method: http.MethodPost, Path: "/together/join", Tags: tags,
		Summary: "Join a session by your link, with the name the others see, or move your place here from " +
			"another device, keeping its name; no account needed (D246 §3, D867 §5)",
		Extensions: callableBy(capabilityNone, schemeSession),
	}, server.joinTogether)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "checkTogetherLink", Method: http.MethodPost, Path: "/together/join/check", Tags: tags,
		Summary: "Whether your link would admit you now, and whether its place is on another device, " +
			"asked before its join's form; refused as the join would be, and saying nothing of its " +
			"session; your own session's link is refused, signed in as its host (VQ172, D867 §5, §12)",
		Extensions: callableBy(capabilityNone, schemeSession),
	}, server.checkTogetherLink)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "takeTogetherBack", Method: http.MethodPost, Path: "/together/take-back", Tags: tags,
		Summary: "Take a guest's place back to this device, which it moved away from, by the membership " +
			"this device held; signed in or not, whoever holds it now (D870)",
		Extensions: callableBy(capabilityNone, schemeSession),
	}, server.takeTogetherBack)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "playTogether", Method: http.MethodPost, Path: "/together/playback", Tags: tags,
		Summary:    "A viewer's playback of what the session plays now (D246 §3)",
		Extensions: callableBy(capabilityMember),
	}, server.playTogether)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "getTogetherUpNext", Method: http.MethodGet, Path: "/together/up-next", Tags: tags,
		Summary: "What plays after the session's film and before it, in the ordering its host watches its " +
			"series in: a viewer's whose link lets them put it on (D471 §3)",
		Extensions: callableBy(capabilityMember),
	}, server.getTogetherUpNext)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "getTogetherICE", Method: http.MethodGet, Path: "/together/{id}/ice", Tags: tags,
		Summary:    "A member's voice relay credentials, which end with the membership (D243 §8)",
		Extensions: callableBy(capabilityMember),
	}, server.getTogetherICE)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "leaveTogether", Method: http.MethodPost, Path: "/together/leave", Tags: tags,
		DefaultStatus: http.StatusNoContent, Summary: "Leave the session you joined (a viewer)",
		Extensions: callableBy(capabilityMember),
	}, server.leaveTogether)
}

// requireTogetherHost lets in a person signed in whose role may host Watch Together.
func (server *Server) requireTogetherHost(ctx context.Context, authorization string) (
	*Dependencies, auth.Principal, error,
) {
	dependencies, principal, err := server.requireSignedIn(ctx, authorization)
	if err != nil {
		return nil, principal, err
	}
	if !principal.CanHostWatchTogether() {
		return nil, principal, newError(http.StatusForbidden, CodeForbidden, "your role may not host Watch Together")
	}
	return dependencies, principal, nil
}

func (server *Server) openTogether(ctx context.Context, input *AuthorizationHeader) (*OpenTogetherOutput, error) {
	dependencies, principal, err := server.requireTogetherHost(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	opened, err := dependencies.Together.Open(ctx,
		together.Person{UserID: principal.UserID, Name: principal.Name}, principal.DeviceID)
	if err != nil {
		return nil, server.togetherError(ctx, "start a session", err)
	}
	server.logger.InfoContext(ctx, "watch together: a host opened a session", slogx.EventKey, "togetherSessionOpened",
		"sessionId", opened.SessionID, "hostUserId", principal.UserID)
	// A host who casts has one session, not two: their receiver takes their part in this one, leading
	// it with the film it plays from where it stands (D364 §11, D371 §4, D372 §8).
	server.castsTakePart(ctx, dependencies, principal.UserID, opened.SessionID)
	output := &OpenTogetherOutput{}
	output.Body.SessionID, output.Body.MembershipCredential = opened.SessionID, opened.MembershipCredential
	// Read after a receiver took the host's part, so the details name it among the members.
	output.Body.Details, err = server.togetherDetails(ctx, dependencies, principal, opened.SessionID)
	if err != nil {
		return nil, err
	}
	return output, nil
}

func (server *Server) getTogether(ctx context.Context, input *TogetherInput) (*TogetherDetailsOutput, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	output := &TogetherDetailsOutput{}
	output.Body, err = server.togetherDetails(ctx, dependencies, principal, input.SessionID)
	if err != nil {
		return nil, err
	}
	return output, nil
}

// togetherDetails is the session sessionID as its host, principal, sees it.
func (server *Server) togetherDetails(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal, sessionID int64,
) (TogetherDetailsOutputBody, error) {
	var body TogetherDetailsOutputBody
	details, err := dependencies.Together.DetailsOf(sessionID, principal.UserID)
	if err != nil {
		return body, server.togetherError(ctx, "read a session", err)
	}
	body.SessionID, body.FileID = details.SessionID, details.Group.FileID
	if details.Group.FileID != 0 {
		// What plays is the host's, in a library they reach; one not read now leaves its name out.
		work, workErr := dependencies.Browser.WorkOfFile(ctx, principal.Reach,
			library.Opened{FileID: details.Group.FileID, TitleID: details.Group.ItemID})
		if workErr == nil {
			body.TitleName, body.DurationMs = work.Name, work.DurationMs
		}
	}
	body.Links = make([]TogetherLinkBody, 0, len(details.Links))
	for _, each := range details.Links {
		body.Links = append(body.Links, TogetherLinkBody{
			ID: each.ID, HostNote: each.HostNote, Secret: each.Secret, UsedByMemberID: each.UsedBy,
			Link: each.Link, JoinOrder: each.JoinOrder,
			CreatedAtMs: each.MadeAt.UnixMilli(),
		})
	}
	body.Members = make([]TogetherMemberBody, 0, len(details.Members))
	for _, each := range details.Members {
		body.Members = append(body.Members, TogetherMemberBody{
			ID: each.ID, Name: each.Name, HostNote: each.HostNote, IsHost: each.IsHost,
		})
	}
	return body, nil
}

func (server *Server) addTogetherLink(ctx context.Context, input *TogetherLinkInput) (*TogetherLinkOutput, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	origin, err := server.linkOrigin(dependencies, input.PageOrigin)
	if err != nil {
		return nil, err
	}
	made, err := dependencies.Together.AddLink(ctx,
		input.SessionID, principal.UserID, textindex.Line(input.Body.HostNote), origin)
	if err != nil {
		return nil, server.togetherError(ctx, "make a link", err)
	}
	server.logger.InfoContext(ctx, "watch together: the host made a link", slogx.EventKey, "togetherLinkMade",
		"sessionId", input.SessionID, "linkId", made.LinkID, "hostNote", input.Body.HostNote)
	output := &TogetherLinkOutput{}
	output.Body.LinkID, output.Body.Secret = made.LinkID, made.Secret
	output.Body.JoinOrder, output.Body.Link = made.JoinOrder, made.Link
	return output, nil
}

func (server *Server) removeTogetherLink(ctx context.Context, input *RemoveTogetherLinkInput) (*struct{}, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	if err = dependencies.Together.RemoveLink(ctx, input.SessionID, principal.UserID, input.LinkID); err != nil {
		return nil, server.togetherError(ctx, "withdraw a link", err)
	}
	server.logger.InfoContext(ctx, "watch together: the host withdrew a link", slogx.EventKey, "togetherLinkWithdrawn",
		"sessionId", input.SessionID, "linkId", input.LinkID)
	return &struct{}{}, nil
}

// castsTakePart hands each cast userID sends again to its receiver, which takes their part in the
// Watch Together session sessionID they opened or joined: the castee goes where its member goes, the
// film it plays on from where it stands (D364 §11, D371 §4, D555 §7).
func (server *Server) castsTakePart(ctx context.Context, dependencies *Dependencies, userID, sessionID int64) {
	for _, each := range dependencies.Live.PartChanged(userID) {
		server.logger.InfoContext(ctx, "cast: a receiver takes its person's part in the session they are in",
			slogx.EventKey, "castReceiverJoinedSession",
			"castId", each.ID, "sessionId", sessionID, logKeyUserID, each.UserID)
	}
}

// sentFrom is a person's device that casts are sent from.
type sentFrom struct{ userID, deviceID int64 }

// castsFollow makes dest the sender of each cast in followed, which followed a part of its person's
// moved to it (D867 §7), its old sender told it sends nothing now.
func (server *Server) castsFollow(
	ctx context.Context, dependencies *Dependencies, dest sentFrom, sessionID int64, followed []int64,
) {
	if len(followed) == 0 {
		return
	}
	dependencies.Live.SentFrom(dest.userID, dest.deviceID, followed)
	server.logger.InfoContext(ctx, "watch together: casts followed a part moved dest another device",
		slogx.EventKey, "togetherCastsFollowed", "sessionId", sessionID, "casts", followed,
		logKeyUserID, dest.userID, logKeyDeviceID, dest.deviceID)
}

// castsFollowIn names, by the joining person's rights, the session's film each cast the join took
// into their part as a guest's follows (D555 §1, §7), so its castee is handed it and its remote shows
// it by name, as a cast opened in the session is (sessionsFilm); one they cannot reach stays named by
// its ids, the castee playing it by the membership (D246 §3). The hub put it on, from where the
// session stands, as the cast moved.
func (server *Server) castsFollowIn(
	ctx context.Context, dependencies *Dependencies, token string, joined together.Joined,
) {
	if len(joined.CastsMoved) == 0 {
		return
	}
	principal, err := dependencies.Auth.Authenticate(ctx, token)
	if err != nil {
		return // signed in a moment ago: the castee follows the film by its ids
	}
	for _, castID := range joined.CastsMoved {
		if _, isHost := dependencies.Together.CastPart(castID, principal.UserID); isHost {
			continue // the host's player leads with its own film
		}
		handed, err := dependencies.Together.CastHandedOf(castID, principal.UserID)
		if err != nil || handed.Film.FileID == 0 {
			continue
		}
		film := server.sessionsFilm(ctx, dependencies, principal, castID)
		//nolint:errcheck // a cast ended meanwhile is handed nothing
		_ = dependencies.Together.CastPuts(ctx, castID, principal.UserID, film, handed.PositionMs, handed.IsPaused)
	}
}

// playTogether starts a viewer's playback of the session's film, in the host's libraries: a viewer
// plays nothing else, and nothing once the host no longer reaches it (D246 §3, D243 §4).
func (server *Server) playTogether(ctx context.Context, input *ViewerPlaybackInput) (*ViewerPlaybackOutput, error) {
	dependencies, err := server.readyDependencies()
	if err != nil {
		return nil, err
	}
	credential := bearerToken(input.Authorization)
	holder, isViewer := server.viewerHolder(ctx, dependencies, credential)
	if !isViewer {
		return nil, newError(http.StatusNotFound, CodeNotFound, "nothing plays for you in a session now")
	}
	started, err := dependencies.Playback.Start(ctx, holder, playback.Request{
		FileID: holder.OnlyFileID, PlayableFormats: playableFormatsOf(input.Body.PlayableFormats),
		ClientAddress: input.clientAddress, ViewersSound: input.viewersSound(),
		StartPointMs: input.Body.StartPointMs, StartBehindMs: input.Body.StartBehindMs,
		StartAheadMs: input.Body.StartAheadMs,
	})
	sessionID, memberID, _ := dependencies.Together.MemberOf(credential)
	who := []any{
		"sessionId", sessionID, "memberId", memberID, logKeyFileID, holder.OnlyFileID, "userAgent", input.userAgent,
	}
	if input.Body.StartPointMs != nil {
		who = append(who, "startPointMs", *input.Body.StartPointMs)
	}
	if unreadable, isUnreadable := errors.AsType[*library.UnreadableError](err); isUnreadable {
		server.logPlaybackRefused(ctx, who, err)
		return nil, mediaUnreachable(unreadable, server.nodeNamer(ctx, dependencies))
	}
	if err != nil {
		server.logPlaybackRefused(ctx, who, err)
		return nil, server.playbackError(ctx, "start a viewer's playback", err)
	}
	server.logPlaybackStarted(ctx, dependencies, who, started)
	named, _, err := server.namedOutput(ctx, dependencies, holder.Reach,
		library.Opened{FileID: holder.OnlyFileID, TitleID: playsAs(dependencies, credential, holder.OnlyFileID)},
		started)
	if err != nil {
		return nil, err
	}
	return &ViewerPlaybackOutput{SetCookie: viewerCookies(credential, input.isOverTLS), Body: named.Body}, nil
}

// playsAs is the title a viewer's session plays fileID as, the one its host put it on as (B0 question
// 20); 0, the title it is filed as first, once the session plays another.
func playsAs(dependencies *Dependencies, credential string, fileID int64) int64 {
	if viewer, isViewer := dependencies.Together.ViewerOf(credential); isViewer && viewer.FileID == fileID {
		return viewer.ItemID
	}
	return 0
}

func (server *Server) getTogetherICE(ctx context.Context, input *ICEInput) (*ICEOutput, error) {
	dependencies, err := server.readyDependencies()
	if err != nil {
		return nil, err
	}
	sessionID, memberID, isMember := dependencies.Together.MemberOf(bearerToken(input.Authorization))
	if !isMember || sessionID != input.SessionID {
		return nil, newError(http.StatusNotFound, CodeNotFound, together.ErrNoSession.Error())
	}
	servers, err := dependencies.Relay.ICEServersFor(ctx, turn.Membership{SessionID: sessionID, MemberID: memberID},
		dependencies.Clock.Now())
	if err != nil {
		return nil, server.logInternalError(ctx, "issue relay credentials", err)
	}
	output := &ICEOutput{}
	output.Body.ICEServers = make([]ICEServerBody, 0, len(servers))
	for _, each := range servers {
		body := ICEServerBody{
			URLs: each.URLs, Username: each.Credentials.Username, Credential: each.Credentials.Password,
		}
		if !each.Credentials.ExpiresAt.IsZero() {
			body.ExpiresAtMs = each.Credentials.ExpiresAt.UnixMilli()
		}
		output.Body.ICEServers = append(output.Body.ICEServers, body)
	}
	return output, nil
}

func (server *Server) leaveTogether(ctx context.Context, input *LeaveTogetherInput) (*struct{}, error) {
	dependencies, err := server.readyDependencies()
	if err != nil {
		return nil, err
	}
	credential := bearerToken(input.Authorization)
	sessionID, memberID, _ := dependencies.Together.MemberOf(credential)
	if err = dependencies.Together.Leave(ctx, credential); err != nil {
		server.logger.InfoContext(ctx, "watch together: a leave was refused",
			slogx.EventKey, "togetherLeaveRefused", "err", err)
		return nil, server.togetherError(ctx, "leave a session", err)
	}
	server.logger.InfoContext(ctx, "watch together: a member left at their own asking",
		slogx.EventKey, "togetherMemberLeft",
		"sessionId", sessionID, "memberId", memberID)
	return &struct{}{}, nil
}

func (server *Server) ejectFromTogether(ctx context.Context, input *TogetherMemberInput) (*struct{}, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	if err = dependencies.Together.Eject(ctx, input.SessionID, principal.UserID, input.MemberID); err != nil {
		return nil, server.togetherError(ctx, "eject a member", err)
	}
	server.logger.InfoContext(ctx, "watch together: the host removed a member",
		slogx.EventKey, "memberEjected",
		"sessionId", input.SessionID, "memberId", input.MemberID, "hostUserId", principal.UserID)
	return &struct{}{}, nil
}

func (server *Server) endTogether(ctx context.Context, input *TogetherInput) (*struct{}, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	if err = dependencies.Together.End(ctx, input.SessionID, principal.UserID); err != nil {
		return nil, server.togetherError(ctx, "end a session", err)
	}
	server.logger.InfoContext(ctx, "watch together: the host ended the session",
		slogx.EventKey, "togetherSessionEnded", "sessionId", input.SessionID)
	return &struct{}{}, nil
}

// hostTogetherHere moves the session the signed-in person hosts to the device that asks, and is its
// credential, new or the one it held before (D442 §2, D871 §2), their device's own session opened
// included, which is the asking device's own from now (D867 §7): one device hosts at a time. A cast
// of theirs to an Orpheum receiver follows it, sent from the asking device now, and any other ends
// (D867 §7; the owner, 2026-11-25); the asking device's casts at home come along. Each cast that
// moved is handed its part.
func (server *Server) hostTogetherHere(ctx context.Context, input *TogetherHereInput) (*OpenTogetherOutput, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	// The device's name, by its sign-in, which the guests and the host's old device are told (D740 §4).
	toDevice, err := server.deviceNamed(ctx, dependencies, principal.UserID, []int64{principal.DeviceID})
	if err != nil {
		return nil, err
	}
	if server.isOnAnotherNetwork(dependencies, principal, input.SessionID) {
		return nil, newError(http.StatusConflict, CodeOtherNetwork,
			"the device playing it is not on this device's network")
	}
	hosted, err := dependencies.Together.HostHere(ctx,
		input.hereAsk(principal, toDevice, server.followableTo(dependencies, principal.UserID, principal.DeviceID)))
	if err != nil {
		return nil, server.togetherError(ctx, "move a session here", err)
	}
	server.logCastsOfSeatMoved(ctx, hosted.Ended)
	server.castsFollow(ctx, dependencies, sentFrom{userID: principal.UserID, deviceID: principal.DeviceID},
		hosted.SessionID, hosted.CastsFollowed)
	if len(hosted.CastsMoved) > 0 || len(hosted.CastsFollowed) > 0 {
		server.castsTakePart(ctx, dependencies, principal.UserID, hosted.SessionID)
	}
	server.logger.InfoContext(ctx, "watch together: the host moved the session to another device",
		slogx.EventKey, "togetherSessionMoved",
		"sessionId", input.SessionID, "nowIn", hosted.SessionID, "hostUserId", principal.UserID,
		"deviceId", principal.DeviceID)
	output := &OpenTogetherOutput{}
	output.Body.SessionID, output.Body.MembershipCredential = hosted.SessionID, hosted.Credential
	output.Body.CastAgain = castAgainBody(hosted.CastAgain)
	positionMs := hosted.Position.Milliseconds()
	output.Body.PositionMs = &positionMs
	output.Body.IsCastFollowing = len(hosted.CastsFollowed) > 0
	output.Body.IsPaused = hosted.IsPaused
	return output, nil
}

// takeTogetherPartHere moves the signed-in person's part in a session they joined to the device that
// asks, and is its credential, new or the one it held before, as hostTogetherHere moves a host's, a
// cast of theirs to an Orpheum receiver following it and any other ended (D555, the owner's point 3; D867 §7).
func (server *Server) takeTogetherPartHere(
	ctx context.Context, input *TogetherHereInput,
) (*JoinTogetherOutput, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	if server.isOnAnotherNetwork(dependencies, principal, input.SessionID) {
		return nil, newError(http.StatusConflict, CodeOtherNetwork,
			"the device playing it is not on this device's network")
	}
	joined, ended, err := dependencies.Together.GuestHere(ctx,
		input.hereAsk(principal, "", server.followableTo(dependencies, principal.UserID, principal.DeviceID)))
	if err != nil {
		return nil, server.togetherError(ctx, "move a part here", err)
	}
	server.logCastsOfSeatMoved(ctx, ended)
	server.castsFollow(ctx, dependencies, sentFrom{userID: principal.UserID, deviceID: principal.DeviceID},
		input.SessionID, joined.CastsFollowed)
	if len(joined.CastsMoved) > 0 || len(joined.CastsFollowed) > 0 {
		server.castsTakePart(ctx, dependencies, principal.UserID, input.SessionID)
	}
	server.logger.InfoContext(ctx, "watch together: a guest moved their part to another device",
		slogx.EventKey, "togetherGuestMoved",
		"sessionId", input.SessionID, "memberId", joined.MemberID, "deviceId", principal.DeviceID)
	output := &JoinTogetherOutput{}
	output.Body.SessionID, output.Body.MemberID = joined.SessionID, joined.MemberID
	output.Body.MembershipCredential, output.Body.Locator = joined.MembershipCredential, joined.Locator
	output.Body.CastAgain = castAgainBody(joined.CastAgain)
	return output, nil
}

// logCastsOfSeatMoved logs each cast the hub ended as its caster's seat moved to another device (the
// owner, 2026-11-25); their sender's pages are told by the hub's CastEnded (D621).
func (server *Server) logCastsOfSeatMoved(ctx context.Context, ended []together.EndedCast) {
	for _, each := range ended {
		server.logger.InfoContext(ctx, "cast: a cast ended, its caster's seat moved to another device",
			slogx.EventKey, "castEndedSeatMoved",
			"castId", each.CastID, "userId", each.UserID, "reason", together.CastMovedAway)
	}
}

// togetherError maps Watch Together's refusals to the API's errors.
func (server *Server) togetherError(ctx context.Context, action string, err error) error {
	switch {
	case errors.Is(err, together.ErrNoSession), errors.Is(err, together.ErrNoMember),
		errors.Is(err, together.ErrNoLink):
		return newError(http.StatusNotFound, CodeNotFound, err.Error())
	case errors.Is(err, together.ErrNotHost):
		return newError(http.StatusForbidden, CodeForbidden, err.Error())
	case errors.Is(err, together.ErrNoNote):
		return invalidRequestAt(http.StatusUnprocessableEntity, "body.hostNote", err.Error())
	case errors.Is(err, together.ErrNoName):
		return invalidRequestAt(http.StatusUnprocessableEntity, "body.name", err.Error())
	case errors.Is(err, together.ErrPlaceElsewhere):
		return newError(http.StatusConflict, CodePlaceElsewhere, err.Error())
	case errors.Is(err, together.ErrOwnSession):
		return newError(http.StatusConflict, CodeOwnSession, err.Error())
	case errors.Is(err, together.ErrSeatElsewhere):
		return newError(http.StatusConflict, CodeConflict, err.Error())
	case errors.Is(err, together.ErrChanged), errors.Is(err, together.ErrNothingFollows),
		errors.Is(err, together.ErrNotCasting):
		return newError(http.StatusConflict, CodeStale, err.Error())
	}
	if other, isInAnother := errors.AsType[*together.InAnotherSessionError](err); isInAnother {
		return newDetailedError(http.StatusConflict, err.Error(), InAnotherSessionDetailBody{
			HostName: other.HostName, IsHost: other.IsHost,
		})
	}
	return server.logInternalError(ctx, action, err)
}
