/**
 * SSR readers for Receptsarok UI collections.
 *
 * Pattern mirrors $lib/magazine/firestore: every route reads ONE precomputed
 * Firestore doc that the sync worker writes (one `.get()` per request).
 * If the doc is missing (sync not run yet), each helper falls back to the
 * existing `getRecipes()` JSON pipeline so the site keeps working during
 * the transition.
 */
import { db } from '$lib/firebase-admin';
import type {
	Category,
	Recipe,
	RecipeLayoutEntry,
	RecipeTeaser,
} from '$lib/receptsarok';
import {
	isRecipeFree,
	recipeSlug,
	stripRecipeGatedFields,
	toKeresTeaser,
	toLayoutRecipe,
} from '$lib/receptsarok';
import { getCategories, getRecipes } from '$lib/siteConf';

const COLLECTIONS = 'collections';

export const RS_HOME_DOC = 'rs-home';
/** @deprecated Use year shards + {@link RS_TEASERS_INDEX_DOC}. */
export const RS_TEASERS_DOC = 'rs-teasers';
export const RS_TEASERS_INDEX_DOC = 'rs-teasers-index';

export const rsTeasersShardDocId = (year: number | string): string =>
	`rs-teasers-${year}`;

/** `collections/rs-{categoryId}` */
export const rsCategoryDocId = (categoryId: string): string =>
	`rs-${categoryId}`;

export type ReceptsarokHomeDoc = {
	categories: Category[];
	totalRecipes: number;
	totalFree: number;
	freeCountsByCategory: Record<string, number>;
	generatedAt?: string;
};

export type ReceptsarokCategoryDoc = {
	category: string;
	cards: RecipeLayoutEntry[];
	count: number;
	generatedAt?: string;
};

export type ReceptsarokTeasersDoc = {
	teasersByKey: Record<string, RecipeTeaser>;
	generatedAt?: string;
};

type RecipePublished = Recipe & { published?: boolean };
const isPublished = (r: RecipePublished): boolean => r.published !== false;

async function readDoc<T>(docId: string): Promise<T | null> {
	const snap = await db.collection(COLLECTIONS).doc(docId).get();
	if (!snap.exists) return null;
	return snap.data() as T;
}

/**
 * `/receptsarok` grid: 7 categories with cover + per-category recipe & free counts.
 *
 * Falls back to in-process aggregation from `getRecipes()` + `getCategories()`
 * when `collections/rs-home` has not been built yet.
 */
async function fetchReceptsarokHome(): Promise<ReceptsarokHomeDoc> {
	const stored = await readDoc<ReceptsarokHomeDoc>(RS_HOME_DOC);
	if (stored && Array.isArray(stored.categories)) return stored;
	return buildReceptsarokHome();
}

// Short in-memory TTL cache (same shape as getKviz/getSiteStats). Both callers —
// the /receptsarok grid layout and the root layout's count fallback — render pages
// that are themselves CDN-cached for 24h, so a 60s per-instance cache here only
// spares the `collections/rs-home` read on cold/uncached renders. Per instance;
// concurrent refreshes coalesced; serves stale on a Firestore error (else rethrows,
// matching the previous throw-on-failure behaviour when no cache exists yet).
const RS_HOME_TTL_MS = 60_000;
let rsHomeCache: { data: ReceptsarokHomeDoc; ts: number } | null = null;
let rsHomeInflight: Promise<ReceptsarokHomeDoc> | null = null;

export async function getReceptsarokHome(): Promise<ReceptsarokHomeDoc> {
	if (rsHomeCache && Date.now() - rsHomeCache.ts < RS_HOME_TTL_MS) {
		return rsHomeCache.data;
	}
	if (rsHomeInflight) return rsHomeInflight;
	rsHomeInflight = fetchReceptsarokHome()
		.then((data) => {
			rsHomeCache = { data, ts: Date.now() };
			return data;
		})
		.catch((error) => {
			console.error('Error getting receptsarok home:', error);
			if (rsHomeCache) return rsHomeCache.data;
			throw error;
		})
		.finally(() => { rsHomeInflight = null; });
	return rsHomeInflight;
}

export async function buildReceptsarokHome(): Promise<ReceptsarokHomeDoc> {
	const [allRecipes, categories] = await Promise.all([
		getRecipes() as Promise<Recipe[]>,
		getCategories() as Promise<Category[]>,
	]);

	const published = allRecipes.filter(isPublished);

	const recipeCounts: Record<string, number> = {};
	const freeCountsByCategory: Record<string, number> = {};
	let totalFree = 0;
	for (const r of published) {
		recipeCounts[r.category] = (recipeCounts[r.category] || 0) + 1;
		if (isRecipeFree(r)) {
			freeCountsByCategory[r.category] = (freeCountsByCategory[r.category] || 0) + 1;
			totalFree += 1;
		}
	}

	const enrichedCategories: Category[] = categories.map((cat) => ({
		...cat,
		recipeCount: recipeCounts[cat.id] || 0,
	}));

	return {
		categories: enrichedCategories,
		totalRecipes: published.length,
		totalFree,
		freeCountsByCategory,
	};
}

/**
 * `/receptsarok/[category]` list: thin recipe cards for a single category.
 *
 * Each card is a `RecipeLayoutEntry` (teaser + ingredientNames + searchTerms,
 * no full ingredients or instructions).
 */
