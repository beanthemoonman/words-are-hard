package httpapi

import (
	"math"
	"sync"
	"time"
)

// RateLimitConfig is a token bucket per client IP. Limit is tokens per second.
type RateLimitConfig struct {
	Limit float64
	Burst int
}

const (
	rateIdleTTL       = 10 * time.Minute
	ratePruneInterval = time.Minute
)

type bucket struct {
	tokens float64
	last   time.Time
}

type rateLimiter struct {
	limit     float64
	burst     float64
	now       func() time.Time
	mu        sync.Mutex
	buckets   map[string]*bucket
	lastPrune time.Time
}

func newRateLimiter(cfg RateLimitConfig, now func() time.Time) *rateLimiter {
	if cfg.Limit <= 0 {
		cfg.Limit = 1
	}
	if cfg.Burst < 1 {
		cfg.Burst = 1
	}
	if now == nil {
		now = time.Now
	}
	return &rateLimiter{
		limit:   cfg.Limit,
		burst:   float64(cfg.Burst),
		now:     now,
		buckets: make(map[string]*bucket),
	}
}

// allow takes one token for ip, returning false and how long to wait when empty.
func (l *rateLimiter) allow(ip string) (bool, time.Duration) {
	l.mu.Lock()
	defer l.mu.Unlock()

	now := l.now()
	if l.lastPrune.IsZero() {
		l.lastPrune = now
	}
	if now.Sub(l.lastPrune) >= ratePruneInterval {
		l.prune(now)
		l.lastPrune = now
	}

	b, ok := l.buckets[ip]
	if !ok {
		b = &bucket{tokens: l.burst, last: now}
		l.buckets[ip] = b
	}
	if elapsed := now.Sub(b.last).Seconds(); elapsed > 0 {
		b.tokens += elapsed * l.limit
		if b.tokens > l.burst {
			b.tokens = l.burst
		}
	}
	b.last = now

	if b.tokens >= 1 {
		b.tokens--
		return true, 0
	}
	wait := int(math.Ceil((1 - b.tokens) / l.limit))
	if wait < 1 {
		wait = 1
	}
	return false, time.Duration(wait) * time.Second
}

func (l *rateLimiter) prune(now time.Time) {
	for ip, b := range l.buckets {
		if now.Sub(b.last) > rateIdleTTL {
			delete(l.buckets, ip)
		}
	}
}
