package httpapi

import (
	"testing"
	"time"
)

func TestRateLimiterPrunesIdleBuckets(t *testing.T) {
	now := time.Date(2026, 12, 20, 12, 0, 0, 0, time.UTC)
	clock := func() time.Time { return now }
	l := newRateLimiter(RateLimitConfig{Limit: 10, Burst: 1}, clock)

	for _, ip := range []string{"a", "b"} {
		if ok, _ := l.allow(ip); !ok {
			t.Fatalf("first request from %s denied", ip)
		}
	}
	if len(l.buckets) != 2 {
		t.Fatalf("buckets = %d, want 2", len(l.buckets))
	}

	now = now.Add(2 * time.Minute)
	if ok, _ := l.allow("c"); !ok {
		t.Fatal("request from c denied")
	}
	if len(l.buckets) != 3 {
		t.Fatalf("buckets before idle expiry = %d, want 3", len(l.buckets))
	}

	now = now.Add(rateIdleTTL + time.Minute)
	if ok, _ := l.allow("d"); !ok {
		t.Fatal("request from d denied")
	}
	if len(l.buckets) != 1 {
		t.Fatalf("buckets after prune = %d, want 1 (%v)", len(l.buckets), l.buckets)
	}
	if _, ok := l.buckets["d"]; !ok {
		t.Error("new bucket d missing after prune")
	}
}

func TestRateLimiterRefillsAndReportsWait(t *testing.T) {
	now := time.Date(2026, 12, 20, 12, 0, 0, 0, time.UTC)
	l := newRateLimiter(RateLimitConfig{Limit: 1, Burst: 2}, func() time.Time { return now })

	for i := 0; i < 2; i++ {
		if ok, _ := l.allow("ip"); !ok {
			t.Fatalf("request %d denied", i)
		}
	}
	ok, wait := l.allow("ip")
	if ok || wait != time.Second {
		t.Fatalf("empty bucket = ok:%v wait:%v, want false 1s", ok, wait)
	}
	now = now.Add(500 * time.Millisecond)
	ok, wait = l.allow("ip")
	if ok || wait != time.Second {
		t.Fatalf("half token = ok:%v wait:%v, want false 1s", ok, wait)
	}
	now = now.Add(500 * time.Millisecond)
	if ok, wait := l.allow("ip"); !ok || wait != 0 {
		t.Fatalf("full token = ok:%v wait:%v, want true 0", ok, wait)
	}
}
