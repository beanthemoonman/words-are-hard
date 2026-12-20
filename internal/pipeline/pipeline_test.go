package pipeline_test

import (
	"database/sql"
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"strconv"
	"strings"
	"testing"

	_ "modernc.org/sqlite"

	"words-are-hard/internal/pipeline"
)

func TestParseFreqTiesShareARank(t *testing.T) {
	tsv := "Word\tFREQcount\tCDcount\tFREQlow\r\n" +
		"Common\t500\t99\t500\r\n" +
		"tieA\t100\t98\t100\r\n" +
		"tieB\t100\t90\t100\r\n" +
		"low\t1\t1\t1\r\n"
	ranks, err := pipeline.ParseFreq(strings.NewReader(tsv))
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]int{"common": 1, "tiea": 2, "tieb": 2, "low": 4}
	if len(ranks) != len(want) {
		t.Fatalf("ranks = %v", ranks)
	}
	for word, rank := range want {
		if ranks[word] != rank {
			t.Errorf("rank[%q] = %d, want %d", word, ranks[word], rank)
		}
	}
}

func TestParseFreqRejectsBadInput(t *testing.T) {
	for name, input := range map[string]string{
		"missing columns": "foo\tbar\na\t1\n",
		"bad count":       "Word\tFREQcount\tFREQlow\na\tnope\t1\n",
		"negative count":  "Word\tFREQcount\tFREQlow\na\t-1\t1\n",
		"no lowercase":    "Word\tFREQcount\na\t1\n",
		"bad lowercase":   "Word\tFREQcount\tFREQlow\na\t1\tx\n",
		"short row":       "Word\tFREQcount\tFREQlow\na\t1\n",
		"empty":           "",
	} {
		if _, err := pipeline.ParseFreq(strings.NewReader(input)); err == nil {
			t.Errorf("%s: expected error", name)
		}
	}
}

func TestBandCutoffsAndScore(t *testing.T) {
	cases := []struct {
		rank int
		band int
	}{
		{14999, 0},
		{15000, pipeline.BandUncommon},
		{29999, pipeline.BandUncommon},
		{30000, pipeline.BandRare},
		{59999, pipeline.BandRare},
		{60000, pipeline.BandObscure},
		{74286, pipeline.BandObscure},
	}
	for _, tc := range cases {
		if got := pipeline.BandForRank(tc.rank); got != tc.band {
			t.Errorf("BandForRank(%d) = %d, want %d", tc.rank, got, tc.band)
		}
	}
	if got := pipeline.Score(15500); got != 16 {
		t.Errorf("Score(15500) = %d, want 16", got)
	}
	if got := pipeline.Score(31500); got != 32 {
		t.Errorf("Score(31500) = %d, want 32", got)
	}
}

func TestAssignBandsContiguousAndSorted(t *testing.T) {
	words := []pipeline.Word{
		{Slug: "rare-b", Lemma: "rare-b", FreqRank: 45000},
		{Slug: "obscure-a", Lemma: "obscure-a", FreqRank: 65000},
		{Slug: "common-b", Lemma: "common-b", FreqRank: 25000},
		{Slug: "rare-a", Lemma: "rare-a", FreqRank: 31000},
		{Slug: "common-a", Lemma: "common-a", FreqRank: 15000},
	}
	if err := pipeline.AssignBands(words); err != nil {
		t.Fatal(err)
	}
	want := []struct {
		slug  string
		band  int
		seq   int
		score int
	}{
		{"common-a", 1, 1, 15},
		{"common-b", 1, 2, 25},
		{"rare-a", 2, 1, 31},
		{"rare-b", 2, 2, 45},
		{"obscure-a", 3, 1, 65},
	}
	for i, w := range want {
		if words[i].Slug != w.slug || words[i].Band != w.band || words[i].BandSeq != w.seq || words[i].Score != w.score {
			t.Errorf("words[%d] = %+v, want %+v", i, words[i], w)
		}
	}

	emptyBand := []pipeline.Word{
		{Slug: "a", FreqRank: 16000},
		{Slug: "b", FreqRank: 32000},
	}
	if err := pipeline.AssignBands(emptyBand); err == nil {
		t.Error("expected error for empty band")
	}
	below := []pipeline.Word{{Slug: "a", FreqRank: 14999}}
	if err := pipeline.AssignBands(below); err == nil {
		t.Error("expected error for rank below cutoff")
	}
}

