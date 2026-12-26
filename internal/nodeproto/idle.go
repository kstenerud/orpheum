// SPDX-License-Identifier: AGPL-3.0-or-later

package nodeproto

// RunsIdle is whether a run of the work starts in the idle scheduling class, leaving it when a play
// drives it (D741 §1): a trickplay run (trickplay.md §3), a look at a picture's pixels (D721) and a
// probe read again (D868 §3). It is
// the one list of idle work: the node's makers start their runs by it, its work list keeps a
// device's last free reader from it (D750 §2), and the core holds it in the lowest tier while no
// play drives it (D739).
func (work Work) RunsIdle() bool {
	return work.MakeTrickplay.RunsIdle() || work.SampleFields.RunsIdle() || work.ReadProbe.RunsIdle()
}

// RunsIdle is whether a trickplay run starts in the idle scheduling class, as every one does, and
// false for none (Work.RunsIdle).
func (command *MakeTrickplay) RunsIdle() bool { return command != nil }

// RunsIdle is whether a sample of a picture's fields starts in the idle scheduling class: a look at
// its pixels does, a background check no one waits for (D721); a play's sample at one place does not
// (Work.RunsIdle). False for none.
func (command *SampleFields) RunsIdle() bool { return command != nil && command.LooksAtPixels }

// RunsIdle is whether a probe read again starts in the idle scheduling class, as every one does: a
// background read no one waits for (D868 §3). False for none (Work.RunsIdle).
func (command *ReadProbe) RunsIdle() bool { return command != nil }
