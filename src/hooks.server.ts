import type { Handle, RequestEvent } from '@sveltejs/kit';
import { cacheTagHeader } from '$lib/magazine/cacheTags.js';
import { isCollectionSlug } from '$lib/magazine/firestore';

/**
 * Routes whose page shows only its own document (plus site-wide parts such as banners
 * and counts). A save-triggered sync purges them only when their own path changed; the
 * nightly sync and the FireCMS / patika syncs purge the whole site. Every other cached
 * route lists other pages and also gets the `nav` tag. `/[...path]` is decided per
 * request: a collection slug lists articles, anything else is one document.
 */
const OWN_DOCUMENT_ROUTES = new Set([
	'/receptsarok/[year=year]/[id]',
	'/kviz/[...id]',
	'/patika',
	'/impresszum',
	'/felhasznalasi-feltetelek',
	'/adatkezelesi-tajekoztato',
	'/404/[...path]'
]);

function listsOtherPages(event: RequestEvent): boolean {
	const id = event.route.id;
	if (id === '/[...path]') return isCollectionSlug(event.params.path ?? '');
	return !(id && OWN_DOCUMENT_ROUTES.has(id));
}

/**
 * Adds `Netlify-Cache-Tag` to every response the CDN caches (the ones that carry
 * `Netlify-CDN-Cache-Control`, set via `MAGAZINE_CACHE_HEADERS`), so a sync can purge
 * the changed pages instead of the whole site. `event.url` is the page URL also for a
 * `__data.json` request, so a page and its data share the tag. See AGENTS.md › Netlify
 * costs.
 */
export const handle: Handle = async ({ event, resolve }) => {
	const response = await resolve(event);
	if (
		response.headers.has('netlify-cdn-cache-control') &&
		!response.headers.has('netlify-cache-tag')
	) {
		try {
			response.headers.set(
				'Netlify-Cache-Tag',
				cacheTagHeader(event.url.pathname, listsOtherPages(event))
			);
		} catch {
			// Immutable headers (a passed-through fetch Response): cached untagged, so
			// only a whole-site purge or a deploy clears it.
		}
	}
	return response;
};
