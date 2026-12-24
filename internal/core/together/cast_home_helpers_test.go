// SPDX-License-Identifier: AGPL-3.0-or-later

package together

// castingFrom is the registered device person casts from in a test: one of their own, so each person's
// casts are at home in a session of that device's (D841 §1).
func castingFrom(person Person) int64 {
	return 900 + person.UserID
}

// homeOf is the own session of the device person casts from in a test (castingFrom), 0 for none.
func (stage sessionStage) homeOf(person Person) int64 {
	stage.hub.mutex.Lock()
	defer stage.hub.unlockNothingToTell()
	return stage.hub.own[castingFrom(person)]
}

// groupStateOf is the state of the session's group now, "" for no session.
func (stage sessionStage) groupStateOf(sessionID int64) GroupState {
	stage.hub.mutex.Lock()
	defer stage.hub.mutex.Unlock()
	if held, found := stage.hub.sessions[sessionID]; found {
		return held.group.state
	}
	return ""
}

// joiningFrom is person signed in on the device castingFrom names, as a join from it says.
func joiningFrom(person Person) *SignedIn {
	return &SignedIn{Person: person, DeviceID: castingFrom(person)}
}
