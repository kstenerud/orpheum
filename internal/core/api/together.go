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
	}
}

// TogetherInput names a session its host acts on.
type TogetherInput struct {
	AuthorizationHeader
	SessionID int64 `minimum:"1" path:"id"`
}

// TogetherLinkBody is one person's link, as the host sees it.
type TogetherLinkBody struct {
	ID       int64  `json:"id"`
	HostNote string `doc:"Who it is for; only the host sees it" json:"hostNote"`
	Secret   string `doc:"The link's secret, after # in its address, to pass on again (D267 §5)" json:"secret"`
	Link     string `doc:"The link to pass on, while a discovery has claimed the server" json:"link,omitempty"`
	// UsedByMemberID is the member who joined by it; absent while it waits.
	UsedByMemberID int64 `json:"usedByMemberId,omitempty"`
	// JoinOrder is the place in the session's join order whoever joins by it takes (D742 §2).
	JoinOrder int `doc:"The place in the session's join order whoever joins by it takes, from the link's making: their colour (D742 §2)" json:"joinOrder"` //nolint:lll // one struct tag
	// CreatedAt is when it was made, which the host's list says while it waits (D740).
	CreatedAt int64 `doc:"Unix milliseconds when it was made" json:"createdAt"`
	// ExpiresAt is when it stops admitting anyone, while it waits (D346).
	ExpiresAt int64 `doc:"Unix milliseconds after which it admits no one; absent once used (D346)" json:"expiresAt,omitempty"` //nolint:lll // one struct tag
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
	SessionID int64 `minimum:"1" path:"id"`
	Body      struct {
		HostNote string `doc:"Who it is for: \"Grandma\"; only the host sees it" json:"hostNote" maxLength:"200" minLength:"1"` //nolint:lll // one struct tag
	}
}

// TogetherLinkOutput is the new link: its id, its secret, which goes after # in the link (D243 §3),
// and when it stops admitting anyone (D346).
type TogetherLinkOutput struct {
	Body struct {
		LinkID    int64  `json:"linkId"`
		Secret    string `json:"secret"`
		Link      string `doc:"The link to pass on, while a discovery has claimed the server" json:"link,omitempty"`
		ExpiresAt int64  `doc:"Unix milliseconds after which it admits no one (D346)" json:"expiresAt"`
		JoinOrder int    `doc:"The place in the session's join order whoever joins by it takes: their colour (D742 §2)" json:"joinOrder"` //nolint:lll // one struct tag
	}
}

// RemoveTogetherLinkInput names a link the host withdraws.
type RemoveTogetherLinkInput struct {
	AuthorizationHeader
	SessionID int64 `minimum:"1" path:"id"`
	LinkID    int64 `minimum:"1" path:"link"`
}

// JoinTogetherInput joins a session by a link's secret, read from after # (D243 §3), with the name
// the others will see (D246 §3).
type JoinTogetherInput struct {
	// AuthorizationHeader is optional: someone signed in joins as themselves, and their session
	// follows them to their other devices (D267 §2).
	AuthorizationHeader
	Body struct {
		Secret string `json:"secret" maxLength:"100" minLength:"1"`
		Name   string `doc:"How the others see you" json:"name" maxLength:"100" minLength:"1"`
		// HeldCredential and ShouldLeaveOther are a person's other session (D372 §8): one this
		// browser keeps a membership of, by link alone, and their yes to leaving it, or the one they
		// are in signed in, to join this one.
		HeldCredential   string `doc:"A membership this browser keeps, of another session" json:"heldCredential,omitempty" maxLength:"100" required:"false"`                            //nolint:lll // one struct tag
		ShouldLeaveOther bool   `doc:"Leave the other session you are in, which a join is refused for otherwise (inAnotherSession)" json:"shouldLeaveOther,omitempty" required:"false"` //nolint:lll // one struct tag
	}
}

// CheckTogetherLinkInput asks whether a link's secret would admit its holder now, before its join's
// form is shown (VQ172(3)). In a body, as the join's is, so the secret is in no address or log.
type CheckTogetherLinkInput struct {
	Body struct {
		Secret string `json:"secret" maxLength:"100" minLength:"1"`
	}
}

