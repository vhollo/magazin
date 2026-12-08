import fs from 'node:fs'
import path from 'node:path'
import { chooseWinner, pickRedirectTarget, titleMatchScore } from '../../src/lib/receptsarokDedupeShared.js'
import {
  isDescriptionAuthorCompatible,
  normalizeText,
  parseYearFromMagazinPath,
} from '../../src/lib/modxToRsParser.js'

/** Legacy MODX tree: `receptsarok/{category}/{slug}` (no year in path). */
export function isReceptsarokLegacyModxPath(doc) {
  const pathKey = String(doc?.path ?? '')
    .trim()
    .replace(/^\/+/, '')
  const parts = pathKey.split('/').filter(Boolean)
  return parts[0] === 'receptsarok' && parts.length >= 3 && Boolean(parts[2])
}

/**
 * Magazine `recept` row eligible for redirect + free sync.
 * Same single-tag gate as dedupe pipeline, plus legacy Receptsarok MODX paths.
 */
export function isMagazineRecipeDoc(doc) {
  const tags = Array.isArray(doc?.tv?.tags) ? doc.tv.tags : []
  const norm = tags.map((t) => normalizeText(t))
  if (norm.length === 1 && norm[0] === 'recept') return true
  return isReceptsarokLegacyModxPath(doc)
}

/**
 * Match by slug under `receptsarok/{category}/{id}` (year from catalogue, not URL).
 *
 * @param {Record<string, unknown>} doc
 * @param {Record<string, unknown>[]} published
 * @returns {{ year: number; id: string; reason: string } | null}
 */
function matchReceptsarokLegacyPathAlias(doc, published) {
  if (!isReceptsarokLegacyModxPath(doc)) return null
  const aliasNorm = normalizeText(doc.alias)
  if (!aliasNorm) return null
  const byAlias = published.filter((recipe) => normalizeText(recipe.id) === aliasNorm)
  if (byAlias.length === 0) return null
  const { winner: contentWinner } = chooseWinner(byAlias)
  const redirectTarget = pickRedirectTarget(byAlias, contentWinner)
  if (redirectTarget?.year != null && redirectTarget?.id) {
    return {
      year: Number(redirectTarget.year),
      id: String(redirectTarget.id),
      reason: 'receptsarok-path-alias',
    }
  }
  return null
}

/**
 * Match a magazine `recept` doc to a Receptsarok recipe (same rules as dedupe pipeline).
 *
 * @param {Record<string, unknown>} doc — processed MODX doc (with tv, path, alias, title…)
 * @param {Record<string, unknown>[]} recipes — published Receptsarok recipes
 * @returns {{ year: number; id: string; reason: string } | null}
 */
export function matchReceptsarokRedirectTarget(doc, recipes) {
  if (!isMagazineRecipeDoc(doc)) return null

  const published = recipes.filter((r) => r.published !== false)

  const legacyPathMatch = matchReceptsarokLegacyPathAlias(doc, published)
  if (legacyPathMatch) return legacyPathMatch

  const aliasNorm = normalizeText(doc.alias)

  const scored = published
    // Description as-is (a section label like „Receptsarok – Indiából” also narrows the
    // candidates to recipes credited the same way) plus the szerzo/„X receptje” credit.
    .filter(
      (recipe) =>
        isDescriptionAuthorCompatible(doc?.description, recipe?.author) &&
        isDocAuthorCompatible(doc, recipe)
    )
    .map((recipe) => ({
      recipe,
      score: titleMatchScore(doc, recipe) + (normalizeText(recipe.id) === aliasNorm && aliasNorm ? 40 : 0),
    }))
    .filter((entry) => entry.score >= 60)
    .sort((a, b) => b.score - a.score)

  if (scored.length > 0) {
    const candidates = scored.map((entry) => entry.recipe)
    const { winner: contentWinner, reason } = chooseWinner(candidates)
    const redirectTarget = pickRedirectTarget(candidates, contentWinner)
    if (redirectTarget?.year != null && redirectTarget?.id) {
      return {
        year: Number(redirectTarget.year),
        id: String(redirectTarget.id),
        reason: reason ?? 'match',
      }
    }
  }

  // The alias fallbacks below match on the URL slug alone, so they need the same author
  // gate as the title match: a generic slug like `joghurttorta` or `toltott-paprika`
  // otherwise lands on another author's recipe of the same name.
  const sameAuthor = published.filter((recipe) => isDocAuthorCompatible(doc, recipe))
  const id = String(doc.alias || '').trim()
  if (id && aliasNorm) {
    const byAlias = sameAuthor.filter((recipe) => normalizeText(recipe.id) === aliasNorm)
    if (byAlias.length > 0) {
      const { winner: contentWinner } = chooseWinner(byAlias)
      const redirectTarget = pickRedirectTarget(byAlias, contentWinner)
      if (redirectTarget) {
        return {
          year: Number(redirectTarget.year),
          id: String(redirectTarget.id),
          reason: 'alias-id',
        }
      }
    }
  }

  const year = parseYearFromMagazinPath(doc.path)
  if (id && sameAuthor.some((r) => Number(r.year) === year && String(r.id) === id)) {
    return { year, id, reason: 'alias-year' }
  }

  return null
}