func TestLoadKaikkiFiltersAndJoins(t *testing.T) {
	ranks := map[string]int{
		"keep":       15000,
		"dual":       20000,
		"second":     25000,
		"proper":     16000,
		"archaic":    17000,
		"obsolete":   18000,
		"slang":      19000,
		"vulgar":     21000,
		"form":       22000,
		"two words":  23000,
		"too common": 14999,
		"badgloss":   24000,
		"dresden":    26000,
		"polish":     27000,
		"formfirst":  28000,
		"acronym":    29000,
	}
	lines := []string{
		`{"word":"keep","lang_code":"en","pos":"noun","etymology_text":"from Latin","sounds":[{"ipa":"/kiːp/"}],"senses":[{"glosses":["To hold."],"examples":[{"text":"Keep this."}]}]}`,
		`{"word":"dual","lang_code":"en","pos":"noun","senses":[{"glosses":["First noun sense."]}]}`,
		`{"word":"dual","lang_code":"en","pos":"verb","senses":[{"glosses":["Second verb sense."]}]}`,
		`{"word":"second","lang_code":"en","pos":"adj","senses":[{"tags":["slang"],"glosses":["Slang sense."]},{"glosses":["Modern sense."]}]}`,
		`{"word":"proper","lang_code":"en","pos":"name","senses":[{"glosses":["A place."]}]}`,
		`{"word":"archaic","lang_code":"en","pos":"noun","senses":[{"tags":["archaic"],"glosses":["Old."]}]}`,
		`{"word":"obsolete","lang_code":"en","pos":"noun","senses":[{"tags":["obsolete"],"glosses":["Gone."]}]}`,
		`{"word":"slang","lang_code":"en","pos":"noun","senses":[{"tags":["slang"],"glosses":["Cool."]}]}`,
		`{"word":"vulgar","lang_code":"en","pos":"noun","senses":[{"tags":["vulgar"],"glosses":["Rude."]}]}`,
		`{"word":"form","lang_code":"en","pos":"verb","senses":[{"tags":["form-of"],"glosses":["Plural of x."]}]}`,
		`{"word":"form","lang_code":"en","pos":"verb","senses":[{"form_of":[{"word":"x"}],"glosses":["Form of x."]}]}`,
		`{"word":"two words","lang_code":"en","pos":"noun","senses":[{"glosses":["Phrase."]}]}`,
		`{"word":"too common","lang_code":"en","pos":"noun","senses":[{"glosses":["No."]}]}`,
		`{"word":"too common","lang_code":"en","pos":"noun","senses":[{"glosses":["No."]}]}`,
		`{"word":"badgloss","lang_code":"en","pos":"noun","senses":[{"glosses":["  "]}]}`,
		`{"word":"keep","lang_code":"fr","pos":"noun","senses":[{"glosses":["French."]}]}`,
		`{"word":"absent","lang_code":"en","pos":"noun","senses":[{"glosses":["Not ranked."]}]}`,
		`{"word":"Dresden","lang_code":"en","pos":"name","senses":[{"glosses":["A city."]}]}`,
		`{"word":"Dresden","lang_code":"en","pos":"noun","senses":[{"glosses":["A kind of china."]}]}`,
		`{"word":"Polish","lang_code":"en","pos":"name","senses":[{"glosses":["A language."]}]}`,
		`{"word":"polish","lang_code":"en","pos":"verb","senses":[{"glosses":["To shine."]}]}`,
		`{"word":"formfirst","lang_code":"en","pos":"verb","senses":[{"form_of":[{"word":"form"}],"glosses":["Past of form."]}]}`,
		`{"word":"formfirst","lang_code":"en","pos":"adj","senses":[{"glosses":["A later adjective."]}]}`,
		`{"word":"Acronym","lang_code":"en","pos":"noun","senses":[{"glosses":["Capitalized entry."]}]}`,
	}
	words, err := pipeline.LoadKaikki(strings.NewReader(strings.Join(lines, "\n")), ranks)
	if err != nil {
		t.Fatal(err)
	}
	got := map[string]pipeline.Word{}
	for _, w := range words {
		got[w.Slug] = w
	}
	if len(got) != 4 {
		t.Fatalf("got %d words (%v), want 4", len(got), got)
	}
	if got["polish"].Gloss != "To shine." {
		t.Errorf("lowercase lemma after filtered proper-noun entry = %+v", got["polish"])
	}
	keep := got["keep"]
	if keep.Pos != "noun" || keep.Gloss != "To hold." || keep.Example != "Keep this." || keep.IPA != "/kiːp/" || keep.Etymology != "from Latin" {
		t.Errorf("keep = %+v", keep)
	}
	dual := got["dual"]
	if dual.Pos != "noun" || dual.Gloss != "First noun sense." {
		t.Errorf("dual = %+v, want first entry only", dual)
	}
	second := got["second"]
	if second.Gloss != "Modern sense." {
		t.Errorf("second = %+v, want non-slang sense", second)
	}
	for _, slug := range []string{"proper", "archaic", "obsolete", "slang", "vulgar", "form", "badgloss", "dresden", "formfirst", "acronym"} {
		if _, ok := got[slug]; ok {
			t.Errorf("filtered word %q was kept", slug)
		}
	}
}

