package httpapi_test

import (
	"compress/gzip"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"hash/fnv"
	"io"
	"math/rand/v2"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"words-are-hard/internal/api"
	"words-are-hard/internal/fixture"
	"words-are-hard/internal/httpapi"
	"words-are-hard/internal/pipeline"
	"words-are-hard/internal/service"
	"words-are-hard/internal/store"
)

type env struct {
	h    http.Handler
	q    *store.Queries
	now  time.Time
	dist fstest.MapFS
}

func newEnv(t *testing.T, rate *httpapi.RateLimitConfig, seed uint64) *env {
	t.Helper()
	db, err := fixture.Create(filepath.Join(t.TempDir(), "vocab.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	q := store.New(db)
	e := &env{q: q, now: time.Date(2026, 12, 20, 12, 0, 0, 0, time.UTC)}
	e.dist = fstest.MapFS{
		"index.html":    {Data: []byte("shell")},
		"assets/app.js": {Data: []byte("script")},
	}
	clock := func() time.Time { return e.now }
	svc := service.New(q, service.WithClock(clock), service.WithRNG(rand.New(rand.NewPCG(seed, seed))))
	e.h, err = httpapi.New(httpapi.Config{
		Service:   svc,
		Dist:      e.dist,
		Version:   "test-version",
		DataBuild: fixture.DataBuild,
		RateLimit: rate,
	})
	if err != nil {
		t.Fatal(err)
	}
	return e
}

func (e *env) setNow(t time.Time) { e.now = t }

func (e *env) get(t *testing.T, method, path string) *httptest.ResponseRecorder {
	t.Helper()
	return e.do(t, method, path, "192.0.2.10:1234", nil)
}

func (e *env) do(t *testing.T, method, path, remote string, headers map[string]string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(method, path, nil)
	req.RemoteAddr = remote
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	rec := httptest.NewRecorder()
	e.h.ServeHTTP(rec, req)
	return rec
}

func decodeCard(t *testing.T, rec *httptest.ResponseRecorder) api.Card {
	t.Helper()
	if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
		t.Fatalf("Content-Type = %q, want application/json", ct)
	}
	var card api.Card
	if err := json.Unmarshal(rec.Body.Bytes(), &card); err != nil {
		t.Fatalf("decode card: %v; body %s", err, rec.Body)
	}
	return card
}

func TestRandomEndpoint(t *testing.T) {
	e := newEnv(t, nil, 42)

	// Omitted band defaults to rare (2).
	rec := e.get(t, "GET", "/api/random")
	if rec.Code != 200 {
		t.Fatalf("random default = %d %s", rec.Code, rec.Body)
	}
	if cc := rec.Header().Get("Cache-Control"); cc != "no-store" {
		t.Errorf("Cache-Control = %q, want no-store", cc)
	}
	card := decodeCard(t, rec)
	if card.Band != api.BandRare || card.BandLabel != api.BandLabelRare {
		t.Errorf("default band = %d %q", card.Band, card.BandLabel)
	}
	if card.Slug == "" || card.Lemma == "" || card.Pos == "" || card.Definition == "" || card.Score == 0 {
		t.Errorf("card missing fields: %+v", card)
	}
	if card.Source != "https://en.wiktionary.org/wiki/"+card.Slug || card.DataBuild != fixture.DataBuild {
		t.Errorf("card meta = %q %q", card.Source, card.DataBuild)
	}
	if card.Related == nil {
		t.Error("related is nil, want array")
	}

	for band, label := range map[int]string{1: "uncommon", 2: "rare", 3: "obscure"} {
		rec := e.get(t, "GET", "/api/random?band="+string(rune('0'+band)))
		if rec.Code != 200 {
			t.Fatalf("band %d = %d %s", band, rec.Code, rec.Body)
		}
		if cc := rec.Header().Get("Cache-Control"); cc != "no-store" {
			t.Errorf("band %d Cache-Control = %q", band, cc)
		}
		card := decodeCard(t, rec)
		if card.Band != band || card.BandLabel != label {
			t.Errorf("band %d card = %d %q", band, card.Band, card.BandLabel)
		}
	}

	for _, query := range []string{"0", "4", "-1", "abc", "", "2&band=3"} {
		rec := e.get(t, "GET", "/api/random?band="+query)
		if rec.Code != 400 {
			t.Errorf("band=%q = %d %s, want 400", query, rec.Code, rec.Body)
			continue
		}
		if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
			t.Errorf("band=%q Content-Type = %q", query, ct)
		}
		if cc := rec.Header().Get("Cache-Control"); cc != "no-store" {
			t.Errorf("band=%q Cache-Control = %q", query, cc)
		}
		var body api.ErrorResponse
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil || body.Error == "" {
			t.Errorf("band=%q error body = %s (%v)", query, rec.Body, err)
		}
	}
}

