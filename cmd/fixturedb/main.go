// Command fixturedb writes the small deterministic vocab.db used by tests and E2E.
package main

import (
	"flag"
	"log"

	"words-are-hard/internal/fixture"
)

func main() {
	out := flag.String("out", "data/fixture.db", "database to write")
	flag.Parse()

	db, err := fixture.Create(*out)
	if err != nil {
		log.Fatal(err)
	}
	if err := db.Close(); err != nil {
		log.Fatal(err)
	}
	log.Printf("wrote %s (%s)", *out, fixture.DataBuild)
}