func TestLoadKaikkiMalformedLine(t *testing.T) {
	_, err := pipeline.LoadKaikki(strings.NewReader("{not json}\n"), map[string]int{"x": 16000})
	if err == nil {
		t.Fatal("expected malformed JSON error")
	}
}

func TestParseOEWNRelatedTargetFiltering(t *testing.T) {
	words := []pipeline.Word{
		{Slug: "alpha", Lemma: "alpha"},
		{Slug: "beta", Lemma: "beta"},
		{Slug: "delta", Lemma: "delta"},
	}
	xmlData := `<?xml version="1.0" encoding="UTF-8"?>
<LexicalResource>
  <Lexicon id="oewn">
    <LexicalEntry id="e-alpha"><Lemma writtenForm="alpha" partOfSpeech="n"/><Sense synset="s1"/></LexicalEntry>
    <LexicalEntry id="e-beta"><Lemma writtenForm="beta" partOfSpeech="n"/><Sense synset="s1"/></LexicalEntry>
    <LexicalEntry id="e-gamma"><Lemma writtenForm="gamma" partOfSpeech="n"/><Sense synset="s1"/></LexicalEntry>
    <LexicalEntry id="e-delta"><Lemma writtenForm="delta" partOfSpeech="n"/><Sense synset="s2"/></LexicalEntry>
    <LexicalEntry id="e-alpha-dup"><Lemma writtenForm="alpha" partOfSpeech="n"/><Sense synset="s1"/></LexicalEntry>
    <Synset id="s1" members="e-alpha e-beta e-gamma e-alpha-dup">
      <SynsetRelation relType="hypernym" target="s2"/>
      <SynsetRelation relType="hypernym" target="s-missing"/>
    </Synset>
    <Synset id="s2" members="e-delta e-absent">
      <SynsetRelation relType="hypernym" target="s1"/>
    </Synset>
  </Lexicon>
</LexicalResource>`
	related, err := pipeline.ParseOEWN(strings.NewReader(xmlData), words)
	if err != nil {
		t.Fatal(err)
	}
	got := related // ParseOEWN promises this order
	want := []pipeline.Related{
		{From: "alpha", To: "delta", Kind: "broader"},
		{From: "alpha", To: "beta", Kind: "synonym"},
		{From: "beta", To: "delta", Kind: "broader"},
		{From: "beta", To: "alpha", Kind: "synonym"},
		{From: "delta", To: "alpha", Kind: "broader"},
		{From: "delta", To: "beta", Kind: "broader"},
	}
	if len(got) != len(want) {
		t.Fatalf("related = %+v, want %+v", got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("related[%d] = %+v, want %+v", i, got[i], want[i])
		}
	}
	if _, err := pipeline.ParseOEWN(strings.NewReader("<broken"), words); err == nil {
		t.Error("expected XML error")
	}
}