func TestRandomFixedSeedReproducible(t *testing.T) {
	a := newEnv(t, nil, 12345)
	b := newEnv(t, nil, 12345)
	for i := 0; i < 8; i++ {
		path := "/api/random?band=2"
		ra := a.get(t, "GET", path)
		rb := b.get(t, "GET", path)
		if ra.Code != 200 || rb.Code != 200 {
			t.Fatalf("pick %d: %d %d", i, ra.Code, rb.Code)
		}
		if ra.Body.String() != rb.Body.String() {
			t.Fatalf("pick %d differs: %s vs %s", i, ra.Body, rb.Body)
		}
	}
}

func TestWordEndpoint(t *testing.T) {
	e := newEnv(t, nil, 1)

	rec := e.get(t, "GET", "/api/word/lacuna")
	if rec.Code != 200 {
		t.Fatalf("word = %d %s", rec.Code, rec.Body)
	}
	if cc := rec.Header().Get("Cache-Control"); cc != "public, max-age=86400" {
		t.Errorf("Cache-Control = %q, want public, max-age=86400", cc)
	}
	card := decodeCard(t, rec)
	if card.Slug != "lacuna" || card.Lemma != "lacuna" || card.Pos != "noun" || card.Band != 2 || card.BandLabel != "rare" || card.Score != 32 {
		t.Errorf("card = %+v", card)
	}
	if card.IPA == nil || *card.IPA != "/ləˈkjuːnə/" {
		t.Errorf("ipa = %v", card.IPA)
	}
	if card.Etymology == nil || *card.Etymology != "From Latin lacuna, 'hollow, pool'." {
		t.Errorf("etymology = %v", card.Etymology)
	}
	if card.Definition != "A gap or missing part, especially in a text or an argument." {
		t.Errorf("definition = %q", card.Definition)
	}
	if card.Example == nil || *card.Example != "The diary has a lacuna covering the whole summer." {
		t.Errorf("example = %v", card.Example)
	}
	wantRelated := []api.RelatedLink{
		{Slug: "hiatus", Kind: "synonym"},
		{Slug: "omission", Kind: "synonym"},
		{Slug: "gap", Kind: "broader"},
	}
	if !reflect.DeepEqual(card.Related, wantRelated) {
		t.Errorf("related = %+v", card.Related)
	}
	if card.Source != "https://en.wiktionary.org/wiki/lacuna" || card.DataBuild != fixture.DataBuild {
		t.Errorf("meta = %q %q", card.Source, card.DataBuild)
	}

	// Nullable fields must serialize as null and related as [].
	rec = e.get(t, "GET", "/api/word/gap")
	if rec.Code != 200 {
		t.Fatalf("gap = %d %s", rec.Code, rec.Body)
	}
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(rec.Body.Bytes(), &raw); err != nil {
		t.Fatal(err)
	}
	for _, field := range []string{"ipa", "etymology", "example"} {
		if string(raw[field]) != "null" {
			t.Errorf("gap %s = %s, want null", field, raw[field])
		}
	}
	if string(raw["related"]) != "[]" {
		t.Errorf("gap related = %s, want []", raw["related"])
	}

	for _, path := range []string{"/api/word/no-such-word", "/api/word/lacuna/extra"} {
		rec := e.get(t, "GET", path)
		if rec.Code != 404 {
			t.Errorf("%s = %d %s, want 404", path, rec.Code, rec.Body)
			continue
		}
		if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
			t.Errorf("%s Content-Type = %q", path, ct)
		}
		if cc := rec.Header().Get("Cache-Control"); cc != "no-store" {
			t.Errorf("%s Cache-Control = %q", path, cc)
		}
		var body api.ErrorResponse
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil || body.Error == "" {
			t.Errorf("%s error body = %s (%v)", path, rec.Body, err)
		}
	}
}

