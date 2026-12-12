# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: make check's two parts, and the targets a turn's end runs them by: the quick part, which
# ABOUTME: blocks the turn, and the browser steps, which the Stop hook runs after it in the background (D681).

# The quick part: everything of make check but its two browser steps.
.PHONY: check-turn-steps
check-turn-steps:
	@# Room on the disk first, the caches trimmed to their caps (the disk-full review, 2026-10-28).
	@$(PYTHON) scripts/disk_guard.py
	@# A new worktree's type builds from the main checkout's, so its first type check is warm.
	@$(PYTHON) scripts/seed_worktree.py
	@# The tree as the gate starts: only that tree, unchanged at the end, is recorded as passed.
	@$(PYTHON) scripts/check_stamp.py begin
	@$(MAKE) --no-print-directory -j$(CHECK_JOBS) --output-sync=target check-parallel
	@# The tree this part passed on, which the browser steps' pass in the background counts for.
	@$(PYTHON) scripts/check_stamp.py write-turn

# The browser steps: the two slowest of make check, 124 s and 145 s a median when they run (the test
# audit of 2026-12-12). A pass is recorded only on the tree the quick part began on, unchanged.
.PHONY: check-browser-steps
check-browser-steps:
	@# The browser-mode tests after the rest, never beside it: beside a cold Go build their Firefox
	@# failed to connect in vitest's 60 s twice, and they took 65 s for 10 s of tests (2026-10-20).
	@$(MAKE) --no-print-directory web-test-browser
	@# Then the end-to-end specs a change to the web client reaches, both passes, alone as well.
	@$(MAKE) --no-print-directory test-e2e-reached
	@$(PYTHON) scripts/check_stamp.py write

.PHONY: check-turn check-turn-verbose check-browser check-browser-verbose
check-turn: hooks ## The turn's gate: make check's quick part, which the Stop hook blocks the turn on (D681)
	@if $(PYTHON) scripts/run_gate.py --hops check-turn; then exec $(PYTHON) scripts/in_dev_image.py check-turn; \
	  else $(GATE_LOCK) --as check $(PYTHON) scripts/quiet_gate.py --fail-fast "make check-turn" check-turn-verbose; fi

check-turn-verbose: check-tools web-deps go-warm
	@$(MAKE) --no-print-directory check-turn-steps

check-browser: hooks ## make check's two browser steps on the tree its quick part passed on: the Stop hook's background run (D681)
	@if $(PYTHON) scripts/run_gate.py --hops check-browser; then exec $(PYTHON) scripts/in_dev_image.py check-browser; \
	  else $(GATE_LOCK) --as check $(PYTHON) scripts/quiet_gate.py "make check-browser" check-browser-verbose; fi

check-browser-verbose: web-deps
	@$(MAKE) --no-print-directory check-browser-steps
