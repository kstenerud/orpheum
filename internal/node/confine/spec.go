// SPDX-License-Identifier: AGPL-3.0-or-later

package confine

import (
	"encoding/json"
	"errors"
	"fmt"
	"path/filepath"

	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// The mechanisms, as the node's report names them (cut-a §7).
const (
	MechanismLandlock = "landlock"
	MechanismSeccomp  = "seccomp"
)

// ShimArgument is the first argument that makes orpheum the shim: it confines itself with a Spec
// and becomes the tool (D193 §4). It is not a subcommand anyone types, so the usage leaves it out.
const ShimArgument = "__confined-exec"

// Access is what one FFmpeg run may touch beyond the tool itself and the system's libraries: the
// files or directories it reads, the directories it writes, and whether it uses the GPU, for a
// hardware encode (cut-a §6, §7): its device nodes, and the /sys and /proc files that describe
// them. Anything else under Landlock is refused.
//
// KernelCache is a folder the run reads and writes as NVIDIA's compiled-kernel cache, which it is
// told of as CUDA_CACHE_PATH, the one variable a tool's environment can carry (Environment): without
// it scale_cuda compiles its kernel at every start, 2.5 s before the first picture (D663 §3,
// idiosyncrasies.md). Empty for every run but NVENC's decoded on its card.
type Access struct {
	Read        []string `json:"read,omitempty"`
	Write       []string `json:"write,omitempty"`
	UsesGPU     bool     `json:"usesGpu,omitempty"`
	KernelCache string   `json:"kernelCache,omitempty"`
}

// cudaCachePath is the variable that names NVIDIA's compiled-kernel cache to a process.
const cudaCachePath = "CUDA_CACHE_PATH"

// Environment is the whole environment a run's tool starts with: its kernel cache's folder, when it
// has one, and nothing else, never the node's own (D204). A closed list: no caller names a variable.
func (access Access) Environment() []string {
	if access.KernelCache == "" {
		return []string{}
	}
	return []string{cudaCachePath + "=" + access.KernelCache}
}

// Spec is one confined run: the tool, its arguments, and its access.
type Spec struct {
	Tool      string   `json:"tool"`
	Arguments []string `json:"arguments"`
	Access    Access   `json:"access"`
}

// State is one mechanism on this machine: in force, or not, why, and what would put it there.
type State struct {
	Mechanism string
	IsInForce bool
	// CauseCode names why it is not in force, from a closed set a client puts in its viewer's words.
	CauseCode string
	Reason    string
	Remedy    string
}

// The causes a mechanism is not in force (D112).
const (
	CauseDisabledAtBoot   = "disabledAtBoot"
	CauseKernelWithout    = "kernelWithout"
	CauseBlockedByRuntime = "blockedByRuntime"
	CauseNotLinux         = "notLinux"
	// CauseArchitectureUnwritten is a mechanism not yet written for the machine's architecture.
	CauseArchitectureUnwritten = "architectureUnwritten"
	CauseUnexplained           = "unexplained"
)

// IsMissingFromKernel is whether the mechanism is not in force because the machine's kernel lacks
// it: too old, built without it, or not switched on at boot (Landlock's LSM not listed). That is old
// hardware, not a fault, and the node runs without it (D454 §3). A mechanism the kernel has that
// cannot be put in force (a runtime blocking it, an answer the node cannot explain) is not missing
// from the kernel, nor is one not written for the machine's architecture.
func (state State) IsMissingFromKernel() bool {
	return !state.IsInForce && (state.CauseCode == CauseKernelWithout || state.CauseCode == CauseDisabledAtBoot)
}

// IsConfined is whether every mechanism is in force.
func IsConfined(states []State) bool {
	for _, state := range states {
		if !state.IsInForce {
			return false
		}
	}
	return len(states) > 0
}

// EncodeSpec is a spec as the shim's argument carries it.
func EncodeSpec(spec Spec) (string, error) {
	paths := append(append([]string{spec.Tool}, spec.Access.Read...), spec.Access.Write...)
	if spec.Access.KernelCache != "" {
		paths = append(paths, spec.Access.KernelCache)
	}
	for _, path := range paths {
		if !filepath.IsAbs(path) {
			return "", fmt.Errorf("a confined run names absolute paths, not %q", path)
		}
	}
	encoded, err := json.Marshal(spec)
	if err != nil {
		return "", fmt.Errorf("encode a confined run: %w", err)
	}
	return string(encoded), nil
}

// ErrNotConfined is a mechanism the kernel offers that could not be put in force: the shim then
// refuses to run the tool rather than run it with less than the node reported.
var ErrNotConfined = errors.New("could not confine the run")

// Shim confines this process with the encoded spec and becomes its tool; it returns only when it
// could not. The caller is orpheum's main, before anything else runs.
func Shim(encoded string) error {
	var spec Spec
	if err := strictjson.Unmarshal([]byte(encoded), &spec); err != nil {
		return fmt.Errorf("read a confined run: %w", err)
	}
	return confineAndExec(spec)
}
