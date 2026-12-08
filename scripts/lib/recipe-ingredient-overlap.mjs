/**
 * "Same dish?" check shared by the MODX → Receptsarok update sync and the same-title
 * dedupe: two recipes are the same dish when they share at least half of their
 * ingredient names (relative to the shorter list). A same-named recipe by another
 * author (Joghurttorta, Töltött paprika, Kakaóscsiga, Meggyleves) shares few.
 */

/** Below this share of common ingredient names two recipes are different dishes. */
export const MIN_SHARED_INGREDIENT_RATIO = 0.5

function normalizeIngredientName(name) {
  return String(name ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/**
 * Share of ingredient names the two lists have in common, relative to the shorter list
 * (names compared case- and accent-insensitively). `null` when either list is empty —
 * then the check cannot tell, and callers keep their previous behaviour.
 *
 * @param {unknown} namesA
 * @param {unknown} namesB
 * @returns {number | null}
 */
export function sharedIngredientRatio(namesA, namesB) {
  const toSet = (names) =>
    new Set((Array.isArray(names) ? names : []).map(normalizeIngredientName).filter(Boolean))
  const a = toSet(namesA)
  const b = toSet(namesB)
  if (a.size === 0 || b.size === 0) return null
  let shared = 0
  for (const name of a) if (b.has(name)) shared += 1
  return shared / Math.min(a.size, b.size)
}

/**
 * Same dish unless the ingredient lists clearly differ (an empty list never separates).
 *
 * @param {{ ingredientNames?: unknown }} a
 * @param {{ ingredientNames?: unknown }} b
 */
export function isSameDish(a, b) {
  const ratio = sharedIngredientRatio(a?.ingredientNames, b?.ingredientNames)
  return ratio === null || ratio >= MIN_SHARED_INGREDIENT_RATIO
}
