# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: The gates' reports on themselves, included from the Makefile: how long each check type took,
# ABOUTME: and the day's audit of each (scripts/gate_runs.py, scripts/gate_audit.py).

# How long make check, check-pr and spot have taken, run by run, against their budgets, and the steps
# that took them over (scripts/gate_runs.py; the owner, 2026-11-21: they "keep dev loop velocity high").
.PHONY: gate-times
gate-times: ## How long make check, check-pr and spot took over the last DAYS (default 7), against their budgets
	@$(PYTHON) scripts/gate_runs.py $(if $(DAYS),--days $(DAYS))

# The day's audit of one check type, which its first run of a day says is due (scripts/gate_audit.py).
.PHONY: gate-audit
gate-audit: ## A check type's runs of the last day laid out for its audit: TARGET=check|check-turn|check-browser|check-pr|spot
	@$(PYTHON) scripts/gate_audit.py $(or $(TARGET),$(error give TARGET=, the check type to audit))
