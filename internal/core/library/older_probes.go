// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"cmp"
	"context"
	"fmt"
	"slices"
	"sync"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/raises"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// A file read by an older probe is read again on its own (D535 §2), where a probe raise since
// concerns it (D649 §1): the sweep asks for a scan that reads it again, as a full rescan does (D392
// §2), so what its differences touch is thrown out, and nothing else. It asks gently: only while no
// scan runs, so a node's hello scans and a person's come first, and at most olderProbesAtOnce files
// of one node at a time, in the background, those about to be watched first (FilesByUse, D649 §4);
// each scan's end asks for the sweep again, so the next follow the last. A file every raise since its
// probe concerning it reads only the output ffprobe wrote (raises.ReadsOutput), not a disc's title, is
// read again by a job of its own instead (jobs.KindReadProbe, UseProbeReads), from the output kept,
// opening no file where the output holds every run (D868 §2).

// olderProbesAtOnce bounds the files one sweep asks read again: a few minutes of a node's probing.
const olderProbesAtOnce = 100

// olderProbesRead is, on each node, the files a probe raise concerns still to be asked read again
// since the server started, in order of use, by node id, listed at the node's first sweep (isListed).
// A file is asked once a start, so one whose reading again fails, its disk away or its probe the
// same, is not asked for ever; the next start asks it again.
type olderProbesRead struct {
	mutex    sync.Mutex
	toAskBy  map[int64][]owedProbe
	isListed map[int64]bool
}

// owedProbe is a file a probe raise concerns, and whether reading it again reads the media (D868 §2):
// a raise since its probe that concerns it reads it, or its probe is a disc's title or cannot be read.
type owedProbe struct {
	sqlcgen.ListFilesProbedBeforeRow
	readsMedia bool
}

// ReadAgainOlderProbes is the sweep that reads again on its own each file a probe raise concerns
// that an older probe read (D535 §2, D649 §1): while no scan is in progress, it asks for a scan, in
// the background, reading again the next such files on the first connected node that has any, in
// every library, whatever it holds. It says how many files it asked read again.
func (admin *Admin) ReadAgainOlderProbes(ctx context.Context) (int, error) {
	admin.olderProbes.mutex.Lock()
	defer admin.olderProbes.mutex.Unlock()
	if admin.olderProbes.toAskBy == nil {
		admin.olderProbes.toAskBy = map[int64][]owedProbe{}
		admin.olderProbes.isListed = map[int64]bool{}
	}
	progress, err := admin.scans.InProgress(ctx)
	if err != nil {
		return 0, err
	}
	if len(progress) > 0 {
		return 0, nil // a scan runs: the files wait for it to end
	}
	enrolled, err := admin.database.Read().ListLiveNodes(ctx)
	if err != nil {
		return 0, fmt.Errorf("list the nodes: %w", err)
	}
	for _, node := range enrolled {
		nodeID, _, connected := admin.nodes.ConnectedNodeRoots(ctx, node.Name)
		if !connected || nodeID != node.ID {
			continue
		}
		asked, err := admin.readAgainOlderProbesOn(ctx, node.ID)
		if err != nil || asked > 0 {
			return asked, err
		}
	}
	return 0, nil
}

// readAgainOlderProbesOn asks for the scans reading again the next files a probe raise concerns on a
// node, in the library folders that hold them, and says how many files it asked; none once there are
// none left to ask. The node's files are listed once a start, at its first sweep. A file under no
// live library folder is passed over.
func (admin *Admin) readAgainOlderProbesOn(ctx context.Context, nodeID int64) (int, error) {
	if !admin.olderProbes.isListed[nodeID] {
		files, err := admin.filesOwingAProbe(ctx, nodeID)
		if err != nil {
			return 0, err
		}
		admin.olderProbes.toAskBy[nodeID], admin.olderProbes.isListed[nodeID] = files, true
	}
	for {
		toAsk := admin.olderProbes.toAskBy[nodeID]
		if len(toAsk) == 0 {
			return 0, nil
		}
		files := toAsk[:min(len(toAsk), olderProbesAtOnce)]
		admin.olderProbes.toAskBy[nodeID] = toAsk[len(files):]
		asked, err := admin.askToReadAgain(ctx, nodeID, files)
		if err != nil || asked > 0 {
			return asked, err
		}
	}
}

