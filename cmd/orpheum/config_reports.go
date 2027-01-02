// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"fmt"

	"github.com/kstenerud/orpheum/internal/core/discovery"
	"github.com/kstenerud/orpheum/internal/core/reportsend"
)

// ReportsConfig is where an admin's reports go when they send one to the project (D920 §4).
type ReportsConfig struct {
	// SendTo is the base address of the Connect reports are sent to, "https://api.example.com"; empty
	// sends to production's, discovery.Suggested's ReportsTo. Staging names its own.
	SendTo string `toml:"send_to"`
}

// reportsConfigKeys are the core's [reports] keys, in the order the file is written.
func reportsConfigKeys() []configKey {
	return []configKey{
		{
			tableReports, "send_to", `""`,
			"the base address of the project's Connect an admin's reports are sent to, " +
				"\"https://api.example.com\"; empty sends to production's (D920 §4)",
		},
	}
}

// sendTo is the base address reports are sent to: the config's, or production's when it names none.
func (reports ReportsConfig) sendTo() string {
	if reports.SendTo == "" {
		return discovery.Suggested().ReportsTo
	}
	return reports.SendTo
}

// check refuses an address reports cannot be sent to.
func (reports ReportsConfig) check() error {
	if reports.SendTo == "" {
		return nil
	}
	if err := reportsend.CheckBase(reports.SendTo); err != nil {
		return fmt.Errorf("reports.send_to: %w", err)
	}
	return nil
}