func TestBuildEndToEnd(t *testing.T) {
	var freq strings.Builder
	freq.WriteString("Word\tFREQcount\tFREQlow\n")
	row := func(word string, count int) {
		freq.WriteString(word)
		freq.WriteByte('\t')
		freq.WriteString(strconv.Itoa(count))
		freq.WriteByte('\t')
		freq.WriteString(strconv.Itoa(count))
		freq.WriteByte('\n')
	}
	for i := 0; i < 14999; i++ {
		row("top"+strconv.Itoa(i), 500)
	}
	row("alpha", 400) // rank 15000, uncommon
	for i := 0; i < 14999; i++ {
		row("mid"+strconv.Itoa(i), 300)
	}
	row("beta", 200) // rank 30000, rare
	for i := 0; i < 29999; i++ {
		row("low"+strconv.Itoa(i), 150)
	}
	row("gamma", 100) // rank 60000, obscure

	kaikki := strings.Join([]string{
		`{"word":"gamma","lang_code":"en","pos":"noun","senses":[{"glosses":["Third."]}]}`,
		`{"word":"alpha","lang_code":"en","pos":"noun","senses":[{"glosses":["First."]}]}`,
		`{"word":"beta","lang_code":"en","pos":"adj","senses":[{"glosses":["Second."]}]}`,
	}, "\n")
	oewn := `<LexicalResource><Lexicon id="oewn">
		<LexicalEntry id="e-a"><Lemma writtenForm="alpha" partOfSpeech="n"/></LexicalEntry>
		<LexicalEntry id="e-b"><Lemma writtenForm="beta" partOfSpeech="n"/></LexicalEntry>
		<Synset id="s" members="e-a e-b"/>
	</Lexicon></LexicalResource>`
	res, err := pipeline.Build(pipeline.Sources{
		Kaikki: strings.NewReader(kaikki),
		Freq:   strings.NewReader(freq.String()),
		OEWN:   strings.NewReader(oewn),
	})
	if err != nil {
		t.Fatal(err)
	}
	want := []struct {
		slug  string
		rank  int
		band  int
		seq   int
		score int
	}{
		{"alpha", 15000, 1, 1, 15},
		{"beta", 30000, 2, 1, 30},
		{"gamma", 60000, 3, 1, 60},
	}
	if len(res.Words) != len(want) {
		t.Fatalf("words = %+v", res.Words)
	}
	for i, w := range want {
		got := res.Words[i]
		if got.Slug != w.slug || got.FreqRank != w.rank || got.Band != w.band || got.BandSeq != w.seq || got.Score != w.score {
			t.Errorf("word[%d] = %+v, want %+v", i, got, w)
		}
	}
	if len(res.Related) != 2 {
		t.Fatalf("related = %+v", res.Related)
	}
	path := filepath.Join(t.TempDir(), "vocab.db")
	summary, err := pipeline.Write(path, "build", res)
	if err != nil {
		t.Fatal(err)
	}
	if summary.Words != 3 || summary.RowsPerBand[1] != 1 || summary.RowsPerBand[2] != 1 || summary.RowsPerBand[3] != 1 {
		t.Errorf("summary = %+v", summary)
	}

	// A build with only one band fails.
	_, err = pipeline.Build(pipeline.Sources{
		Kaikki: strings.NewReader(`{"word":"only","lang_code":"en","pos":"noun","senses":[{"glosses":["One."]}]}`),
		Freq:   strings.NewReader("Word\tFREQcount\tFREQlow\nonly\t100\t100\n"),
		OEWN:   strings.NewReader(`<LexicalResource/>`),
	})
	if err == nil {
		t.Error("expected empty band failure from Build")
	}
}