// filesOwingAProbe are the files on a node whose kept probe a probe raise since concerns
// (raises.Owed, by the facts the older probe holds, D649 §2), in the order owed work is made
// (FilesByUse, D649 §4); a kept probe that cannot be read is read again too. Each kept probe older
// than the newest is decoded once.
func (admin *Admin) filesOwingAProbe(ctx context.Context, nodeID int64) ([]owedProbe, error) {
	rows, err := admin.database.Read().ListFilesProbedBefore(ctx, sqlcgen.ListFilesProbedBeforeParams{
		NodeID: nodeID, ProbeVersion: int64(admin.raises.Newest(raises.Probe)),
	})
	if err != nil {
		return nil, fmt.Errorf("list the files an older probe read on node %d: %w", nodeID, err)
	}
	var owing []owedProbe
	for _, row := range rows {
		if isOwed, readsMedia := admin.owesAProbe(row.ProbeJSON); isOwed {
			owing = append(owing, owedProbe{ListFilesProbedBeforeRow: row, readsMedia: readsMedia})
		}
	}
	if len(owing) == 0 {
		return nil, nil
	}
	order, err := FilesByUse(ctx, admin.database, admin.intSettings())
	if err != nil {
		return nil, err
	}
	SortByUse(owing, order, func(row owedProbe) int64 { return row.ID })
	return owing, nil
}

// SortByUse sorts things of files in the order of use (FilesByUse's order), each by its file's id
// (fileOf); a thing of a file the order does not hold, no library covering it, keeps its place
// after the rest.
func SortByUse[Thing any](things []Thing, order []int64, fileOf func(Thing) int64) {
	rank := make(map[int64]int, len(order))
	for place, fileID := range order {
		rank[fileID] = place
	}
	rankOf := func(thing Thing) int {
		if place, isRanked := rank[fileOf(thing)]; isRanked {
			return place
		}
		return len(order)
	}
	slices.SortStableFunc(things, func(one, other Thing) int { return cmp.Compare(rankOf(one), rankOf(other)) })
}

// owesAProbe is whether a file whose kept probe is probeJSON owes a probe: a raise newer than its
// probe's version concerns it, by what that probe knew, or the probe cannot be read; and whether its
// reading again reads the media: a raise owed reads it (raises.Set.ReadsMedia), or the probe is a disc's
// title, read from the disc, or cannot be read (D868 §2).
func (admin *Admin) owesAProbe(probeJSON string) (isOwed, readsMedia bool) {
	probe, err := DecodeProbe(probeJSON)
	if err != nil {
		return true, true
	}
	facts, err := raises.FactsOf(probe)
	if err != nil {
		return true, true
	}
	isOwed = admin.raises.Owed(raises.Probe, facts, probe.Version)
	return isOwed, probe.Format.Disc != nil || admin.raises.ReadsMedia(raises.Probe, facts, probe.Version)
}

// CountFilesOwingAProbe counts the files whose kept probe a probe raise since concerns, on every
// node: what a start logs as owed (raises.OwedWork, D649 §6). It decodes each probe older than the
// newest once.
func (admin *Admin) CountFilesOwingAProbe(ctx context.Context) (int, error) {
	rows, err := admin.database.Read().ListFilesProbedBefore(ctx, sqlcgen.ListFilesProbedBeforeParams{
		NodeID: 0, ProbeVersion: int64(admin.raises.Newest(raises.Probe)),
	})
	if err != nil {
		return 0, fmt.Errorf("list the files an older probe read: %w", err)
	}
	owes := map[int64]bool{}
	for _, row := range rows {
		if _, isWeighed := owes[row.ID]; !isWeighed {
			owes[row.ID], _ = admin.owesAProbe(row.ProbeJSON)
		}
	}
	count := 0
	for _, isOwed := range owes {
		if isOwed {
			count++
		}
	}
	return count, nil
}

