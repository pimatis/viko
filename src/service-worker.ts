/// <reference types="@sveltejs/kit" />
/// <reference lib="webworker" />
import { build, files, version } from '$service-worker';

// App shell cache. The name carries the build version so a deploy gets a fresh
// cache and `activate` can drop the old one.
const CACHE_PREFIX = 'viko-shell-';
const CACHE_NAME = `${CACHE_PREFIX}${version}`;
const APP_SHELL = ['/', '/editor'];
const APP_SHELL_FALLBACK = '/editor';
// Everything Vite emits plus the static files, so a reload works offline.
const PRECACHE_URLS = Array.from(new Set([...APP_SHELL, ...build, ...files]));

const sw = self as unknown as ServiceWorkerGlobalScope;

// Imported media and export files never travel through the network: they are
// blob: URLs backed by IndexedDB, and downloads are blob links. Guard anyway so
// a ranged or streamed media request can never be written into the shell cache.
function isCacheable(request: Request, url: URL): boolean {
	if (url.origin !== sw.location.origin) return false;
	if (request.cache === 'no-store') return false;
	if (request.headers.has('range')) return false;
	if (request.destination === 'video' || request.destination === 'audio') return false;
	return true;
}

async function precache(): Promise<void> {
	const cache = await caches.open(CACHE_NAME);
	// one missing file must not abort the whole install
	await Promise.all(
		PRECACHE_URLS.map(async (url) => {
			try {
				const response = await fetch(new Request(url, { cache: 'reload' }));
				if (response.ok) await cache.put(url, response);
			} catch {
				// offline mid-install: the runtime cache fills in on the next visit
			}
		})
	);
}

sw.addEventListener('install', (event) => {
	// No skipWaiting: a waiting worker lets the page show "new version ready"
	// with a Reload button instead of swapping the shell under the user.
	// Under `vite dev` the build list is empty, so the runtime cache below is
	// what makes a dev reload work offline.
	event.waitUntil(precache());
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			const keys = await caches.keys();
			await Promise.all(
				keys
					.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
					.map((key) => caches.delete(key))
			);
			await sw.clients.claim();
		})()
	);
});

sw.addEventListener('message', (event) => {
	if (event.data === 'SKIP_WAITING') void sw.skipWaiting();
});

// Navigations are network-first so a fresh deploy is picked up, with the cached
// shell as the offline fallback.
async function handleNavigation(request: Request): Promise<Response> {
	const cache = await caches.open(CACHE_NAME);
	try {
		const response = await fetch(request);
		if (response.ok && response.type === 'basic') {
			await cache.put(request, response.clone());
		}
		return response;
	} catch {
		const cached =
			(await cache.match(request)) ??
			(await cache.match(APP_SHELL_FALLBACK)) ??
			(await caches.match(APP_SHELL_FALLBACK));
		if (cached) return cached;
		return new Response('Offline', { status: 503, statusText: 'Offline' });
	}
}

// Assets are cache-first (build files are content-hashed) and refreshed in the
// background when they come from the static file set.
async function handleAsset(request: Request): Promise<Response> {
	const cache = await caches.open(CACHE_NAME);
	const cached = await cache.match(request);
	if (cached) {
		if (!build.includes(new URL(request.url).pathname)) {
			event_free_revalidate(request, cache);
		}
		return cached;
	}
	try {
		const response = await fetch(request);
		if (response.ok && response.type === 'basic') {
			await cache.put(request, response.clone());
		}
		return response;
	} catch (error) {
		const fallback = await caches.match(request);
		if (fallback) return fallback;
		throw error;
	}
}

function event_free_revalidate(request: Request, cache: Cache): void {
	void (async () => {
		try {
			const response = await fetch(request);
			if (response.ok && response.type === 'basic') await cache.put(request, response);
		} catch {
			// offline: keep what we have
		}
	})();
}

sw.addEventListener('fetch', (event) => {
	const request = event.request;
	if (request.method !== 'GET') return;
	const url = new URL(request.url);
	if (url.origin !== sw.location.origin) return;
	if (url.protocol === 'blob:' || url.protocol === 'data:') return;
	if (request.mode === 'navigate') {
		event.respondWith(handleNavigation(request));
		return;
	}
	if (!isCacheable(request, url)) return;
	event.respondWith(handleAsset(request));
});
