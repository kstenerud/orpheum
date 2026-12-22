// SPDX-License-Identifier: AGPL-3.0-or-later

package problemreport

import (
	"context"
	"fmt"
	"strings"

	"github.com/kstenerud/orpheum/internal/store"
)

// Folder is a folder on a node by the id the log names it by at INFO and above, rootId
// (proposals-2026-12-02 E1): a node's configured root or a library folder alike.
type Folder struct {
	ID       int64
	NodeName string
	Path     string
}

// AddFolders sets report's Folders to every folder of the live nodes the database holds, so a reader
// joins a line's rootId to its folder; an id is never reused, so a report's older lines join too.
func AddFolders(ctx context.Context, database *store.Database, report *Report) error {
	rows, err := database.Read().ListNodeFolders(ctx)
	if err != nil {
		return fmt.Errorf("list the folders a problem report names: %w", err)
	}
	report.Folders = make([]Folder, 0, len(rows))
	for _, row := range rows {
		report.Folders = append(report.Folders, Folder{ID: row.ID, NodeName: row.NodeName, Path: row.NodePath})
	}
	return nil
}

// folderModel is one folder, its node's name and its path made safe.
type folderModel struct {
	id         int64
	node, path text
}

func (builder *builder) folders(folders []Folder) []folderModel {
	models := make([]folderModel, 0, len(folders))
	for _, each := range folders {
		models = append(models, folderModel{
			id: each.ID, node: builder.person(KindNode, each.NodeName), path: named(builder.nameValue(each.Path)),
		})
	}
	return models
}

// foldersSection lists the folders by id, node and path, the path tagged in the shareable form as
// every path is; a report with none has no section.
func (built *model) foldersSection(out *strings.Builder) {
	if len(built.folders) == 0 {
		return
	}
	writeLines(out, "## Folders", "", "A line's `rootId` is the id of a folder here.", "",
		"| Id | Node | Path |", "| --- | --- | --- |")
	for _, each := range built.folders {
		writeLines(out, fmt.Sprintf("| %d | %s | %s |", each.id, cell(each.node.read(built.options)),
			cell(each.path.read(built.options))))
	}
	writeLines(out, "")
}
