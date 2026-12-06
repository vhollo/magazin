import { isListedDoc, type DocLike } from '$lib/modx/collections';

/** Roots whose pages are magazine articles (not forms or section pages). */
const ARTICLE_ROOTS = ['cikkek/', 'junior/', 'rendezveny/'];

/** An unlisted article is shown as archived once it is older than this. */
export const ARCHIVE_AGE_YEARS = 2;

/**
 * Archived article: a page that still renders at its URL but is not listed anywhere
 * (no real tags, see `isListedDoc`), lives under an article root and was published
 * more than `ARCHIVE_AGE_YEARS` years ago. `[...path]/+page.svelte` shows
 * `ArchiveNotice` in place of the top banner on these pages.
 */
export function isArchivedDoc(
	doc: DocLike & { path?: string; publishedon?: number },
	now: number = Date.now()
): boolean {
	if (isListedDoc(doc)) return false;
	const path = doc.path ?? '';
	if (!ARTICLE_ROOTS.some((root) => path.startsWith(root))) return false;
	const published = Number(doc.publishedon) * 1000;
	if (!Number.isFinite(published) || published <= 0) return false;
	const cutoff = new Date(now);
	cutoff.setFullYear(cutoff.getFullYear() - ARCHIVE_AGE_YEARS);
	return published < cutoff.getTime();
}