func TestWriteEmptyGlossAndEmptyBandFailBeforeCreatingDB(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "vocab.db")
	good := []pipeline.Word{
		{Slug: "a", Lemma: "a", Pos: "noun", FreqRank: 16000, Score: 16, Band: 1, BandSeq: 1, Gloss: "g"},
		{Slug: "b", Lemma: "b", Pos: "noun", FreqRank: 32000, Score: 32, Band: 2, BandSeq: 1, Gloss: "g"},
		{Slug: "c", Lemma: "c", Pos: "noun", FreqRank: 65000, Score: 65, Band: 3, BandSeq: 1, Gloss: "g"},
	}
	withEmptyGloss := append([]pipeline.Word(nil), good...)
	withEmptyGloss[1].Gloss = "   "
	if _, err := pipeline.Write(path, "build", &pipeline.Result{Words: withEmptyGloss}); err == nil {
		t.Error("expected empty gloss error")
	}
	emptyBand := append([]pipeline.Word(nil), good[:2]...)
	if _, err := pipeline.Write(path, "build", &pipeline.Result{Words: emptyBand}); err == nil {
		t.Error("expected empty band error")
	}
	if _, err := pipeline.Write(path, "build", &pipeline.Result{Words: good, Related: []pipeline.Related{{From: "a", To: "missing", Kind: "synonym"}}}); err == nil {
		t.Error("expected missing related target error")
	}
}

func TestWriteDatabaseContents(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "vocab.db")
	words := []pipeline.Word{
		{Slug: "lacuna", Lemma: "lacuna", Pos: "noun", IPA: "/ləˈkjuːnə/", Etymology: "Latin", FreqRank: 31500, Score: 32, Band: 2, BandSeq: 1, Gloss: "A gap.", Example: "A lacuna in the text."},
		{Slug: "gap", Lemma: "gap", Pos: "noun", FreqRank: 15900, Score: 16, Band: 1, BandSeq: 1, Gloss: "An opening."},
		{Slug: "obscure", Lemma: "obscure", Pos: "adj", FreqRank: 65000, Score: 65, Band: 3, BandSeq: 1, Gloss: "Hard to see."},
	}
	related := []pipeline.Related{{From: "lacuna", To: "gap", Kind: "broader"}}
	summary, err := pipeline.Write(path, "2026-12-20.abc123", &pipeline.Result{Words: words, Related: related})
	if err != nil {
		t.Fatal(err)
	}
	if summary.Words != 3 || summary.Senses != 3 || summary.Examples != 1 || summary.Related != 1 || summary.FileSize <= 0 {
		t.Errorf("summary = %+v", summary)
	}
	if summary.RowsPerBand[1] != 1 || summary.RowsPerBand[2] != 1 || summary.RowsPerBand[3] != 1 {
		t.Errorf("rows per band = %+v", summary.RowsPerBand)
	}
	if summary.WordsWithRelated != 1 || summary.WordsWithSynonym != 0 || summary.WordsWithBroader != 1 {
		t.Errorf("coverage = %+v", summary)
	}

	db, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close() }()
	var build string
	if err := db.QueryRow("SELECT data_build FROM meta").Scan(&build); err != nil || build != "2026-12-20.abc123" {
		t.Errorf("meta = %q, %v", build, err)
	}
	var count int
	if err := db.QueryRow("SELECT count FROM bands WHERE band=2 AND label='rare'").Scan(&count); err != nil || count != 1 {
		t.Errorf("band 2 = %d, %v", count, err)
	}
	var gloss string
	var ipa, etym, example sql.NullString
	err = db.QueryRow(`SELECT w.slug, w.score, w.band_seq, s.gloss, w.ipa, w.etymology, e.text
		FROM words w JOIN senses s ON s.word_id=w.id JOIN examples e ON e.sense_id=s.id
		WHERE w.slug='lacuna'`).Scan(new(string), new(int), new(int), &gloss, &ipa, &etym, &example)
	if err != nil {
		t.Fatal(err)
	}
	if gloss != "A gap." || ipa.String != "/ləˈkjuːnə/" || etym.String != "Latin" || example.String != "A lacuna in the text." {
		t.Errorf("word row = gloss %q ipa %q etym %q example %q", gloss, ipa.String, etym.String, example.String)
	}
	var kind string
	if err := db.QueryRow("SELECT kind FROM related").Scan(&kind); err != nil || kind != "broader" {
		t.Errorf("related kind = %q, %v", kind, err)
	}
	if err := db.QueryRow("SELECT 1 FROM sqlite_master WHERE type='table' AND name='sqlite_stat1'").Scan(&count); err != nil {
		t.Errorf("ANALYZE did not create sqlite_stat1: %v", err)
	}
}