export async function getReceptsarokCategory(
	categoryId: string
): Promise<ReceptsarokCategoryDoc> {
	const stored = await readDoc<ReceptsarokCategoryDoc>(rsCategoryDocId(categoryId));
	if (stored && Array.isArray(stored.cards)) return stored;
	return buildReceptsarokCategory(categoryId);
}

export async function buildReceptsarokCategory(
	categoryId: string
): Promise<ReceptsarokCategoryDoc> {
	const allRecipes = (await getRecipes()) as Recipe[];
	const cards = allRecipes
		.filter(isPublished)
		.filter((r) => r.category === categoryId)
		.map(toLayoutRecipe);
	return {
		category: categoryId,
		cards,
		count: cards.length,
	};
}

/**
 * `/keres` shell: every published recipe's teaser keyed by `${year}/${id}`.
 *
 * @deprecated The /keres page now reads the `recipeTeaser` stored in the
 * MiniSearch index instead (same fields, zero Firestore reads). Kept as a
 * rollback path; the rs-teasers-{year} shards are still written by
 * sync:rs-collections.
 */
type ReceptsarokTeasersIndexDoc = {
	years?: number[];
	totalTeasers?: number;
	generatedAt?: string;
};

type ReceptsarokTeasersShardDoc = {
	year?: number;
	teasersByKey?: Record<string, RecipeTeaser>;
	count?: number;
	generatedAt?: string;
};

export async function getReceptsarokTeasers(): Promise<ReceptsarokTeasersDoc> {
	const index = await readDoc<ReceptsarokTeasersIndexDoc>(RS_TEASERS_INDEX_DOC);
	const years = Array.isArray(index?.years)
		? index.years.filter((y) => Number.isFinite(y))
		: [];

	if (years.length > 0) {
		const snaps = await Promise.all(
			years.map((year) => db.collection(COLLECTIONS).doc(rsTeasersShardDocId(year)).get())
		);
		const teasersByKey: Record<string, RecipeTeaser> = {};
		for (const snap of snaps) {
			if (!snap.exists) continue;
			const shard = snap.data() as ReceptsarokTeasersShardDoc;
			const year = Number(shard.year);
			const byId = shard.teasersByKey ?? {};
			for (const [id, teaser] of Object.entries(byId)) {
				teasersByKey[`${year}/${id}`] = teaser as RecipeTeaser;
			}
		}
		if (Object.keys(teasersByKey).length > 0) {
			return { teasersByKey, generatedAt: index?.generatedAt };
		}
	}

	const legacy = await readDoc<ReceptsarokTeasersDoc>(RS_TEASERS_DOC);
	if (legacy?.teasersByKey && Object.keys(legacy.teasersByKey).length > 0) {
		return legacy;
	}
	return buildReceptsarokTeasers();
}

export async function buildReceptsarokTeasers(): Promise<ReceptsarokTeasersDoc> {
	const recipes = (await getRecipes()) as Recipe[];
	const teasersByKey: Record<string, RecipeTeaser> = {};
	for (const r of recipes) {
		if (!isPublished(r)) continue;
		teasersByKey[`${r.year}/${r.id}`] = toKeresTeaser(r) as RecipeTeaser;
	}
	return { teasersByKey };
}

/**
 * `/receptsarok/[year]/[id]` detail: single recipe via direct doc lookup.
 *
 * Existing `sync-recipes-to-firestore.mjs` already keys recipes as
 * `recipes/{year}-{id}` (see `recipeSlug()`), so we can `get()` in O(1).
 *
 * Returns gated/teaser-only form when the recipe is not free, so the SSR
 * payload never leaks ingredients/instructions to unauthenticated visitors.
 */
export type RecipeDetailResult =
	| { ok: true; recipe: Recipe; isFree: boolean }
	| { ok: false; redirect?: string };

/** `{year}-{id}` recipe key → `/receptsarok/{year}/{id}`; null when malformed. */
function recipeKeyToPath(key: string): string | null {
	const match = /^(\d{4})-(.+)$/.exec(key);
	return match ? `/receptsarok/${match[1]}/${match[2]}` : null;
}

export async function getReceptsarokRecipe(
	year: number,
	id: string
): Promise<RecipeDetailResult> {
	if (!Number.isFinite(year)) return { ok: false };

	const direct = await db
		.collection('recipes')
		.doc(recipeSlug({ year, id }))
		.get();

	let raw: Recipe | null = direct.exists ? (direct.data() as Recipe) : null;

	if (!raw) {
		const all = (await getRecipes()) as Recipe[];
		raw = all.find((r) => r.year === year && r.id === id) ?? null;
	}

	if (!raw) return { ok: false };
	if ((raw as RecipePublished).published === false) {
		// An unpublished duplicate can name the recipe that replaces it (`redirectTo`),
		// so its old URL keeps working instead of turning into a 404.
		const redirect = raw.redirectTo ? recipeKeyToPath(raw.redirectTo) : null;
		return redirect ? { ok: false, redirect } : { ok: false };
	}

	const isFree = isRecipeFree(raw);
	const withFree: Recipe = { ...raw, free: isFree };
	const recipe = isFree ? withFree : stripRecipeGatedFields(withFree);
	return { ok: true, recipe, isFree };
}
