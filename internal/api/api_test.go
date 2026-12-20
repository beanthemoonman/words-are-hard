package api_test

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"

	"words-are-hard/internal/api"
)

func TestCardJSONMatchesDesignSample(t *testing.T) {
	const sample = `{
  "slug": "lacuna", "lemma": "lacuna", "pos": "noun", "ipa": "/ləˈkjuːnə/",
  "band": 2, "bandLabel": "rare", "score": 32,
  "definition": "A gap or missing part, especially in a text or an argument.",
  "decoys": ["To bask in the sun."],
  "example": "The diary has a lacuna covering the whole summer.",
  "etymology": "From Latin lacuna, 'hollow, pool'.",
  "related": [{"slug": "hiatus", "kind": "synonym"}, {"slug": "gap", "kind": "broader"}],
  "source": "https://en.wiktionary.org/wiki/lacuna", "dataBuild": "2026-12-01.a3f9c1"
}`

	var card api.Card
	if err := json.Unmarshal([]byte(sample), &card); err != nil {
		t.Fatal(err)
	}
	if card.Slug != "lacuna" || card.Band != api.BandRare || card.BandLabel != api.BandLabelRare || card.Score != 32 {
		t.Fatalf("decoded card = %+v", card)
	}
	if card.IPA == nil || *card.IPA != "/ləˈkjuːnə/" {
		t.Fatalf("ipa = %v", card.IPA)
	}
	if card.Related[0] != (api.RelatedLink{Slug: "hiatus", Kind: api.KindSynonym}) {
		t.Fatalf("related = %+v", card.Related)
	}

	encoded, err := json.Marshal(card)
	if err != nil {
		t.Fatal(err)
	}
	var got map[string]any
	if err := json.Unmarshal(encoded, &got); err != nil {
		t.Fatal(err)
	}
	want := map[string]any{
		"slug": "lacuna", "lemma": "lacuna", "pos": "noun", "ipa": "/ləˈkjuːnə/",
		"band": float64(2), "bandLabel": "rare", "score": float64(32),
		"definition": "A gap or missing part, especially in a text or an argument.",
		"decoys":     []any{"To bask in the sun."},
		"example":    "The diary has a lacuna covering the whole summer.",
		"etymology":  "From Latin lacuna, 'hollow, pool'.",
		"related": []any{
			map[string]any{"slug": "hiatus", "kind": "synonym"},
			map[string]any{"slug": "gap", "kind": "broader"},
		},
		"source": "https://en.wiktionary.org/wiki/lacuna", "dataBuild": "2026-12-01.a3f9c1",
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("json = %s\nwant %+v\ngot  %+v", encoded, want, got)
	}
}

func TestCardNullableFieldsMarshalAsNull(t *testing.T) {
	card := api.Card{
		Slug: "gap", Lemma: "gap", Pos: "noun", Band: api.BandUncommon,
		BandLabel: api.BandLabelUncommon, Score: 16,
		Definition: "An opening or unfilled space between things.",
		Related:    []api.RelatedLink{},
		Source:     "https://en.wiktionary.org/wiki/gap", DataBuild: "2026-12-01.a3f9c1",
	}
	encoded, err := json.Marshal(card)
	if err != nil {
		t.Fatal(err)
	}
	var got map[string]json.RawMessage
	if err := json.Unmarshal(encoded, &got); err != nil {
		t.Fatal(err)
	}
	for _, field := range []string{"ipa", "example", "etymology"} {
		if string(got[field]) != "null" {
			t.Errorf("%s = %s, want null", field, got[field])
		}
	}
	if string(got["related"]) != "[]" {
		t.Errorf("related = %s, want []", got["related"])
	}
}

func TestRelatedAndErrorResponses(t *testing.T) {
	body, err := json.Marshal(api.RelatedResponse{
		Slug:    "lacuna",
		Related: []api.RelatedLink{{Slug: "hiatus", Kind: api.KindSynonym}},
	})
	if err != nil {
		t.Fatal(err)
	}
	if string(body) != `{"slug":"lacuna","related":[{"slug":"hiatus","kind":"synonym"}]}` {
		t.Errorf("related response = %s", body)
	}

	body, err = json.Marshal(api.ErrorResponse{Error: "not found"})
	if err != nil {
		t.Fatal(err)
	}
	if string(body) != `{"error":"not found"}` {
		t.Errorf("error response = %s", body)
	}
}

func TestBandContract(t *testing.T) {
	bands := []int{api.BandUncommon, api.BandRare, api.BandObscure}
	for i, band := range bands {
		if band != i+1 {
			t.Errorf("band %d = %d, want %d", i, band, i+1)
		}
	}
	for _, label := range []string{api.BandLabelUncommon, api.BandLabelRare, api.BandLabelObscure} {
		if label != strings.ToLower(label) {
			t.Errorf("label %q is not lowercase", label)
		}
	}
}
