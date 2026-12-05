package cache

import (
	"context"
	"sync"
	"time"
)

// Cache serializes refreshes of one upstream value and keeps the last good value when a refresh fails.
type Cache[T any] struct {
	TTL      time.Duration
	RetryTTL time.Duration

	mu        sync.Mutex
	data      *T
	nextFetch time.Time
}

// Get returns nil until a load has succeeded.
func (cache *Cache[T]) Get(ctx context.Context, now func() time.Time, load func(context.Context) (T, error)) *T {
	cache.mu.Lock()
	defer cache.mu.Unlock()
	if !now().Before(cache.nextFetch) {
		// A disconnected caller should not cancel the shared refresh; the HTTP client's timeout bounds it.
		data, err := load(context.WithoutCancel(ctx))
		if err != nil {
			cache.nextFetch = now().Add(cache.RetryTTL)
		} else {
			cache.data = &data
			cache.nextFetch = now().Add(cache.TTL)
		}
	}
	return cache.data
}
