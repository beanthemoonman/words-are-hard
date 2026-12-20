// Package store owns the vocab.db schema and how the file is opened.
package store

import (
	"database/sql"
	_ "embed"
	"errors"
	"fmt"
	"io/fs"
	"os"

	_ "modernc.org/sqlite"
)

//go:embed schema.sql
var schema string

// Create replaces the file at path with an empty database stamped with dataBuild.
func Create(path, dataBuild string) (*sql.DB, error) {
	if err := os.Remove(path); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return nil, err
	}
	db, err := sql.Open("sqlite", path)
	if err != nil {
		return nil, err
	}
	if _, err := db.Exec(schema); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("apply schema: %w", err)
	}
	if _, err := db.Exec("INSERT INTO meta (data_build) VALUES (?)", dataBuild); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("stamp data build: %w", err)
	}
	return db, nil
}

// DataBuild returns the id builddata stamped into the file.
func DataBuild(db *sql.DB) (id string, err error) {
	err = db.QueryRow("SELECT data_build FROM meta").Scan(&id)
	return id, err
}