/**
 * Whether the article's credited author fits the recipe's author. The credit is the
 * first `szerzo` TV, else a description of the form „X receptje” — other descriptions
 * are section labels („Receptsarok”, „Receptek húsvétra”), not authors. When both the
 * credit and `recipe.author` are set, one must contain the other; an empty side never
 * blocks.
 *
 * @param {Record<string, any>} doc
 * @param {Record<string, any>} recipe
 */
export function isDocAuthorCompatible(doc, recipe) {
  const szerzo = Array.isArray(doc?.tv?.szerzo) ? doc.tv.szerzo[0]?.name : ''
  const description = String(doc?.description ?? '')
  const credit = normalizeText(
    szerzo || (/\breceptje\b/i.test(description) ? description.replace(/\breceptje\b/i, '') : '')
  )
  const recipeAuthor = normalizeText(recipe?.author ?? '')
  if (!credit || !recipeAuthor) return true
  return credit.includes(recipeAuthor) || recipeAuthor.includes(credit)
}

export function redirectPathForTarget({ year, id }) {
  return `/receptsarok/${year}/${encodeURIComponent(id)}`
}

/**
 * @param {string} recipesJsonPath
 * @returns {Record<string, unknown>[]}
 */
export function loadRecipesFromJson(recipesJsonPath) {
  const raw = fs.readFileSync(recipesJsonPath, 'utf8')
  const parsed = JSON.parse(raw)
  return Array.isArray(parsed) ? parsed : []
}

/**
 * Resolve redirect for sync: static manifest first, then live recipe match.
 *
 * @param {Record<string, unknown>} doc — in-progress MODX doc (before docFields)
 * @param {import('../../src/lib/modx/transform.ts').ReceptsarokRedirectMaps} redirectMaps
 * @param {Record<string, unknown>[]} recipes
 * @param {string | undefined} fallbackRedirect
 * @returns {{ redirect?: string; dynamicEntry?: { modxContentId: number; path: string; year: number; id: string } }}
 */
export function resolveReceptsarokRedirect(doc, redirectMaps, recipes, fallbackRedirect) {
  const byId =
    Number.isFinite(doc.id) ? redirectMaps.byContentId.get(Number(doc.id)) : undefined
  const pathKey = String(doc.path ?? '')
    .trim()
    .replace(/^\/+/, '')
  const byPath = pathKey ? redirectMaps.byPath.get(pathKey) : undefined
  const staticTarget = byId || byPath || fallbackRedirect
  if (typeof staticTarget === 'string' && staticTarget.trim()) {
    return { redirect: staticTarget.trim() }
  }

  const match = matchReceptsarokRedirectTarget(doc, recipes)
  if (!match || !doc.path) return {}

  const redirect = redirectPathForTarget(match)
  return {
    redirect,
    dynamicEntry: {
      modxContentId: Number(doc.id),
      path: pathKey,
      year: match.year,
      id: match.id,
    },
  }
}