func TestLoadKaikkiDropsInflectedAndVariantForms(t *testing.T) {
	ranks := map[string]int{
		"khakis": 16000, "dialled": 17000, "neutralizes": 18000,
		"ky": 19000, "reindeers": 20000, "alt": 21000,
		"mould": 24000, "yee": 25000, "mins": 26000,
		"keep": 22000, "realdef": 23000,
	}
	lines := []string{
		// Real kaikki shapes: untagged inflections/variants with form-of glosses.
		`{"word":"khakis","lang_code":"en","pos":"noun","senses":[{"glosses":["plural of khaki","Khaki-coloured/colored cotton trousers (pants)."]},{"glosses":["plural of khaki","A khaki uniform."]}]}`,
		`{"word":"dialled","lang_code":"en","pos":"verb","senses":[{"glosses":["(Canada), simple past and past participle of dial"],"tags":["UK"]}]}`,
		`{"word":"neutralizes","lang_code":"en","pos":"verb","senses":[{"glosses":["Alternative spelling of neutralises; third-person singular simple present indicative of neutralize"],"tags":["US","alt-of","alternative"],"alt_of":[{"word":"neutralises"}]}]}`,
		`{"word":"ky","lang_code":"en","pos":"noun","senses":[{"glosses":["Alternative form of kye: plural of cow."],"tags":["alt-of","alternative"],"alt_of":[{"word":"kye"}]}]}`,
		`{"word":"reindeers","lang_code":"en","pos":"noun","senses":[{"glosses":["plural of reindeer","multiple kinds of reindeer"],"tags":["universal"]}]}`,
		`{"word":"mould","lang_code":"en","pos":"noun","senses":[{"glosses":["Commonwealth standard spelling of mold."]}]}`,
		`{"word":"yee","lang_code":"en","pos":"pron","senses":[{"glosses":["You (the people being addressed); alternative spelling of ye."]}]}`,
		`{"word":"mins","lang_code":"en","pos":"noun","senses":[{"glosses":["minutes; plural of min"]}]}`,
		// alt_of without tags.
		`{"word":"alt","lang_code":"en","pos":"noun","senses":[{"glosses":["A valid-looking gloss."],"alt_of":[{"word":"other"}]}]}`,
		// Definitions that merely mention "form of" are kept.
		`{"word":"realdef","lang_code":"en","pos":"noun","senses":[{"glosses":["A form of government in which citizens vote."]}]}`,
		`{"word":"keep","lang_code":"en","pos":"noun","senses":[{"glosses":["To hold."]}]}`,
	}
	words, err := pipeline.LoadKaikki(strings.NewReader(strings.Join(lines, "\n")), ranks)
	if err != nil {
		t.Fatal(err)
	}
	got := map[string]bool{}
	for _, w := range words {
		got[w.Slug] = true
	}
	for _, slug := range []string{"khakis", "dialled", "neutralizes", "ky", "reindeers", "alt", "mould", "yee", "mins"} {
		if got[slug] {
			t.Errorf("inflected/variant form %q was kept", slug)
		}
	}
	for _, slug := range []string{"keep", "realdef"} {
		if !got[slug] {
			t.Errorf("valid word %q was dropped", slug)
		}
	}
}

func TestWritePreservesExistingDBOnFailure(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "vocab.db")
	words := []pipeline.Word{
		{Slug: "a", Lemma: "a", Pos: "noun", FreqRank: 16000, Score: 16, Band: 1, BandSeq: 1, Gloss: "first"},
		{Slug: "b", Lemma: "b", Pos: "noun", FreqRank: 32000, Score: 32, Band: 2, BandSeq: 1, Gloss: "second"},
		{Slug: "c", Lemma: "c", Pos: "noun", FreqRank: 65000, Score: 65, Band: 3, BandSeq: 1, Gloss: "third"},
	}
	if _, err := pipeline.Write(path, "good-build", &pipeline.Result{Words: words}); err != nil {
		t.Fatal(err)
	}
	// Fails after store.Create and part of the inserts (related target missing).
	badWords := append([]pipeline.Word(nil), words...)
	badWords[0].Slug = "new-a"
	if _, err := pipeline.Write(path, "bad-build", &pipeline.Result{
		Words:   badWords,
		Related: []pipeline.Related{{From: "new-a", To: "missing", Kind: "synonym"}},
	}); err == nil {
		t.Fatal("expected failed write")
	}
	db, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close() }()
	var build string
	if err := db.QueryRow("SELECT data_build FROM meta").Scan(&build); err != nil {
		t.Fatalf("existing database unreadable after failed build: %v", err)
	}
	if build != "good-build" {
		t.Errorf("data_build = %q, want good-build", build)
	}
	var n int
	if err := db.QueryRow("SELECT COUNT(*) FROM words").Scan(&n); err != nil || n != 3 {
		t.Errorf("words = %d, %v, want 3", n, err)
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) != 1 || entries[0].Name() != "vocab.db" {
		var names []string
		for _, e := range entries {
			names = append(names, e.Name())
		}
		t.Errorf("leftover temp files after failed build: %v", names)
	}
}