// JoinTogetherOutput is the membership: its credential, which every device of the person says hello
// with, and which their player plays by.
type JoinTogetherOutput struct {
	Body struct {
		SessionID            int64  `json:"sessionId"`
		MemberID             int64  `json:"memberId"`
		MembershipCredential string `json:"membershipCredential"`
		Locator              string `doc:"What this device finds the server by through a discovery" json:"locator"`
	}
}

// TogetherMemberInput names a member of a session, for the host: one to remove, or to give a new link.
type TogetherMemberInput struct {
	AuthorizationHeader
	SessionID int64 `minimum:"1" path:"id"`
	MemberID  int64 `minimum:"1" path:"member"`
}

// TogetherRightsInput sets what a guest may do to playback: the host's Can control switch gives or
// takes them all at once, and they stay separate here (R24, D752 §7).
type TogetherRightsInput struct {
	AuthorizationHeader
	SessionID int64 `minimum:"1" path:"id"`
	MemberID  int64 `minimum:"1" path:"member"`
	Body      TogetherRightsBody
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
		SoundRange        string              `doc:"The range the viewer plays sound at: full, or narrowed by light compression or night mode; full where left out (D598 §2)" enum:"full,light,night" json:"soundRange,omitempty" required:"false"` //nolint:lll // one struct tag
		IsDialogueBoostOn bool                `doc:"Whether the viewer plays with the dialogue boost; off where left out (D598 §2)" json:"isDialogueBoostOn,omitempty" required:"false"`                                                            //nolint:lll // one struct tag

		// A viewer's start asks a point ahead of its group and a window around it (D628 §4).
		StartPointBody
		StartWindowBody
	}
	ClientFacts
}

// viewersSound is the sound a viewer asks for (D598 §2): the full range where they say none.
func (input *ViewerPlaybackInput) viewersSound() *playback.ViewersSound {
	soundRange := preferences.SoundRangeFull
	if input.Body.SoundRange != "" {
		soundRange = preferences.SoundRange(input.Body.SoundRange)
	}
	return &playback.ViewersSound{SoundRange: soundRange, IsDialogueBoostOn: input.Body.IsDialogueBoostOn}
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
	URLs       []string `json:"urls"`
	Username   string   `json:"username"`
	Credential string   `json:"credential"`
	ExpiresAt  int64    `doc:"Unix milliseconds; ask again before; 0 for a STUN server" json:"expiresAt"`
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
		Summary:       "A link for one person to join by, once, with a note of who it is for (host; D246 §3)",
		Extensions:    callableBy(capabilitySignedIn),
	}, server.addTogetherLink)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "addTogetherLinkFor", Method: http.MethodPost, Path: "/together/{id}/members/{member}/links",
		Tags: tags, DefaultStatus: http.StatusCreated,
		Summary: "A new link for a guest's place: they stay in until it is used, and whoever joins by it " +
			"takes the place over, cutting off the devices they came in on (host; D311 §5, D312 §3)",
		Extensions: callableBy(capabilitySignedIn),
	}, server.addTogetherLinkFor)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "removeTogetherLink", Method: http.MethodDelete, Path: "/together/{id}/links/{link}",
		Tags: tags, DefaultStatus: http.StatusNoContent, Summary: "Withdraw a link not yet used (host)",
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
		Summary: "Set what a guest may do to playback: none at every join, the host's Can control giving " +
			"or taking them all at once; every device is told by the roster (host; R24, D752 §7)",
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
			"are told it moved and cut off, and a cast of yours ends (host; D442 §2)",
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
		Summary:    "Join a session by your link, with the name the others see; no account needed (D246 §3)",
		Extensions: callableBy(capabilityNone, schemeSession),
	}, server.joinTogether)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "checkTogetherLink", Method: http.MethodPost, Path: "/together/join/check", Tags: tags,
		DefaultStatus: http.StatusNoContent,
		Summary: "Whether your link would admit you now, asked before its join's form; refused as the join " +
			"would be, and saying nothing of its session (VQ172)",
		Extensions: callableBy(capabilityNone),
	}, server.checkTogetherLink)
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
	opened, err := dependencies.Together.Open(ctx, together.Person{UserID: principal.UserID, Name: principal.Name})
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
			Link: togetherLink(dependencies, each.Secret), JoinOrder: each.JoinOrder,
			CreatedAt: each.MadeAt.UnixMilli(), ExpiresAt: waitingUntil(each),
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