func TestTodayEndpointDeterminismAndCacheBoundary(t *testing.T) {
	e := newEnv(t, nil, 3)

	// 23:59:30 UTC -> 30 seconds until midnight.
	e.setNow(time.Date(2026, 12, 20, 23, 59, 30, 0, time.UTC))
	rec := e.get(t, "GET", "/api/today")
	if rec.Code != 200 {
		t.Fatalf("today = %d %s", rec.Code, rec.Body)
	}
	if cc := rec.Header().Get("Cache-Control"); cc != "public, max-age=30" {
		t.Errorf("Cache-Control = %q, want public, max-age=30", cc)
	}
	card := decodeCard(t, rec)
	if card.Band != 2 || card.BandLabel != "rare" {
		t.Errorf("today band = %d %q", card.Band, card.BandLabel)
	}
	if want := expectedTodaySlug(t, e.q, "2026-12-20"); card.Slug != want {
		t.Errorf("today slug = %q, want %q", card.Slug, want)
	}
	again := decodeCard(t, e.get(t, "GET", "/api/today"))
	if again.Slug != card.Slug {
		t.Errorf("today changed on repeat: %q vs %q", card.Slug, again.Slug)
	}

	// Positive offset zone still uses the UTC date.
	e.setNow(time.Date(2026, 12, 20, 20, 0, 0, 0, time.FixedZone("UTC+3", 3*3600)))
	// That is 2026-12-20T17:00Z; max-age is 25200 seconds.
	rec = e.get(t, "GET", "/api/today")
	if cc := rec.Header().Get("Cache-Control"); cc != "public, max-age=25200" {
		t.Errorf("offset Cache-Control = %q, want public, max-age=25200", cc)
	}
	if got := decodeCard(t, rec).Slug; got != expectedTodaySlug(t, e.q, "2026-12-20") {
		t.Errorf("offset date slug = %q", got)
	}

	for _, tc := range []struct {
		now     time.Time
		maxAge  string
		dateKey string
	}{
		{time.Date(2026, 12, 20, 0, 0, 0, 0, time.UTC), "86400", "2026-12-20"},
		{time.Date(2026, 12, 20, 23, 59, 59, 0, time.UTC), "1", "2026-12-20"},
		{time.Date(2026, 12, 20, 23, 59, 59, 500_000_000, time.UTC), "1", "2026-12-20"},
		{time.Date(2026, 12, 21, 0, 0, 0, 0, time.UTC), "86400", "2026-12-21"},
	} {
		e.setNow(tc.now)
		rec := e.get(t, "GET", "/api/today")
		if rec.Code != 200 {
			t.Fatalf("today at %s = %d %s", tc.now, rec.Code, rec.Body)
		}
		if cc := rec.Header().Get("Cache-Control"); cc != "public, max-age="+tc.maxAge {
			t.Errorf("today at %s Cache-Control = %q, want public, max-age=%s", tc.now, cc, tc.maxAge)
		}
		if got := decodeCard(t, rec).Slug; got != expectedTodaySlug(t, e.q, tc.dateKey) {
			t.Errorf("today at %s slug = %q", tc.now, got)
		}
	}
}

