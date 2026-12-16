import { MAGAZINE_CACHE_HEADERS } from '$lib/magazine/cacheHeaders';
import { getLegalDoc } from '$lib/server/legalDocs';
import type { PageServerLoad } from './$types';

/** Legal page rendered from docs/jogi/ (see $lib/server/legalDocs); this load reads no Firestore. */
export const load: PageServerLoad = ({ setHeaders }) => {
	setHeaders(MAGAZINE_CACHE_HEADERS);
	return { doc: getLegalDoc('felhasznalasi-feltetelek') };
};
