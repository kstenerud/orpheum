# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: The parts of `make check` that CI runs as jobs of their own, each a target a developer
# ABOUTME: runs here too, so that one push shows every part's failures (D680).

# make check's quick steps but the web client's: its lints, generators' checks and the Go tests.
# check-parallel runs them beside check-web-parallel; CI runs each of the two as a job.
.PHONY: check-quick-steps check-quick
check-quick-steps: check-generated check-docs check-status check-scripts check-source check-deps check-claims check-media-names check-e2e-strings check-storage-keys check-tests-read-code check-layout-repeats check-architecture check-go
check-quick: check-tools web-deps go-warm ## make check's lints and Go tests without the web client's checks: one of CI's jobs (D680)
	@$(MAKE) --no-print-directory -j$(CHECK_JOBS) --output-sync=target check-quick-steps

.PHONY: check-layout-repeats
check-layout-repeats: ## No CSS rule sets exactly what the layout parts Cluster or Stack set, but the listed ones (D716 §4)
	@$(PYTHON) scripts/check_layout_repeats.py