func TestParseFreqLeavesOutWordsUsedAsNames(t *testing.T) {
	tsv := "Word\tFREQcount\tFREQlow\n" +
		"table\t900\t880\n" +
		"Kensington\t100\t0\n" +
		"Dumbledore\t60\t6\n" + // exactly 10% lowercase
		"polish\t50\t20\n" +
		"Zymurgy\t4\t0\n" // too few uses to call it a name
	ranks, err := pipeline.ParseFreq(strings.NewReader(tsv))
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]int{"table": 1, "polish": 4, "zymurgy": 5}
	if !reflect.DeepEqual(ranks, want) {
		t.Errorf("ranks = %v, want %v", ranks, want)
	}
}

// loadOne runs one kaikki line through the pipeline and reports whether it was kept.
func loadOne(t *testing.T, line string) (pipeline.Word, bool) {
	t.Helper()
	var entry struct{ Word string }
	if err := json.Unmarshal([]byte(line), &entry); err != nil {
		t.Fatal(err)
	}
	words, err := pipeline.LoadKaikki(strings.NewReader(line), map[string]int{entry.Word: 20000})
	if err != nil {
		t.Fatal(err)
	}
	if len(words) == 0 {
		return pipeline.Word{}, false
	}
	return words[0], true
}

func TestEtymologyTreeIsRemoved(t *testing.T) {
	for name, tc := range map[string]struct{ word, text, want string }{
		"tree":            {"snobby", `Etymology tree\nEnglish snob\nMiddle English -y\nEnglish -y\nEnglish snobby\nFrom snob + -y.`, "From snob + -y."},
		"pie and tree":    {"twig", `PIE word\n *dwóh₁\nEtymology tree\nOld English twiġ\nEnglish twig\nFrom Middle English twig.`, "From Middle English twig."},
		"pie after tree":  {"puny", `Etymology tree\nOld French puisné\nEnglish puny\n PIE word\n *pós\nA respelling of puisne.`, "A respelling of puisne."},
		"prose then tree": {"fascism", `From Italian fascismo.\nEtymology tree\nItalian fascismo\nEnglish fascism`, "From Italian fascismo."},
		"tree only":       {"foo", `Etymology tree\nLatin foo\nEnglish foo`, ""},
		"no end marker":   {"foo", `Etymology tree\nLatin bar`, ""},
		"plain prose":     {"foo", `From Latin foo.\nSecond line.`, "From Latin foo.\nSecond line."},
	} {
		w, ok := loadOne(t, `{"word":"`+tc.word+`","pos":"noun","etymology_text":"`+tc.text+`","senses":[{"glosses":["A thing."]}]}`)
		if !ok || w.Etymology != tc.want {
			t.Errorf("%s: etymology = %q (kept %v), want %q", name, w.Etymology, ok, tc.want)
		}
	}
}

func TestNestedGlosses(t *testing.T) {
	for name, tc := range map[string]struct{ glosses, want string }{
		"heading with colon": {`"Either of two large amounts:","A million million."`, "A million million."},
		"senses heading":     {`"Senses relating to a frame around the neck.","A bar joining two oxen."`, "A bar joining two oxen."},
		"kind of senses":     {`"Interrogative senses.","To what place."`, "To what place."},
		"real parent":        {`"Not sound.","Not whole, defective."`, "Not sound."},
		"only a heading":     {`"Literal senses:"`, ""},
		"notice in child":    {`"A heading:","plural of khaki"`, ""},
	} {
		w, ok := loadOne(t, `{"word":"foo","pos":"noun","senses":[{"glosses":[`+tc.glosses+`]}]}`)
		if ok != (tc.want != "") || w.Gloss != tc.want {
			t.Errorf("%s: gloss = %q (kept %v), want %q", name, w.Gloss, ok, tc.want)
		}
	}
}

