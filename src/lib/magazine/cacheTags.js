/**
 * Netlify cache tags for the CDN-cached SSR responses (`Netlify-Cache-Tag`), shared by
 * the site (`src/hooks.server.ts` sets them) and the sync scripts
 * (`scripts/lib/netlify-purge.mjs` purges by them). Both sides must build a path's tag
 * with `pathCacheTag`, or a purge misses the page.
 *
 * Every cached response carries its own path tag. Pages that list other pages (home,
 * collection pages, search, author pages, Receptsarok listings — anything not in the
 * page scope, see `hooks.server.ts`) also carry `NAV_CACHE_TAG`. A save-triggered sync
 * purges the changed paths plus `nav`, so the ~4 000 article and recipe pages that did
 * not change stay cached; the nightly scheduled sync purges the whole site. See
 * AGENTS.md › Netlify costs.
 */

/** Tag on every page that lists other pages; purged by every sync that changed a page. */
export const NAV_CACHE_TAG = 'nav';

/**
 * Above this many tags a purge goes whole-site instead (Netlify documents no limit on
 * tags per purge call; a response may carry at most 500 tags, so stay below that).
 */
export const MAX_PURGE_TAGS = 400;

/**
 * Cache tag of one site path. Accepts a URL pathname (percent-encoded, from the request)
 * or a raw Firestore `doc.path` / redirect target (with or without slashes); both give
 * the same tag. Netlify tags are case-insensitive and comma-separated in the header, so
 * the tag is lower-cased and any comma is encoded.
 *
 * @param {string} path
 * @returns {string}
 */
export function pathCacheTag(path) {
	let p = String(path ?? '').split(/[?#]/)[0];
	try {
		p = decodeURI(p);
	} catch {
		// malformed escape: keep the path as it came
	}
	p = p.replace(/^\/+|\/+$/g, '');
	return ('path:/' + encodeURI(p).replace(/,/g, '%2C')).toLowerCase().slice(0, 1024);
}

/**
 * `Netlify-Cache-Tag` header value for a response.
 *
 * @param {string} pathname request path (`event.url.pathname`)
 * @param {boolean} listsOtherPages true for nav-scope pages (see the module comment)
 * @returns {string}
 */
export function cacheTagHeader(pathname, listsOtherPages) {
	const tag = pathCacheTag(pathname);
	return listsOtherPages ? `${tag},${NAV_CACHE_TAG}` : tag;
}