func expectedTodaySlug(t *testing.T, q *store.Queries, date string) string {
	t.Helper()
	h := fnv.New64a()
	_, _ = h.Write([]byte(date))
	seq := int64(h.Sum64()%6) + 1
	row, err := q.RandomCard(t.Context(), store.RandomCardParams{Band: 2, BandSeq: seq})
	if err != nil {
		t.Fatal(err)
	}
	return row.Slug
}

func TestRelatedEndpoint(t *testing.T) {
	e := newEnv(t, nil, 4)

	for _, tc := range []struct {
		slug string
		want api.RelatedResponse
	}{
		{
			slug: "lacuna",
			want: api.RelatedResponse{Slug: "lacuna", Related: []api.RelatedLink{
				{Slug: "hiatus", Kind: "synonym"},
				{Slug: "omission", Kind: "synonym"},
				{Slug: "gap", Kind: "broader"},
			}},
		},
		{
			slug: "quotidian",
			want: api.RelatedResponse{Slug: "quotidian", Related: []api.RelatedLink{
				{Slug: "gap", Kind: "synonym"},
				{Slug: "hiatus", Kind: "synonym"},
				{Slug: "apocryphal", Kind: "synonym"},
				{Slug: "omission", Kind: "synonym"},
				{Slug: "ephemeral", Kind: "synonym"},
				{Slug: "lacuna", Kind: "synonym"},
				{Slug: "obstreperous", Kind: "broader"},
				{Slug: "sedulous", Kind: "broader"},
			}},
		},
		{slug: "gap", want: api.RelatedResponse{Slug: "gap", Related: []api.RelatedLink{}}},
	} {
		rec := e.get(t, "GET", "/api/word/"+tc.slug+"/related")
		if rec.Code != 200 {
			t.Fatalf("%s related = %d %s", tc.slug, rec.Code, rec.Body)
		}
		if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
			t.Errorf("%s Content-Type = %q", tc.slug, ct)
		}
		if cc := rec.Header().Get("Cache-Control"); cc != "public, max-age=86400" {
			t.Errorf("%s Cache-Control = %q", tc.slug, cc)
		}
		var got api.RelatedResponse
		if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
			t.Fatal(err)
		}
		if !reflect.DeepEqual(got, tc.want) {
			t.Errorf("%s related = %+v, want %+v", tc.slug, got, tc.want)
		}
		if len(got.Related) > 8 {
			t.Errorf("%s returned %d links, want at most 8", tc.slug, len(got.Related))
		}
	}

	rec := e.get(t, "GET", "/api/word/gap/related")
	if !json.Valid(rec.Body.Bytes()) || rec.Body.String() != `{"slug":"gap","related":[]}`+"\n" {
		t.Errorf("gap related body = %q, want empty array", rec.Body)
	}

	rec = e.get(t, "GET", "/api/word/no-such-word/related")
	if rec.Code != 404 {
		t.Fatalf("unknown related = %d %s", rec.Code, rec.Body)
	}
	if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
		t.Errorf("unknown related Content-Type = %q", ct)
	}
	var body api.ErrorResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil || body.Error == "" {
		t.Errorf("unknown related body = %s (%v)", rec.Body, err)
	}
}