func TestDefinitionUsingTheWordDropsIt(t *testing.T) {
	for gloss, keep := range map[string]bool{
		"In a felonious manner.": false,
		"In a criminal way.":     true,
	} {
		ranks := map[string]int{"feloniously": 20000}
		words, err := pipeline.LoadKaikki(strings.NewReader(
			`{"word":"feloniously","pos":"adv","senses":[{"glosses":["`+gloss+`"]}]}`), ranks)
		if err != nil {
			t.Fatal(err)
		}
		if got := len(words) == 1; got != keep {
			t.Errorf("%q: kept = %v, want %v", gloss, got, keep)
		}
	}
}

func TestTagsThatKeepOrDropAWord(t *testing.T) {
	for tags, keep := range map[string]bool{
		`"plural","plural-only"`: true, // tongs, tweezers
		`"singular"`:             true, // optics
		`"plural","form-of"`:     false,
		`"offensive"`:            false,
		`"ethnic","slur"`:        false,
		`"derogatory"`:           true,
	} {
		if _, ok := loadOne(t, `{"word":"foo","pos":"noun","senses":[{"tags":[`+tags+`],"glosses":["A thing."]}]}`); ok != keep {
			t.Errorf("tags %s: kept = %v, want %v", tags, ok, keep)
		}
	}
}

func TestSlurDropsTheWordOnlyWhenItLeads(t *testing.T) {
	slur := `{"tags":["ethnic","slur"],"glosses":["A slur."]}`
	clean := `{"glosses":["A garden tool."]}`
	if w, ok := loadOne(t, `{"word":"foo","pos":"noun","senses":[`+slur+`,`+clean+`]}`); ok {
		t.Errorf("slur-first word kept as %q", w.Gloss)
	}
	if w, _ := loadOne(t, `{"word":"foo","pos":"noun","senses":[`+clean+`,`+slur+`]}`); w.Gloss != "A garden tool." {
		t.Errorf("gloss = %q, want the clean leading sense", w.Gloss)
	}
}

func TestPartOfSpeechNames(t *testing.T) {
	for code, want := range map[string]string{"adj": "adjective", "adv": "adverb", "intj": "interjection", "noun": "noun", "unknown": "unknown"} {
		w, _ := loadOne(t, `{"word":"foo","pos":"`+code+`","senses":[{"glosses":["A thing."]}]}`)
		if w.Pos != want {
			t.Errorf("pos %q = %q, want %q", code, w.Pos, want)
		}
	}
}

func TestExamplesKeepTheirCitation(t *testing.T) {
	long := strings.Repeat("x", 301)
	for name, tc := range map[string]struct{ examples, text, ref string }{
		"prefers uncited":   {`{"text":"Quoted.","ref":"1900, Someone"},{"text":"Written for the entry."}`, "Written for the entry.", ""},
		"quotation and ref": {`{"text":"Quoted.","ref":"1900, Someone:"}`, "Quoted.", "1900, Someone"},
		"skips long quotes": {`{"text":"` + long + `","ref":"1900, A"},{"text":"Short.","ref":"1901, B"}`, "Short.", "1901, B"},
		"skips long text":   {`{"text":"` + long + `"},{"text":"Short.","ref":"1901, B"}`, "Short.", "1901, B"},
		"only a long quote": {`{"text":"` + long + `","ref":"1900, A"}`, "", ""},
	} {
		w, ok := loadOne(t, `{"word":"foo","pos":"noun","senses":[{"glosses":["A thing."],"examples":[`+tc.examples+`]}]}`)
		if !ok || w.Example != tc.text || w.ExampleRef != tc.ref {
			t.Errorf("%s: example = %q, ref = %q", name, w.Example, w.ExampleRef)
		}
	}
}
