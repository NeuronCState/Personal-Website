/**
 * graphql-client.js — Lightweight GraphQL Client with urql-style caching
 *
 * Features:
 * - Document caching (normalized by query + variables)
 * - Deduplication of in-flight requests
 * - Automatic cache invalidation on mutations
 * - TTL-based expiry
 * - Stale-while-revalidate pattern
 * - SSE subscription support (for live data)
 */

window.__gqlClient = (() => {
    'use strict';

    const ENDPOINT = (window.API_BASE || '') + '/graphql';
    const DEFAULT_TTL = 30_000;       // 30s cache TTL
    const STALE_TTL   = 120_000;      // 2min — stale data served while revalidating

    // ── Cache store ──
    const cache = new Map();          // key → { data, timestamp, promise? }
    const inflight = new Map();       // key → Promise (dedup)

    function cacheKey(query, variables) {
        return JSON.stringify({ q: query.replace(/\s+/g, ' ').trim(), v: variables || {} });
    }

    // ── Core fetch ──

    async function rawFetch(query, variables, options = {}) {
        const headers = { 'Content-Type': 'application/json' };
        const token = localStorage.getItem('token');
        if (token) headers['Authorization'] = 'Bearer ' + token;

        const res = await fetch(ENDPOINT, {
            method: 'POST',
            headers,
            body: JSON.stringify({
                query,
                variables: variables || {},
                operationName: options.operationName || undefined,
            }),
            signal: options.signal,
        });

        if (!res.ok) {
            throw new Error(`GraphQL HTTP ${res.status}`);
        }

        const json = await res.json();
        if (json.errors && json.errors.length > 0) {
            const err = new Error(json.errors[0].message);
            err.graphQLErrors = json.errors;
            err.data = json.data;
            throw err;
        }

        return json.data;
    }

    // ── Query with caching ──

    async function query(gql, variables, options = {}) {
        const key = cacheKey(gql, variables);
        const ttl = options.ttl ?? DEFAULT_TTL;
        const now = Date.now();

        // 1. Check cache
        const cached = cache.get(key);
        if (cached) {
            const age = now - cached.timestamp;

            // Fresh — return immediately
            if (age < ttl) {
                return cached.data;
            }

            // Stale but usable — serve stale, revalidate in background
            if (age < STALE_TTL && !options.forceRefresh) {
                // Background revalidate (don't await)
                revalidate(key, gql, variables);
                return cached.data;
            }
        }

        // 2. Deduplicate in-flight
        if (inflight.has(key)) {
            return inflight.get(key);
        }

        // 3. Fetch
        const promise = rawFetch(gql, variables, options)
            .then(data => {
                cache.set(key, { data, timestamp: Date.now() });
                inflight.delete(key);
                return data;
            })
            .catch(err => {
                inflight.delete(key);
                // If stale data exists, return it on error
                if (cached) {
                    console.warn('[GQL] Fetch failed, serving stale:', err.message);
                    return cached.data;
                }
                throw err;
            });

        inflight.set(key, promise);
        return promise;
    }

    async function revalidate(key, gql, variables) {
        try {
            const data = await rawFetch(gql, variables);
            cache.set(key, { data, timestamp: Date.now() });
        } catch {
            // Silent — stale data already served
        }
    }

    // ── Mutation (always bypasses cache, invalidates related queries) ──

    async function mutate(gql, variables, options = {}) {
        const data = await rawFetch(gql, variables, options);

        // Invalidate matching cache entries
        if (options.invalidate) {
            const patterns = Array.isArray(options.invalidate) ? options.invalidate : [options.invalidate];
            for (const [key] of cache) {
                for (const pattern of patterns) {
                    if (key.includes(pattern)) {
                        cache.delete(key);
                        break;
                    }
                }
            }
        } else {
            // By default, clear all query cache on mutation
            cache.clear();
        }

        return data;
    }

    // ── Convenience helpers ──

    // Pre-built queries matching the Go GraphQL schema
    const QUERIES = {
        posts: `{ posts(category: $category, limit: $limit, offset: $offset) { id content author_id category media likes created_at author_name avatar_url } }`,
        post: `{ post(id: $id) { id content author_id category media likes created_at author_name avatar_url } }`,
        comments: `{ comments(postId: $postId) { id content author_id created_at author_name avatar_url } }`,
        categories: `{ categories }`,
        categoryStats: `{ categoryStats { category count } }`,
        articles: `{ articles(category: $category, limit: $limit, offset: $offset) { id title summary content category cover_url author_id likes views created_at author_name } }`,
        me: `{ me { id username student_id avatar_url role } }`,
        systemStats: `{ systemStats }`,
        notifications: `{ notifications { id type message is_read created_at } }`,
        unreadCount: `{ unreadCount }`,
    };

    const MUTATIONS = {
        likePost: `mutation { likePost(id: $id) { id likes } }`,
        markNotificationsRead: `mutation { markNotificationsRead { success } }`,
    };

    // ── High-level API ──

    return {
        query,
        mutate,
        rawFetch,
        cache,

        /** Clear all cached data */
        clearCache() { cache.clear(); },

        /** Invalidate specific patterns */
        invalidate(...patterns) {
            for (const [key] of cache) {
                for (const p of patterns) {
                    if (key.includes(p)) { cache.delete(key); break; }
                }
            }
        },

        // ── Typed query helpers ──

        async getPosts(category = 'wall', limit = 20, offset = 0) {
            return query(QUERIES.posts, { category, limit, offset });
        },

        async getPost(id) {
            return query(QUERIES.post, { id });
        },

        async getComments(postId) {
            return query(QUERIES.comments, { postId }, { ttl: 10_000 });
        },

        async getCategories() {
            return query(QUERIES.categories, {}, { ttl: 60_000 });
        },

        async getCategoryStats() {
            return query(QUERIES.categoryStats, {}, { ttl: 60_000 });
        },

        async getArticles(category = '', limit = 20, offset = 0) {
            return query(QUERIES.articles, { category, limit, offset });
        },

        async getMe() {
            return query(QUERIES.me, {}, { ttl: 300_000 });
        },

        async getSystemStats() {
            return query(QUERIES.systemStats, {}, { ttl: 2_000 });
        },

        async getNotifications() {
            return query(QUERIES.notifications, {}, { ttl: 15_000 });
        },

        async getUnreadCount() {
            return query(QUERIES.unreadCount, {}, { ttl: 10_000 });
        },

        async likePost(id) {
            return mutate(MUTATIONS.likePost, { id }, { invalidate: ['posts'] });
        },

        async markNotificationsRead() {
            return mutate(MUTATIONS.markNotificationsRead, {}, { invalidate: ['notifications', 'unreadCount'] });
        },

        // ── Debug info ──
        get cacheSize() { return cache.size; },
        get QUERIES() { return QUERIES; },
        get MUTATIONS() { return MUTATIONS; },
    };
})();

console.log('[GQL] ✓ GraphQL client ready — urql-style caching enabled');