// UseProbeReads sets the queue a file whose probe is read again from its output alone is queued on
// (jobs.KindReadProbe, D868 §2); none set reads every file again by a scan.
func (admin *Admin) UseProbeReads(queue LookQueue) { admin.probeReads = queue }

// UseRaises sets the raises the admin reads the probe's versions from; none set reads the shipped
// ones (raises.Set). The core gives it the assembly's (assembly.Parts.Raises), a test's raise among them.
func (admin *Admin) UseRaises(set raises.Set) { admin.raises = set }

// intSettings are the settings the order of use reads: the admin's, or their starting values.
func (admin *Admin) intSettings() IntSettings {
	if admin.settings == nil {
		return StartingSettings{}
	}
	return admin.settings
}

// askToReadAgain asks the files whose reading again reads only their output a read of the probe each
// (askToReadProbes), and, for each live library folder on a node holding any of the rest, the
// innermost first, a background scan of the one folder in it holding them, reading them again; and
// says how many it asked.
func (admin *Admin) askToReadAgain(ctx context.Context, nodeID int64, files []owedProbe) (int, error) {
	asked, files, err := admin.askToReadProbes(ctx, files)
	if err != nil || len(files) == 0 {
		return asked, err
	}
	roots, err := admin.database.Read().ListLiveRootPathsOnNode(ctx, nodeID)
	if err != nil {
		return 0, fmt.Errorf("list node %d's library folders: %w", nodeID, err)
	}
	byRoot := map[string][]filePlace{}
	for _, file := range files {
		for _, root := range roots { // longest first: the innermost folder holding it
			if _, under := RelativeToRoot([]byte(file.Path), root); under {
				byRoot[root] = append(byRoot[root], filePlace{nodeID: nodeID, path: file.Path})
				break
			}
		}
	}
	for _, root := range roots {
		scope, readAgain, holdsAny := filesUnder(nodeID, root, byRoot[root])
		if !holdsAny {
			continue
		}
		err := admin.scans.RequestReadingAgain(ctx, nodeID, root, scope, readAgain, jobs.PriorityBackground)
		if err != nil {
			return asked, err
		}
		admin.log().InfoContext(ctx, "files an older probe read are read again", slogx.EventKey, "olderProbesReadAgain",
			"nodeId", nodeID, "rootId", nodes.FolderID(ctx, admin.database, admin.log(), nodeID, root),
			"isScoped", scope != wholeRoot, "fileCount", len(readAgain),
			"probeVersion", admin.raises.Newest(raises.Probe))
		asked += len(readAgain)
	}
	return asked, nil
}

// askToReadProbes queues a read of the probe (jobs.KindReadProbe), in the background, of each of files
// whose reading again reads only the output ffprobe wrote of it (D868 §2), and says how many it asked
// and the rest, which read the media; with no queue (UseProbeReads), every file is of the rest.
func (admin *Admin) askToReadProbes(ctx context.Context, files []owedProbe) (int, []owedProbe, error) {
	if admin.probeReads == nil {
		return 0, files, nil
	}
	var requests []jobs.Request
	var rest []owedProbe
	for _, file := range files {
		if file.readsMedia {
			rest = append(rest, file)
			continue
		}
		requests = append(requests, jobs.Request{
			Kind: jobs.KindReadProbe, Target: jobs.Target{FileID: file.ID}, Priority: jobs.PriorityBackground,
			Reason: "a probe raise reads it again from what ffprobe wrote of it (D868 §2)",
		})
	}
	if len(requests) == 0 {
		return 0, rest, nil
	}
	if _, err := admin.probeReads.EnqueueBatch(ctx, requests); err != nil {
		return 0, nil, fmt.Errorf("queue the probes read again from their output: %w", err)
	}
	admin.log().InfoContext(ctx, "files an older probe read are read again from their output",
		slogx.EventKey, "olderProbesReadFromOutput", "fileCount", len(requests),
		"probeVersion", admin.raises.Newest(raises.Probe))
	return len(requests), rest, nil
}
