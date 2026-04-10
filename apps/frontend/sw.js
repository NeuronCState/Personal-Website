// Neuron Service Worker - minimal stub
// The full PWA service worker is not available in this deployment
const CACHE_NAME = 'neuron-v1';
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(clients.claim()));
self.addEventListener('fetch', e => e.respondWith(fetch(e.request).catch(() => caches.match(e.request))));