func TestRateLimitPerDirectIP(t *testing.T) {
	e := newEnv(t, &httpapi.RateLimitConfig{Limit: 1, Burst: 2}, 5)
	ip := "203.0.113.9:4000"

	for i := 0; i < 2; i++ {
		rec := e.do(t, "GET", "/api/random?band=2", ip, nil)
		if rec.Code != 200 {
			t.Fatalf("request %d = %d %s", i, rec.Code, rec.Body)
		}
	}
	rec := e.do(t, "GET", "/api/random?band=2", ip, nil)
	if rec.Code != 429 {
		t.Fatalf("third request = %d %s, want 429", rec.Code, rec.Body)
	}
	if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
		t.Errorf("429 Content-Type = %q", ct)
	}
	if retry := rec.Header().Get("Retry-After"); retry != "1" {
		t.Errorf("Retry-After = %q, want 1", retry)
	}
	if cc := rec.Header().Get("Cache-Control"); cc != "no-store" {
		t.Errorf("429 Cache-Control = %q, want no-store", cc)
	}
	var body api.ErrorResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil || body.Error == "" {
		t.Errorf("429 body = %s (%v)", rec.Body, err)
	}

	// A forwarded header must not bypass the direct-IP bucket.
	rec = e.do(t, "GET", "/api/random?band=2", ip, map[string]string{"X-Forwarded-For": "198.51.100.7"})
	if rec.Code != 429 {
		t.Errorf("spoofed X-Forwarded-For = %d, want 429", rec.Code)
	}

	// Another direct IP has its own bucket.
	rec = e.do(t, "GET", "/api/random?band=2", "198.51.100.7:5000", nil)
	if rec.Code != 200 {
		t.Errorf("other IP = %d %s, want 200", rec.Code, rec.Body)
	}

	// Non-API routes are not rate limited.
	if rec := e.do(t, "GET", "/healthz", ip, nil); rec.Code != 200 {
		t.Errorf("healthz while limited = %d", rec.Code)
	}
	if rec := e.do(t, "GET", "/", ip, nil); rec.Code != 200 || rec.Body.String() != "shell" {
		t.Errorf("SPA while limited = %d %q", rec.Code, rec.Body)
	}

	// Refill at 1 token per second.
	e.setNow(e.now.Add(time.Second))
	rec = e.do(t, "GET", "/api/random?band=2", ip, nil)
	if rec.Code != 200 {
		t.Errorf("after refill = %d %s, want 200", rec.Code, rec.Body)
	}
}

func TestRateLimitDisabledWhenNil(t *testing.T) {
	e := newEnv(t, nil, 6)
	ip := "203.0.113.20:4000"
	for i := 0; i < 40; i++ {
		rec := e.do(t, "GET", "/api/random?band=2", ip, nil)
		if rec.Code != 200 {
			t.Fatalf("request %d with rate limit disabled = %d %s", i, rec.Code, rec.Body)
		}
	}
}

func TestUnknownAPIPathsAndWrongMethods(t *testing.T) {
	e := newEnv(t, nil, 7)

	for _, path := range []string{"/api/nope", "/api", "/api/word", "/api/word/lacuna/extra"} {
		rec := e.get(t, "GET", path)
		if rec.Code != 404 {
			t.Errorf("GET %s = %d %s, want 404", path, rec.Code, rec.Body)
		}
		if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
			t.Errorf("GET %s Content-Type = %q", path, ct)
		}
		if cc := rec.Header().Get("Cache-Control"); cc != "no-store" {
			t.Errorf("GET %s Cache-Control = %q", path, cc)
		}
		var body api.ErrorResponse
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil || body.Error == "" {
			t.Errorf("GET %s body = %s (%v)", path, rec.Body, err)
		}
		if rec.Body.String() == "shell" {
			t.Errorf("GET %s served the SPA", path)
		}
	}

	for _, tc := range []struct{ method, path string }{
		{"POST", "/api/random"},
		{"PUT", "/api/today"},
		{"DELETE", "/api/word/lacuna"},
		{"PATCH", "/api/word/lacuna/related"},
		{"POST", "/api/nope"},
		{"POST", "/healthz"},
	} {
		rec := e.get(t, tc.method, tc.path)
		if rec.Code != 405 {
			t.Errorf("%s %s = %d %s, want 405", tc.method, tc.path, rec.Code, rec.Body)
		}
		if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
			t.Errorf("%s %s Content-Type = %q", tc.method, tc.path, ct)
		}
		if allow := rec.Header().Get("Allow"); allow != "GET, HEAD" {
			t.Errorf("%s %s Allow = %q, want GET, HEAD", tc.method, tc.path, allow)
		}
		var body api.ErrorResponse
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil || body.Error == "" {
			t.Errorf("%s %s body = %s (%v)", tc.method, tc.path, rec.Body, err)
		}
	}
}

