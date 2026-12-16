/**
 * Purge the Netlify CDN cache after a sync (optional).
 * Env: PHASE; NETLIFY_SITE_ID / NETLIFY_ACCESS_TOKEN (production project `testdiabeteshu`) or,
 * when PHASE=dev, NETLIFY_SITE_ID_DEV / NETLIFY_ACCESS_TOKEN_DEV (dev project `diabeteshu`).
 *
 * Netlify's purge API (`POST /api/v1/purge`) purges by cache tag or the whole
 * site — there is no purge-by-path. Every cached response carries a path tag and,
 * on pages that list other pages, the `nav` tag (`src/lib/magazine/cacheTags.js`,
 * set in `src/hooks.server.ts`). `purgeNetlifyPaths` purges the changed paths' tags
 * plus `nav`, so unchanged article and recipe pages stay cached; a whole-site purge
 * is for the nightly scheduled sync, full backfills and the FireCMS / patika syncs.
 * Each whole-site purge makes every page render again on its next request, which
 * is billed as function compute on the credit plan (AGENTS.md › Netlify costs).
 *
 * Failures are non-fatal: always resolves, never throws.
 */
import { MAX_PURGE_TAGS, NAV_CACHE_TAG, pathCacheTag } from '../../src/lib/magazine/cacheTags.js'

/**
 * The site keeps some Firestore docs in a 60 s per-serverless-instance cache:
 * `meta/stats` (getSiteStats — counts + siteConf), `collections/rs-home`
 * (getReceptsarokHome), `collections/authors` (authorsCache). Right after a sync
 * rewrites one of them, an instance that read the old copy shortly before keeps
 * serving it for up to 60 s, and a page it renders after the purge stays in the
 * CDN for 24 h with the old data. A purge at least this long after the last such
 * write cannot hit that window. Keep it above those TTLs and in step with
 * `CACHE_TTL_WAIT_SECONDS` in .github/workflows/cms-sync.yml and
 * sync-receptsarok-patika.yml.
 */
export const SITE_CACHE_TTL_WAIT_MS = 65_000

/**
 * Netlify credentials for the current phase. `PHASE=dev` selects the `_DEV` pair (dev
 * project); an empty or unset PHASE selects the unsuffixed pair (production project).
 * GitHub Actions leaves PHASE unset, so the workflows use the unsuffixed secrets.
 * There is no fallback between the two pairs, so a dev run can never purge production.
 *
 * @returns {{ siteId?: string, token?: string, siteVar: string, tokenVar: string }}
 */
function netlifyCredentials() {
  const suffix = process.env.PHASE === 'dev' ? '_DEV' : ''
  const siteVar = `NETLIFY_SITE_ID${suffix}`
  const tokenVar = `NETLIFY_ACCESS_TOKEN${suffix}`
  return { siteId: process.env[siteVar], token: process.env[tokenVar], siteVar, tokenVar }
}

/**
 * @param {string} siteId
 * @param {string} token
 * @returns {Promise<{ ok: boolean, status?: number, body?: string, error?: string }>}
 */
async function purgeWholeSite(siteId, token) {
  return postPurge(token, { site_id: siteId }, 'whole site')
}

/**
 * @param {string} siteId
 * @param {string} token
 * @param {string[]} tags
 */
async function purgeTags(siteId, token, tags) {
  return postPurge(token, { site_id: siteId, cache_tags: tags }, `${tags.length} cache tag(s)`)
}

/**
 * @param {string} token
 * @param {Record<string, unknown>} body
 * @param {string} what log context
 * @returns {Promise<{ ok: boolean, status?: number, body?: string, error?: string }>}
 */
async function postPurge(token, body, what) {
  try {
    const res = await fetch('https://api.netlify.com/api/v1/purge', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    })

    if (!res.ok) {
      const text = await res.text()
      console.warn(`Netlify purge failed (${what}): status=${res.status}, response=${text.slice(0, 500)}`)
      return { ok: false, status: res.status, body: text }
    }

    console.log(`Netlify purge OK: status=${res.status} (${what})`)
    return { ok: true, status: res.status }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.warn(`Netlify purge error (${what}): ${message}`)
    return { ok: false, error: message }
  }
}

