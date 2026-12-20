package leak_test

import (
	"testing"

	"words-are-hard/internal/leak"
)

func TestLeaks(t *testing.T) {
	for _, tc := range []struct {
		word, definition string
		want             bool
	}{
		{"feloniously", "In a felonious manner.", true},
		{"unexplored", "Which has not been explored.", true},
		{"spearhead", "The pointed end of a SPEAR.", true},
		{"gibber", "Gibberish, unintelligible speech.", true},
		{"melodic", "Of, relating to, or having melody.", true},
		{"messily", "In a messy manner.", true},
		{"shipbuilding", "The construction of ships.", true},
		{"bedpan", "A shallow pan for the sick.", true},
		{"elk", "One of several large deer; elks.", true},
		{"éclat", "Great éclat.", true},
		{"éclairs", "More than one éclair.", true},
		{"ox", "An ox.", true},
		{"merry-go-round", "A round ride.", true},

		{"lacuna", "A gap or missing part, especially in a text or an argument.", false},
		{"bathe", "To wash the body.", false},    // filler
		{"smother", "To stop other air.", false}, // filler
		{"mother", "There she is.", false},       // filler
		{"separate", "Like a par.", false},       // three letters in the middle
		{"oxide", "An ox.", false},               // too short to mean anything
		{"élan", "Élève.", false},
		{"lacuna", "", false},
	} {
		if got := leak.Leaks(tc.word, tc.definition); got != tc.want {
			t.Errorf("Leaks(%q, %q) = %v, want %v", tc.word, tc.definition, got, tc.want)
		}
	}
}