func TestHealthzAndSPAFallback(t *testing.T) {
	e := newEnv(t, nil, 8)

	rec := e.get(t, "GET", "/healthz")
	if rec.Code != 200 {
		t.Fatalf("healthz = %d", rec.Code)
	}
	if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
		t.Errorf("healthz Content-Type = %q", ct)
	}
	if cc := rec.Header().Get("Cache-Control"); cc != "no-store" {
		t.Errorf("healthz Cache-Control = %q, want no-store", cc)
	}
	var health map[string]string
	if err := json.Unmarshal(rec.Body.Bytes(), &health); err != nil {
		t.Fatal(err)
	}
	if health["version"] != "test-version" || health["dataBuild"] != fixture.DataBuild {
		t.Errorf("healthz = %+v", health)
	}

	for _, tc := range []struct{ path, body string }{
		{"/", "shell"},
		{"/w/lacuna", "shell"},
		{"/today", "shell"},
		{"/history", "shell"},
		{"/assets", "shell"},
		{"/assets/app.js", "script"},
	} {
		rec := e.get(t, "GET", tc.path)
		if rec.Code != 200 || rec.Body.String() != tc.body {
			t.Errorf("GET %s = %d %q, want 200 %q", tc.path, rec.Code, rec.Body, tc.body)
		}
	}
}

