// Package api defines the JSON contract shared by the server handlers and the web app.
package api

const (
	BandUncommon = 1
	BandRare     = 2
	BandObscure  = 3

	BandLabelUncommon = "uncommon"
	BandLabelRare     = "rare"
	BandLabelObscure  = "obscure"

	KindSynonym = "synonym"
	KindBroader = "broader"
)

type RelatedLink struct {
	Slug string `json:"slug"`
	Kind string `json:"kind"`
}

type Card struct {
	Slug       string        `json:"slug"`
	Lemma      string        `json:"lemma"`
	Pos        string        `json:"pos"`
	IPA        *string       `json:"ipa"`
	Band       int           `json:"band"`
	BandLabel  string        `json:"bandLabel"`
	Score      int           `json:"score"`
	Definition string        `json:"definition"`
	Decoys     []string      `json:"decoys"` // wrong definitions for guess mode, at most 3
	Example    *string       `json:"example"`
	ExampleRef *string       `json:"exampleRef,omitempty"`
	Etymology  *string       `json:"etymology"`
	Related    []RelatedLink `json:"related"`
	Source     string        `json:"source"`
	DataBuild  string        `json:"dataBuild"`
}

type RelatedResponse struct {
	Slug    string        `json:"slug"`
	Related []RelatedLink `json:"related"`
}

type ErrorResponse struct {
	Error string `json:"error"`
}