// waitingUntil is when a link stops admitting anyone, in Unix milliseconds, while it waits; 0 once used.
func waitingUntil(link together.LinkView) int64 {
	if link.UsedBy != 0 {
		return 0
	}
	return link.ExpiresAt.UnixMilli()
}

func (server *Server) addTogetherLink(ctx context.Context, input *TogetherLinkInput) (*TogetherLinkOutput, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	made, err := dependencies.Together.AddLink(ctx,
		input.SessionID, principal.UserID, textindex.Line(input.Body.HostNote))
	if err != nil {
		return nil, server.togetherError(ctx, "make a link", err)
	}
	server.logger.InfoContext(ctx, "watch together: the host made a link", slogx.EventKey, "togetherLinkMade",
		"sessionId", input.SessionID, "linkId", made.LinkID, "hostNote", input.Body.HostNote)
	output := &TogetherLinkOutput{}
	output.Body.LinkID, output.Body.Secret = made.LinkID, made.Secret
	output.Body.ExpiresAt, output.Body.JoinOrder = made.ExpiresAt.UnixMilli(), made.JoinOrder
	output.Body.Link = togetherLink(dependencies, made.Secret)
	return output, nil
}

func (server *Server) addTogetherLinkFor(ctx context.Context, input *TogetherMemberInput) (*TogetherLinkOutput, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	made, err := dependencies.Together.AnotherLinkFor(ctx, input.SessionID, principal.UserID, input.MemberID)
	if err != nil {
		return nil, server.togetherError(ctx, "make a new link for a guest", err)
	}
	server.logger.InfoContext(ctx, "watch together: the host made a new link for a guest's place",
		slogx.EventKey, "togetherGuestLinkRemade",
		"sessionId", input.SessionID, "memberId", input.MemberID, "linkId", made.LinkID)
	output := &TogetherLinkOutput{}
	output.Body.LinkID, output.Body.Secret = made.LinkID, made.Secret
	output.Body.ExpiresAt, output.Body.JoinOrder = made.ExpiresAt.UnixMilli(), made.JoinOrder
	output.Body.Link = togetherLink(dependencies, made.Secret)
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

func (server *Server) joinTogether(ctx context.Context, input *JoinTogetherInput) (*JoinTogetherOutput, error) {
	dependencies, err := server.readyDependencies()
	if err != nil {
		return nil, err
	}
	name := textindex.Line(input.Body.Name)
	if name == "" {
		return nil, invalidRequestAt(http.StatusUnprocessableEntity, "body.name", "a name is needed")
	}
	signedIn, _, err := signedInBy(ctx, dependencies, bearerToken(input.Authorization), false)
	if err != nil {
		return nil, server.authError(ctx, "check the sign-in of someone joining by a link", err)
	}
	var person *together.Person
	if signedIn != nil {
		person = &signedIn.Person
	}
	joined, err := dependencies.Together.Join(ctx, input.Body.Secret, name, person, together.Leaving{
		HeldCredential: input.Body.HeldCredential, ShouldLeave: input.Body.ShouldLeaveOther,
	})
	if err != nil {
		server.logger.InfoContext(ctx, "watch together: a join was refused",
			append([]any{slogx.EventKey, "togetherJoinRefused", "err", err}, signedInAttributes(signedIn)...)...)
		server.logger.DebugContext(ctx, "watch together: the refused join's name",
			slogx.EventKey, "togetherJoinRefusedName", "name", name)
		return nil, server.togetherError(ctx, "join a session", err)
	}
	server.logger.InfoContext(ctx, "watch together: someone joined by a link", append([]any{
		slogx.EventKey, "togetherJoined",
		logKeySessionID, joined.SessionID, logKeyMemberID, joined.MemberID, "isSignedIn", person != nil,
	}, signedInAttributes(signedIn)...)...)
	server.logger.DebugContext(ctx, "watch together: the joined member's name", slogx.EventKey, "togetherJoinedName",
		logKeySessionID, joined.SessionID, logKeyMemberID, joined.MemberID, "name", name)
	if person != nil { // a guest's cast goes into the session they join (D555 §7)
		server.castsFollowIn(ctx, dependencies, bearerToken(input.Authorization), joined)
		server.castsTakePart(ctx, dependencies, person.UserID, joined.SessionID)
	}
	output := &JoinTogetherOutput{}
	output.Body.SessionID, output.Body.MemberID = joined.SessionID, joined.MemberID
	output.Body.MembershipCredential, output.Body.Locator = joined.MembershipCredential, joined.Locator
	return output, nil
}

// checkTogetherLink answers whether a link would admit its holder now, 204, or refuses it as the join
// would, 404 notFound: a guest opening a link used already in another browser was shown the join's
// form, and told only once they had filled it in (the owner, 2026-10-30, VQ172(3)). It tells the
// link's holder no more than the join's refusal does, and anyone without the link nothing.
func (server *Server) checkTogetherLink(ctx context.Context, input *CheckTogetherLinkInput) (*struct{}, error) {
	dependencies, err := server.readyDependencies()
	if err != nil {
		return nil, err
	}
	if !dependencies.Together.LinkAdmits(input.Body.Secret) {
		server.logger.InfoContext(ctx, "watch together: a link opened would admit no one",
			slogx.EventKey, "togetherLinkAdmitsNone")
		return nil, server.togetherError(ctx, "check a link", together.ErrNoSession)
	}
	return &struct{}{}, nil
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
			body.ExpiresAt = each.Credentials.ExpiresAt.UnixMilli()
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

func (server *Server) giveTogetherRights(ctx context.Context, input *TogetherRightsInput) (*struct{}, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	rights := together.Rights(input.Body)
	err = dependencies.Together.GiveRights(ctx, input.SessionID, principal.UserID, input.MemberID, rights)
	if err != nil {
		return nil, server.togetherError(ctx, "give a guest rights", err)
	}
	server.logger.InfoContext(ctx, "watch together: the host set what a guest may do to playback",
		slogx.EventKey, "togetherRightsGiven", "sessionId", input.SessionID, "memberId", input.MemberID,
		"mayPlayPause", rights.CanPlayPause, "maySeek", rights.CanSeek, "mayNext", rights.CanNext)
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
// new credential (D442 §2); a cast of theirs ends (the owner, 2026-11-25).
func (server *Server) hostTogetherHere(ctx context.Context, input *TogetherInput) (*OpenTogetherOutput, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	// The device's name, by its sign-in, which the guests and the host's old device are told (D740 §4).
	toDevice, err := server.deviceNamed(ctx, dependencies, principal.UserID, []int64{principal.DeviceID})
	if err != nil {
		return nil, err
	}
	credential, ended, err := dependencies.Together.HostHere(ctx, input.SessionID, principal.UserID, toDevice)
	if err != nil {
		return nil, server.togetherError(ctx, "move a session here", err)
	}
	server.logCastsOfSeatMoved(ctx, ended)
	server.logger.InfoContext(ctx, "watch together: the host moved the session to another device",
		slogx.EventKey, "togetherSessionMoved",
		"sessionId", input.SessionID, "hostUserId", principal.UserID, "deviceId", principal.DeviceID)
	output := &OpenTogetherOutput{}
	output.Body.SessionID, output.Body.MembershipCredential = input.SessionID, credential
	return output, nil
}

// takeTogetherPartHere moves the signed-in person's part in a session they joined to the device that
// asks, and is its new credential, as hostTogetherHere moves a host's, a cast of theirs ended (D555,
// the owner's point 3; the owner, 2026-11-25).
func (server *Server) takeTogetherPartHere(ctx context.Context, input *TogetherInput) (*JoinTogetherOutput, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	joined, ended, err := dependencies.Together.GuestHere(ctx, input.SessionID, principal.UserID)
	if err != nil {
		return nil, server.togetherError(ctx, "move a part here", err)
	}
	server.logCastsOfSeatMoved(ctx, ended)
	server.logger.InfoContext(ctx, "watch together: a guest moved their part to another device",
		slogx.EventKey, "togetherGuestMoved",
		"sessionId", input.SessionID, "memberId", joined.MemberID, "deviceId", principal.DeviceID)
	output := &JoinTogetherOutput{}
	output.Body.SessionID, output.Body.MemberID = joined.SessionID, joined.MemberID
	output.Body.MembershipCredential, output.Body.Locator = joined.MembershipCredential, joined.Locator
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
	}
	if other, isInAnother := errors.AsType[*together.InAnotherSessionError](err); isInAnother {
		return newDetailedError(http.StatusConflict, err.Error(), InAnotherSessionDetailBody{
			HostName: other.HostName, IsHost: other.IsHost,
		})
	}
	return server.logInternalError(ctx, action, err)
}
