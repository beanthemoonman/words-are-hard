package main

import (
	"testing"
	"time"

	"words-are-hard/internal/pipeline"
)

func TestBuildIDFollowsContent(t *testing.T) {
	day := time.Date(2026, 12, 20, 23, 0, 0, 0, time.UTC)
	result := func(gloss string) *pipeline.Result {
		return &pipeline.Result{Words: []pipeline.Word{{Slug: "a", Gloss: gloss}}}
	}
	first := buildID(day, result("one"))
	if first != buildID(day, result("one")) {
		t.Error("same content gave two ids")
	}
	if first == buildID(day, result("two")) {
		t.Error("changed content kept its id")
	}
	if len(first) != len("2026-12-20.")+12 || first[:11] != "2026-12-20." {
		t.Errorf("id = %q", first)
	}
}