func TestTodayUsesOneClockInstantForCardAndCache(t *testing.T) {
	db, err := fixture.Create(filepath.Join(t.TempDir(), "vocab.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	q := store.New(db)

	instants := []time.Time{
		time.Date(2026, 12, 20, 23, 59, 59, 500_000_000, time.UTC),
		time.Date(2026, 12, 21, 0, 0, 0, 0, time.UTC),
	}
	calls := 0
	clock := func() time.Time {
		i := calls
		if i >= len(instants) {
			i = len(instants) - 1
		}
		calls++
		return instants[i]
	}
	svc := service.New(q, service.WithClock(clock), service.WithRNG(rand.New(rand.NewPCG(1, 1))))
	h, err := httpapi.New(httpapi.Config{
		Service:   svc,
		Dist:      fstest.MapFS{"index.html": {Data: []byte("shell")}},
		Version:   "test",
		DataBuild: fixture.DataBuild,
	})
	if err != nil {
		t.Fatal(err)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest("GET", "/api/today", nil))
	if rec.Code != 200 {
		t.Fatalf("today = %d %s", rec.Code, rec.Body)
	}
	if calls != 1 {
		t.Errorf("clock calls = %d, want 1", calls)
	}
	var card api.Card
	if err := json.Unmarshal(rec.Body.Bytes(), &card); err != nil {
		t.Fatal(err)
	}
	hasher := fnv.New64a()
	_, _ = hasher.Write([]byte("2026-12-20"))
	seq := int64(hasher.Sum64()%6) + 1
	want, err := q.RandomCard(context.Background(), store.RandomCardParams{Band: 2, BandSeq: seq})
	if err != nil {
		t.Fatal(err)
	}
	if card.Slug != want.Slug {
		t.Errorf("today slug = %q, want Dec 20 card %q", card.Slug, want.Slug)
	}
	cc := rec.Header().Get("Cache-Control")
	var maxAge int
	if _, err := fmt.Sscanf(cc, "public, max-age=%d", &maxAge); err != nil {
		t.Fatalf("bad Cache-Control %q: %v", cc, err)
	}
	if maxAge < 1 || maxAge > 2 {
		t.Errorf("max-age = %d, want about 1 second until midnight (not cached for a day)", maxAge)
	}
}

func TestHeadIsAllowedWithoutABody(t *testing.T) {
	ts := httptest.NewServer(newEnv(t, nil, 9).h)
	defer ts.Close()
	for _, path := range []string{"/", "/healthz", "/w/lacuna", "/api/word/lacuna", "/assets/app.js"} {
		res, err := http.Head(ts.URL + path)
		if err != nil {
			t.Fatal(err)
		}
		_ = res.Body.Close()
		if res.StatusCode != 200 {
			t.Errorf("HEAD %s = %d, want 200", path, res.StatusCode)
		}
	}
	res, err := http.Head(ts.URL + "/api/word/no-such-word")
	if err != nil {
		t.Fatal(err)
	}
	_ = res.Body.Close()
	if res.StatusCode != 404 {
		t.Errorf("HEAD unknown word = %d, want 404", res.StatusCode)
	}
}

func TestFrontendCaching(t *testing.T) {
	e := newEnv(t, nil, 10)

	for path, want := range map[string]string{
		"/":              "no-cache",
		"/w/lacuna":      "no-cache",
		"/assets/app.js": "public, max-age=31536000, immutable",
	} {
		rec := e.get(t, "GET", path)
		if cc := rec.Header().Get("Cache-Control"); cc != want {
			t.Errorf("%s Cache-Control = %q, want %q", path, cc, want)
		}
		etag := rec.Header().Get("ETag")
		if etag == "" {
			t.Fatalf("%s has no ETag", path)
		}
		rec = e.do(t, "GET", path, "192.0.2.10:1", map[string]string{"If-None-Match": etag})
		if rec.Code != 304 || rec.Body.Len() != 0 {
			t.Errorf("%s revalidation = %d with %d bytes, want an empty 304", path, rec.Code, rec.Body.Len())
		}
	}

	// A build file from an older deploy is a 404, never the HTML shell.
	rec := e.get(t, "GET", "/assets/old-deadbeef.js")
	if rec.Code != 404 || rec.Header().Get("Cache-Control") != "no-store" {
		t.Errorf("missing asset = %d, Cache-Control %q", rec.Code, rec.Header().Get("Cache-Control"))
	}
}

func TestFrontendGzip(t *testing.T) {
	script := strings.Repeat("console.log('words are hard');", 100)
	h, err := httpapi.New(httpapi.Config{Dist: fstest.MapFS{
		"index.html":    {Data: []byte("shell")},
		"assets/app.js": {Data: []byte(script)},
	}})
	if err != nil {
		t.Fatal(err)
	}
	get := func(accept string) *httptest.ResponseRecorder {
		req := httptest.NewRequest("GET", "/assets/app.js", nil)
		req.Header.Set("Accept-Encoding", accept)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec
	}

	zipped := get("br, gzip;q=0.8")
	if ce := zipped.Header().Get("Content-Encoding"); ce != "gzip" {
		t.Fatalf("Content-Encoding = %q, want gzip", ce)
	}
	if ct := zipped.Header().Get("Content-Type"); !strings.Contains(ct, "javascript") {
		t.Errorf("Content-Type = %q, want javascript", ct)
	}
	zr, err := gzip.NewReader(zipped.Body)
	if err != nil {
		t.Fatal(err)
	}
	body, err := io.ReadAll(zr)
	if err != nil || string(body) != script {
		t.Errorf("gzip body differs from the file (%v)", err)
	}

	for _, accept := range []string{"", "br", "gzip;q=0", "gzip; q=0.0"} {
		plain := get(accept)
		if plain.Header().Get("Content-Encoding") != "" || plain.Body.String() != script {
			t.Errorf("Accept-Encoding %q was not served plain", accept)
		}
		if plain.Header().Get("ETag") == zipped.Header().Get("ETag") {
			t.Errorf("plain and gzip bodies share an ETag")
		}
	}
}

// The pipeline writes the database and the server reads it. Build one from tiny
// sources and serve it, so the two cannot drift apart.
func TestServesPipelineOutput(t *testing.T) {
	var freq strings.Builder
	freq.WriteString("Word\tFREQcount\tFREQlow\n")
	for rank := 1; rank <= 60000; rank++ {
		word := fmt.Sprintf("filler%d", rank)
		switch rank {
		case 15000:
			word = "tongs"
		case 30000:
			word = "lacuna"
		case 60000:
			word = "zymurgy"
		}
		fmt.Fprintf(&freq, "%s\t%d\t%d\n", word, 100000-rank, 100000-rank)
	}
	kaikki := `{"word":"tongs","lang_code":"en","pos":"noun","senses":[{"tags":["plural","plural-only"],"glosses":["A gripping tool."]}]}
{"word":"lacuna","lang_code":"en","pos":"noun","etymology_text":"Etymology tree\nLatin lacūna\nEnglish lacuna\nFrom Latin lacūna.","senses":[{"glosses":["A gap."],"examples":[{"text":"A lacuna in the text.","ref":"1900, A. Writer, A Book"}]}]}
{"word":"zymurgy","lang_code":"en","pos":"adj","senses":[{"glosses":["About brewing."]}]}`
	oewn := `<LexicalResource><Lexicon id="oewn">
		<LexicalEntry id="e1"><Lemma writtenForm="tongs" partOfSpeech="n"/></LexicalEntry>
		<LexicalEntry id="e2"><Lemma writtenForm="lacuna" partOfSpeech="n"/></LexicalEntry>
		<Synset id="s1" members="e1 e2"><SynsetRelation relType="hypernym" target="s2"/></Synset>
		<Synset id="s2" members="e1"/>
	</Lexicon></LexicalResource>`
	res, err := pipeline.Build(pipeline.Sources{
		Freq: strings.NewReader(freq.String()), Kaikki: strings.NewReader(kaikki), OEWN: strings.NewReader(oewn),
	})
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "vocab.db")
	if _, err := pipeline.Write(path, "pipeline-build", res); err != nil {
		t.Fatal(err)
	}
	db, err := sql.Open("sqlite", "file:"+path+"?mode=ro&immutable=1")
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close() }()
	h, err := httpapi.New(httpapi.Config{
		Service: service.New(store.New(db)),
		Dist:    fstest.MapFS{"index.html": {Data: []byte("shell")}},
	})
	if err != nil {
		t.Fatal(err)
	}
	card := func(path string) api.Card {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest("GET", path, nil))
		if rec.Code != 200 {
			t.Fatalf("%s = %d %s", path, rec.Code, rec.Body)
		}
		return decodeCard(t, rec)
	}

	lacuna := card("/api/random?band=2")
	if lacuna.Slug != "lacuna" || lacuna.Definition != "A gap." || lacuna.Score != 30 || lacuna.DataBuild != "pipeline-build" {
		t.Errorf("lacuna = %+v", lacuna)
	}
	if lacuna.Etymology == nil || *lacuna.Etymology != "From Latin lacūna." {
		t.Errorf("etymology = %v", lacuna.Etymology)
	}
	if lacuna.Example == nil || lacuna.ExampleRef == nil || *lacuna.ExampleRef != "1900, A. Writer, A Book" {
		t.Errorf("example = %v, ref = %v", lacuna.Example, lacuna.ExampleRef)
	}
	// Linked as both synonym and broader: listed once, as a synonym.
	if want := []api.RelatedLink{{Slug: "tongs", Kind: "synonym"}}; !reflect.DeepEqual(lacuna.Related, want) {
		t.Errorf("related = %+v, want %+v", lacuna.Related, want)
	}
	if today := card("/api/today"); today.Slug != "lacuna" {
		t.Errorf("today = %q", today.Slug)
	}
	if obscure := card("/api/random?band=3"); obscure.Pos != "adjective" || obscure.ExampleRef != nil {
		t.Errorf("zymurgy = %+v", obscure)
	}
}