/**
 * Whole-site purge: every cached page renders again on its next request. For the
 * nightly scheduled sync (bounds how long a page can show stale site-wide data such
 * as the article counts or another article's changed title to one day) and for runs
 * that change too much to list.
 *
 * @param {string} reason log context
 */
export async function purgeNetlifyWholeSite(reason) {
  const { siteId, token, siteVar, tokenVar } = netlifyCredentials()
  if (!siteId || !token) {
    console.log(`Netlify purge: skipped (${siteVar} or ${tokenVar} not set)`)
    return { skipped: true, reason: 'missing_env' }
  }
  console.log(`Netlify purge: whole site (${reason})`)
  const result = await purgeWholeSite(siteId, token)
  return { ...result, scope: 'site' }
}

/**
 * Purge the changed pages: each path's cache tag plus `nav` (every page that lists
 * other pages, since a changed page can appear in any listing). With `wholeSite`, or
 * when there are more tags than MAX_PURGE_TAGS, purges the whole site instead.
 *
 * @param {string[]} paths site paths without domain, e.g. ['hirek/foo', '/receptsarok/2016/123']
 * @param {{ wholeSite?: boolean }} [options]
 */
export async function purgeNetlifyPaths(paths, { wholeSite = false } = {}) {
  const { siteId, token, siteVar, tokenVar } = netlifyCredentials()

  if (!siteId || !token) {
    console.log(`Netlify purge: skipped (${siteVar} or ${tokenVar} not set)`)
    return { skipped: true, reason: 'missing_env' }
  }

  if (!paths?.length && !wholeSite) {
    console.log('Netlify purge: skipped (no changed paths)')
    return { skipped: true, reason: 'empty' }
  }

  const unique = [...new Set((paths ?? []).map((p) => `/${String(p).replace(/^\/+/, '')}`))]
  const tags = [NAV_CACHE_TAG, ...new Set(unique.map(pathCacheTag))]

  if (wholeSite || tags.length > MAX_PURGE_TAGS) {
    console.log(
      `Netlify purge: whole site (${wholeSite ? 'requested' : `${tags.length} tags > ${MAX_PURGE_TAGS}`}; ${unique.length} changed path(s))`
    )
    const result = await purgeWholeSite(siteId, token)
    return { ...result, scope: 'site', count: unique.length, paths: unique }
  }

  console.log(`Netlify purge: ${unique.length} changed path(s) + nav: ${unique.join(', ')}`)
  const result = await purgeTags(siteId, token, tags)
  return { ...result, scope: 'tags', tags, count: unique.length, paths: unique }
}

/**
 * Second purge of the same scope (the same tags, or the whole site),
 * SITE_CACHE_TTL_WAIT_MS after the call. For a run that
 * rewrote a doc the site caches for 60 s (see SITE_CACHE_TTL_WAIT_MS): the first
 * purge shows the changed pages at once, this one evicts the pages rendered in
 * the meantime from a stale instance cache. Call it after the run's last write of
 * such a doc. Skipped unless the first purge succeeded. Never throws.
 *
 * @param {{ ok?: boolean, scope?: 'tags' | 'site', tags?: string[] }} firstResult the `purgeNetlifyPaths` result
 * @param {string} reason log context: which cached docs the run rewrote
 */
export async function repurgeAfterSiteCaches(firstResult, reason) {
  const { siteId, token } = netlifyCredentials()
  if (!firstResult?.ok || !siteId || !token) {
    return { skipped: true, reason: 'first_purge_not_ok' }
  }
  console.log(
    `Netlify re-purge in ${SITE_CACHE_TTL_WAIT_MS / 1000} s — rewrote ${reason}, which the site caches for 60 s`
  )
  await new Promise((resolve) => setTimeout(resolve, SITE_CACHE_TTL_WAIT_MS))
  return firstResult.scope === 'tags' && firstResult.tags?.length
    ? purgeTags(siteId, token, firstResult.tags)
    : purgeWholeSite(siteId, token)
}
