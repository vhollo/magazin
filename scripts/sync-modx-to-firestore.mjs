/**
 * Incremental MODX → Firestore sync for magazine articles.
 *
 * 1. Read meta/sync.lastEdit
 * 2. SELECT rows with editedon > lastEdit (same filters as src/lib/modx/index.ts)
 * 2a. If MODX_FORCE_DOC_ID is set (save trigger), force-reprocess that doc even when
 *     editedon did not advance past lastEdit (so a single save always re-derives its tags)
 * 2b. SELECT magazine rows edited since lastEdit that are now unpublished/deleted → delete from Firestore
 * 3. Transform via src/lib/modx/transform.ts
 * 4. Upsert docs/{encodeDocPathId(path)}
 * 5. Recompute collections/{slug} (top 72 thin cards per tag query) and collections/home
 * 6. Build MiniSearch index, gzip-upload to Storage, update meta/search
 * 7. For magazine rows linked to Receptsarok (redirect match): set `free: true` on
 *    matching `recipes/{year}-{id}` + `recipes.json`; rebuild `collections/rs-home`
 *    (totalFree, freeCountsByCategory) via `sync:rs-collections:apply`
 * 8. Update meta/sync.lastEdit
 * 9. Date-driven publish/unpublish (MODX pub_date / unpub_date): every run executes
 *    the due entries of meta/publishSchedule and records new future dates
 *    (scripts/lib/publish-schedule.mjs)
 *
 * Usage:
 *   node scripts/sync-modx-to-firestore.mjs          # incremental
 *   node scripts/sync-modx-to-firestore.mjs --full   # one-time backfill (lastEdit ignored)
 *   node scripts/sync-modx-to-firestore.mjs --references-only  # backfill root weblink/reference redirects only
 *   node scripts/sync-modx-to-firestore.mjs --schedule-only    # only the due entries of meta/publishSchedule (no MySQL)
 *
 * Env: MODXDB_*, FIREBASE_ADMIN_KEY, FIREBASE_STORAGE_BUCKET, PUBLIC_BASE_URL (optional)
 * Optional: PHASE; NETLIFY_SITE_ID, NETLIFY_ACCESS_TOKEN or, with PHASE=dev, the *_DEV pair (edge-cache purge)
 */
import 'dotenv/config'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { drizzle } from 'drizzle-orm/mysql2'
import mysql from 'mysql2/promise'
import { eq, ne, desc, and, or, gt, gte, inArray } from 'drizzle-orm'
import {
  modx_site_content,
  modx_site_tmplvar_contentvalues,
} from '../drizzle/schema.ts'
import { getFirestoreDb } from './lib/firebase-admin.mjs'
import { encodeDocPathId, decodeDocPathId } from './lib/doc-path-id.mjs'
import { buildAndUploadSearchIndex, changedListedPaths } from './lib/search-index.mjs'
import { updateRelatedCards } from './lib/related-cards.mjs'
import { syncRecipeAuthorSlugs } from './lib/recipe-author-slugs.mjs'
import { modxLinkTargetIds, loadLinkTargetPaths } from './lib/modx-link-targets.mjs'
import { bumpRecipesRevision } from './lib/recipes-revision.mjs'
import { writeCollections } from './lib/magazine-collections.mjs'
import { createAuthorRecords, rebuildAuthorsAggregate } from './lib/authors-firestore.mjs'
import {
  loadProjectionDocsForSync,
  uploadProjectionSnapshot,
} from './lib/firestore-docs.mjs'
import { createReadCounter, formatReadCounts } from './lib/sync-read-counter.mjs'
import {
  purgeNetlifyPaths,
  purgeNetlifyWholeSite,
  repurgeAfterSiteCaches,
} from './lib/netlify-purge.mjs'
import {
  loadRecipesFromJson,
  resolveReceptsarokRedirect,
  isMagazineRecipeDoc,
} from './lib/receptsarok-redirect-match.mjs'
import {
  applyModxLinkedRecipeFreeFlags,
  parseReceptsarokRedirectPath,
} from './lib/receptsarok-modx-free-sync.mjs'
import {
  loadCategoryReviewMap,
  buildReceptsarokRecipeForDoc,
  persistCreatedRecipes,
  appendUncategorizedReview,
} from './lib/receptsarok-modx-create-sync.mjs'
import {
  buildReceptsarokRecipeUpdateForDoc,
  persistUpdatedRecipes,
} from './lib/receptsarok-modx-update-sync.mjs'
import { predictRecipeCategory } from '../src/lib/receptsarokCategoryPredictor.js'
import {
  appendRedirectsManifest,
  registerRedirectEntries,
  loadRedirectsManifest,
} from './lib/receptsarok-redirects-manifest.mjs'
import {
  buildRecipeKeyByModxId,
  syncRecipeRelatedCards,
  relatedWriteIds,
  updateDocRelatedRecipes,
} from './lib/related-recipe-cards.mjs'
import { refreshReceptsarokRedirectsFromManifest } from './lib/refresh-receptsarok-redirects.mjs'
import { dropReceptTagFromSplitArticle, splitDishCountBySourceModxId } from './lib/split-article-recept-tag.mjs'
import { isMagazineCandidate, shouldSyncRow, referenceTargetIds } from './lib/magazine-scope.mjs'
import { parseModxSavePayload, classifyPayload } from './lib/modx-save-payload.mjs'
import { writeNewsletters } from './lib/newsletters.mjs'
import {
  modxNowSeconds,
  loadPublishSchedule,
  loadCmsOverrides,
  buildOverrides,
  applyOverridesToRows,
  scheduleDocFields,
  reconcileCmsOverrides,
  emptyReconcile,
  describeSchedule,
  dueEntries,
  loadDuePublishRows,
  mergeTvRows,
  isFuturePublishRow,
  planScheduleUpdates,
  commitScheduleUpdates,
} from './lib/publish-schedule.mjs'

const isFullSync = process.argv.includes('--full')
const isReferencesOnly = process.argv.includes('--references-only')
const skipRsCollections = process.argv.includes('--skip-rs-collections')
const skipRedirectRefresh = process.argv.includes('--skip-redirect-refresh')
const isFromPayload = process.argv.includes('--from-payload') || !!process.env.MODX_SYNC_PAYLOAD
// Daily scheduled run: no MySQL, no payload — only the due publish/unpublish entries.
const isScheduleOnly = !isFromPayload && process.argv.includes('--schedule-only')
/** Runs that never connect to MySQL (and so never advance meta/sync.lastEdit). */
const isMysqlFree = isFromPayload || isScheduleOnly


const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL || 'https://diabetes.hu/'
const RS_REDIRECTS_PATH = path.join(root, 'src/lib/data/receptsarok-redirects.json')
const RECIPES_JSON_PATH = path.join(root, 'src/lib/data/recipes.json')
const CATEGORY_REVIEW_PATH = path.join(root, 'scripts/data/magazin-recipe-category-review.json')
const AUTHORS_JSON_PATH = path.join(root, 'scripts/data/authors.json')
const AUTHORS_COLLECTION_DOC = 'collections/authors'
const META_SYNC_DOC = 'sync'

/**
 * CMS-set publish/unpublish dates of this run (MODX id → MODX-clock seconds), set
 * once in main(). processRow writes them onto `docs/*` as `cmsOverride`.
 * @type {Map<number, import('./lib/publish-schedule.mjs').ScheduleOverride>}
 */
let rowScheduleOverrides = new Map()

const forceModxDocId = (() => {
  const fromEnv = Number(process.env.MODX_FORCE_DOC_ID)
  return Number.isFinite(fromEnv) && fromEnv > 0 ? fromEnv : 0
})()

const rootReferenceTypeFilter = or(
  eq(modx_site_content.type, 'reference'),
  eq(modx_site_content.type, 'weblink')
)

/** Published root weblink/reference rows with a numeric MODX target id. */
/** @param {typeof modx_site_content.$inferSelect[]} rows */
function syncableReferenceRows(rows) {
  return rows.filter((row) => shouldSyncRow(row))
}

/** @param {import('drizzle-orm/mysql2').MySql2Database} modxdb */
async function queryChangedReferenceRows(modxdb, lastEdit) {
  const rows = await modxdb
    .select()
    .from(modx_site_content)
    .where(
      and(
        gt(modx_site_content.editedon, lastEdit),
        eq(modx_site_content.deleted, 0),
        eq(modx_site_content.published, 1),
        eq(modx_site_content.parent, 0),
        rootReferenceTypeFilter
      )
    )
  return syncableReferenceRows(rows)
}

/** @param {import('drizzle-orm/mysql2').MySql2Database} modxdb */
async function queryAllReferenceRows(modxdb) {
  const rows = await modxdb
    .select()
    .from(modx_site_content)
    .where(
      and(
        eq(modx_site_content.deleted, 0),
        eq(modx_site_content.published, 1),
        eq(modx_site_content.parent, 0),
        rootReferenceTypeFilter
      )
    )
  return syncableReferenceRows(rows)
}

/** @param {import('drizzle-orm/mysql2').MySql2Database} modxdb */
async function queryChangedRows(modxdb, lastEdit) {
  const newDocs = await modxdb
    .select()
    .from(modx_site_content)
    .orderBy(desc(modx_site_content.publishedon))
    .where(
      and(
        gt(modx_site_content.editedon, lastEdit),
        eq(modx_site_content.deleted, 0),
        eq(modx_site_content.published, 1),
        eq(modx_site_content.type, 'document'),
        ne(modx_site_content.parent, 1),
        or(eq(modx_site_content.template, 9), eq(modx_site_content.template, 13))
      )
    )

  const modxSiteHirek = await modxdb
    .select()
    .from(modx_site_content)
    .orderBy(desc(modx_site_content.publishedon))
    .where(
      or(
        and(eq(modx_site_content.id, 2797), gt(modx_site_content.editedon, lastEdit)),
        and(
          gt(modx_site_content.editedon, lastEdit),
          eq(modx_site_content.parent, 1),
          eq(modx_site_content.deleted, 0),
          eq(modx_site_content.published, 1),
          eq(modx_site_content.type, 'document')
        )
      )
    )

  const changedReferences = await queryChangedReferenceRows(modxdb, lastEdit)

  const byId = new Map()
  for (const row of [...newDocs, ...modxSiteHirek, ...changedReferences]) {
    byId.set(row.id, row)
  }
  return [...byId.values()]
}

/** Magazine rows edited since lastEdit that should no longer appear in Firestore. */
/** @param {import('drizzle-orm/mysql2').MySql2Database} modxdb */
async function queryRemovedRows(modxdb, lastEdit) {
  const rows = await modxdb
    .select()
    .from(modx_site_content)
    .where(
      and(
        // gte: catch unpublish saves that reuse the same editedon as a prior publish sync.
        // deletedon: trashing a doc in the manager sets deleted/deletedon but leaves
        // editedon untouched, so an editedon-only window would never see it again.
        or(
          gte(modx_site_content.editedon, lastEdit),
          gte(modx_site_content.deletedon, lastEdit)
        ),
        or(
          and(
            eq(modx_site_content.type, 'document'),
            or(
              eq(modx_site_content.id, 2797),
              eq(modx_site_content.parent, 1),
              and(
                ne(modx_site_content.parent, 1),
                or(eq(modx_site_content.template, 9), eq(modx_site_content.template, 13))
              )
            )
          ),
          and(eq(modx_site_content.parent, 0), rootReferenceTypeFilter)
        )
      )
    )

  return rows.filter((row) => isMagazineCandidate(row) && !shouldSyncRow(row))
}

/**
 * MODX save trigger passes a doc id. Re-evaluate that exact doc on every save so a
 * single save always reprocesses it (re-running the full transform, incl. the
 * path-based junior tagging) regardless of whether `editedon` advanced past
 * `lastEdit` — or classifies it for removal when it is no longer syncable.
 *
 * @param {import('drizzle-orm/mysql2').MySql2Database} modxdb
 * @param {number} modxDocId
 * @returns {Promise<{ reprocess: typeof modx_site_content.$inferSelect[], remove: typeof modx_site_content.$inferSelect[] }>}
 */
async function queryForcedRow(modxdb, modxDocId) {
  const empty = { reprocess: [], remove: [] }
  if (!Number.isFinite(modxDocId) || modxDocId <= 0) return empty

  const rows = await modxdb
    .select()
    .from(modx_site_content)
    .where(eq(modx_site_content.id, modxDocId))
    .limit(1)

  if (!rows.length) {
    console.warn(`forced sync: MODX id=${modxDocId} not found`)
    return empty
  }

  const row = rows[0]
  if (!isMagazineCandidate(row)) {
    console.log(`forced sync: id=${modxDocId} outside magazine scope — skip`)
    return empty
  }

  if (shouldSyncRow(row)) {
    console.log(
      `forced reprocess: id=${modxDocId} published=${row.published} editedon=${row.editedon}`
    )
    return { reprocess: [row], remove: [] }
  }

  console.log(
    `forced removal: id=${modxDocId} published=${row.published} deleted=${row.deleted} editedon=${row.editedon}`
  )
  return { reprocess: [], remove: [row] }
}

/** @param {typeof modx_site_content.$inferSelect[]} rows */
function mergeRowsById(...rowSets) {
  const byId = new Map()
  for (const rows of rowSets) {
    for (const row of rows) {
      byId.set(row.id, row)
    }
  }
  return [...byId.values()]
}

/**
 * Author records for the transform's byline resolution.
 *
 * `collections/authors` is the aggregate the site reads, rebuilt from the
 * CMS-owned `authors/{slug}` docs — one read here covers the whole sync. The
 * extracted JSON is only a bootstrap fallback for a project where the aggregate
 * has not been written yet.
 *
 * @param {import('firebase-admin/firestore').Firestore} firestore
 */
async function loadAuthors(firestore) {
  const [collectionId, docId] = AUTHORS_COLLECTION_DOC.split('/')
  const snap = await firestore.collection(collectionId).doc(docId).get()
  const authors = snap.exists ? snap.get('authors') : null
  if (Array.isArray(authors) && authors.length) return authors

  console.warn(`⚠ ${AUTHORS_COLLECTION_DOC} hiányzik — visszaesés ${AUTHORS_JSON_PATH}-ra`)
  try {
    const parsed = JSON.parse(fs.readFileSync(AUTHORS_JSON_PATH, 'utf8'))
    return Array.isArray(parsed) ? parsed : []
  } catch {
    console.warn('⚠ nincs szerzőadat — a bylineok csak a TV-tokenből épülnek')
    return []
  }
}

/** All published magazine rows (for --full backfill). */
/** @param {import('drizzle-orm/mysql2').MySql2Database} modxdb */
async function queryAllRows(modxdb) {
  const newDocs = await modxdb
    .select()
    .from(modx_site_content)
    .orderBy(desc(modx_site_content.publishedon))
    .where(
      and(
        eq(modx_site_content.deleted, 0),
        eq(modx_site_content.published, 1),
        eq(modx_site_content.type, 'document'),
        ne(modx_site_content.parent, 1),
        or(eq(modx_site_content.template, 9), eq(modx_site_content.template, 13))
      )
    )

  const modxSiteHirek = await modxdb
    .select()
    .from(modx_site_content)
    .orderBy(desc(modx_site_content.publishedon))
    .where(
      or(
        eq(modx_site_content.id, 2797),
        and(
          eq(modx_site_content.parent, 1),
          eq(modx_site_content.deleted, 0),
          eq(modx_site_content.published, 1),
          eq(modx_site_content.type, 'document')
        )
      )
    )

  const allReferences = await queryAllReferenceRows(modxdb)

  const byId = new Map()
  for (const row of [...newDocs, ...modxSiteHirek, ...allReferences]) {
    byId.set(row.id, row)
  }
  return [...byId.values()]
}

/**
 * Unpublished magazine rows waiting for a future `pub_date` (for --full, which
 * rebuilds the publish schedule from MODX).
 *
 * @param {import('drizzle-orm/mysql2').MySql2Database} modxdb
 * @param {number} now MODX clock (modxNowSeconds)
 */
async function queryFuturePublishRows(modxdb, now) {
  const rows = await modxdb
    .select()
    .from(modx_site_content)
    .where(
      and(
        eq(modx_site_content.deleted, 0),
        eq(modx_site_content.published, 0),
        gt(modx_site_content.pub_date, now)
      )
    )
  return rows.filter((row) => isFuturePublishRow(row, now))
}

/**
 * @param {import('drizzle-orm/mysql2').MySql2Database} modxdb
 * @param {typeof modx_site_content.$inferSelect[]} initialRows
 */
async function expandRowsWithAncestors(modxdb, initialRows) {
  const byId = new Map(initialRows.map((row) => [row.id, row]))
  let queue = [
    ...initialRows.map((row) => row.parent).filter((parentId) => parentId > 0 && !byId.has(parentId)),
    ...referenceTargetIds(initialRows).filter((targetId) => !byId.has(targetId)),
  ]

  while (queue.length) {
    const batch = [...new Set(queue)]
    queue = []
    const fetched = await modxdb
      .select()
      .from(modx_site_content)
      .where(inArray(modx_site_content.id, batch))
    for (const row of fetched) {
      byId.set(row.id, row)
      if (row.parent > 0 && !byId.has(row.parent)) {
        queue.push(row.parent)
      }
    }
  }

  return [...byId.values()]
}

/** @param {typeof modx_site_content.$inferSelect[]} rows */
function sortRowsByDepth(rows) {
  const byId = new Map(rows.map((row) => [row.id, row]))

  /** @param {number} id @param {Set<number>} seen */
  function depth(id, seen = new Set()) {
    if (seen.has(id)) return 0
    seen.add(id)
    const row = byId.get(id)
    if (!row || row.parent === 0) return 0
    return 1 + depth(row.parent, seen)
  }

  return [...rows].sort((a, b) => depth(a.id) - depth(b.id))
}

/**
 * Batch-load existing redirects for changed rows (one read per doc).
 *
 * @param {import('firebase-admin/firestore').Firestore} firestore
 * @param {Map<number, Record<string, unknown>>} workingById
 * @param {Set<number>} changedIds
 * @returns {Promise<{ map: Map<number, string>, reads: number }>}
 */
async function loadExistingRedirectsForChanged(firestore, workingById, changedIds) {
  /** @type {Map<number, string>} */
  const byModxId = new Map()
  /** @type {import('firebase-admin/firestore').DocumentReference[]} */
  const refs = []
  /** @type {number[]} */
  const ids = []

  for (const id of changedIds) {
    const cached = workingById.get(id)
    if (typeof cached?.redirect === 'string' && cached.redirect.trim()) {
      byModxId.set(id, cached.redirect.trim())
      continue
    }
    const pathValue = typeof cached?.path === 'string' ? cached.path.trim() : ''
    if (!pathValue) continue
    refs.push(firestore.collection('docs').doc(encodeDocPathId(pathValue)))
    ids.push(id)
  }

  if (refs.length === 0) return { map: byModxId, reads: 0 }

  const snaps = await firestore.getAll(...refs)
  for (let i = 0; i < snaps.length; i++) {
    const redirect = snaps[i].data()?.redirect
    if (typeof redirect === 'string' && redirect.trim()) {
      byModxId.set(ids[i], redirect.trim())
    }
  }
  return { map: byModxId, reads: snaps.length }
}

/**
 * @param {ReturnType<import('../src/lib/modx/transform.ts').createModxTransform>} modxTransform
 * @param {Record<string, unknown>} rawRow
 * @param {Set<number>} changedIds
 * @param {Map<number, Record<string, unknown>>} workingById
 * @param {ReturnType<import('../src/lib/modx/transform.ts').loadReceptsarokRedirectMaps>} redirectMaps
 * @param {import('firebase-admin/firestore').Firestore} firestore
 * @param {Record<string, unknown>[]} recipes
 * @param {Map<number, string>} existingRedirectsByModxId
 * @param {{ categoryByKey: Map<string,string>, predictCategory: Function, createdKeys: Set<string> } | null} [createState]
 */
async function processRow(
  modxTransform,
  rawRow,
  changedIds,
  workingById,
  redirectMaps,
  firestore,
  recipes,
  existingRedirectsByModxId,
  createState = null
) {
  const doc = structuredClone(rawRow)

  if (modxTransform.isReferenceDoc(doc)) {
    modxTransform.findPath(doc)
    modxTransform.setReferenceRedirect(doc)
    const processed = {
      ...modxTransform.referenceDocFields(doc),
      ...scheduleDocFields(doc, rowScheduleOverrides.get(doc.id)),
    }
    workingById.set(doc.id, processed)

    if (!changedIds.has(doc.id)) {
      return { written: false, processed }
    }

    if (!processed.path) {
      console.warn(`skip write: reference id=${processed.id} has no path after transform`)
      return { written: false, processed }
    }
    if (!processed.redirect) {
      console.warn(
        `skip write: reference id=${processed.id} alias=${processed.alias} has no resolvable redirect`
      )
      return { written: false, processed }
    }

    const docId = encodeDocPathId(processed.path)
    await firestore.collection('docs').doc(docId).set(processed)
    console.log(`  reference id=${processed.id} → ${processed.redirect}`)

    let stalePaths = []
    let staleReads = 0
    if (!isFullSync) {
      const stale = await deleteStaleDocsForId(firestore, doc.id, docId)
      stalePaths = stale.paths
      staleReads = stale.reads
    }

    return {
      written: true,
      processed,
      docId,
      stalePaths,
      staleReads,
    }
  }

  const cached = workingById.get(doc.id)

  modxTransform.addTVs(doc)
  modxTransform.findPath(doc)
  if (doc.tv?.tags?.length > 0) modxTransform.extraTags(doc)
  modxTransform.nagyito(doc)
  modxTransform.alapjav(doc)
  modxTransform.ellipsis(doc)
  // Before the redirect match / sync-create below: a split article is not one recipe.
  dropReceptTagFromSplitArticle(doc, splitDishCountBySourceModxId(recipes))

  const fallbackRedirect =
    typeof cached?.redirect === 'string'
      ? cached.redirect
      : existingRedirectsByModxId.get(doc.id)

  const resolved = resolveReceptsarokRedirect(doc, redirectMaps, recipes, fallbackRedirect)

  // No existing Receptsarok match for a single-tag `recept` article → create a new
  // recipe from this doc (when its category resolves) and redirect to it. The recipe
  // is built here (pure — no writes) so the doc is written with its redirect in one
  // pass; the Firestore + recipes.json side-effects are batched after the row loop.
  let redirect = resolved.redirect
  let dynamicEntry = resolved.dynamicEntry
  let createdRecipe
  let uncategorizedEntry
  // Self-heal: a redirect can point at THIS doc's own recipe while that recipe is
  // missing from recipes.json — it reached Firestore but its recipes.json commit was
  // lost to a concurrent-sync push race, so re-saving otherwise short-circuits on the
  // stale redirect and never re-creates. Re-run create when the redirect targets the
  // doc's own slug and that recipe is absent, so recipes.json converges. (The
  // concurrency-safe push prevents new losses; this recovers already-orphaned ones.)
  let redirectToMissingOwnRecipe = false
  if (redirect) {
    const target = parseReceptsarokRedirectPath(redirect)
    if (
      target &&
      String(target.id) === String(doc.alias ?? '').trim() &&
      !recipes.some((r) => `${r.year}-${r.id}` === `${target.year}-${target.id}`)
    ) {
      redirectToMissingOwnRecipe = true
    }
  }
  if ((!redirect || redirectToMissingOwnRecipe) && changedIds.has(doc.id) && createState && isMagazineRecipeDoc(doc)) {
    const built = buildReceptsarokRecipeForDoc(doc, {
      recipes,
      categoryByKey: createState.categoryByKey,
      predictCategory: createState.predictCategory,
      createdKeys: createState.createdKeys,
    })
    if (built?.resolved) {
      redirect = built.redirect
      dynamicEntry = built.dynamicEntry
      createdRecipe = built.recipe
      createState.createdKeys.add(built.key)
      console.log(
        `  receptsarok create: id=${doc.id} → ${built.redirect} (category=${built.recipe.category})`
      )
    } else if (built?.uncategorized) {
      uncategorizedEntry = built.uncategorized
      console.log(
        `  receptsarok create deferred (no category): ${built.uncategorized.year}-${built.uncategorized.id} → magazin-recipe-category-review.json`
      )
    }
  }

  // Junior (template 9) header fields from the body — after the recipe create/update
  // above, which parses the untouched body. Standalone recipe articles (exactly one
  // recipe sourced from this doc) are skipped: they redirect to that recipe.
  if (splitDishCountBySourceModxId(recipes).get(Number(doc.id)) !== 1) {
    modxTransform.juniorFields(doc)
  }

  modxTransform.setReceptsarokRedirect(doc, redirect)
  const processed = {
    ...modxTransform.docFields(doc),
    ...scheduleDocFields(doc, rowScheduleOverrides.get(doc.id)),
  }
  workingById.set(doc.id, processed)

  const redirectParsed = parseReceptsarokRedirectPath(redirect)
  const freeTarget = dynamicEntry
    ? {
        year: dynamicEntry.year,
        id: dynamicEntry.id,
        modxContentId: Number(doc.id),
      }
    : redirectParsed
      ? { ...redirectParsed, modxContentId: Number(doc.id) }
      : undefined

  // Update path: a re-saved recipe article that maps to an EXISTING Receptsarok recipe
  // this doc authored → re-derive the parser-owned content fields (pageimage, nutrition,
  // ingredients, instructions, …) and push only the changed ones to Firestore + recipes.json.
  // Curated fields (category, free, published, id/year, createdAt) are preserved. Skipped for
  // freshly-created recipes (handled above), collection-split source docs (>1 recipe from one
  // doc — left to the manual recipes:backfill-content flow), and recipes another MODX doc
  // authored (fuzzy title-match redirects must not clobber someone else's recipe).
  let updatedRecipe
  if (!createdRecipe && redirect && changedIds.has(doc.id) && createState && isMagazineRecipeDoc(doc)) {
    const target = redirectParsed
      ? recipes.find(
          (r) => Number(r.year) === redirectParsed.year && String(r.id) === String(redirectParsed.id)
        )
      : undefined
    if (target) {
      const sourceModxId = Number(target.sourceModxId)
      const ownsRecipe = !Number.isFinite(sourceModxId) || sourceModxId === Number(doc.id)
      const isCollectionSource =
        recipes.filter((r) => Number(r.sourceModxId) === Number(doc.id)).length > 1
      if (ownsRecipe && !isCollectionSource) {
        const built = buildReceptsarokRecipeUpdateForDoc(doc, {
          target,
          categoryByKey: createState.categoryByKey,
          predictCategory: createState.predictCategory,
        })
        if (built) {
          updatedRecipe = built
          console.log(
            `  receptsarok update: id=${doc.id} → ${redirect} (${built.changedFields.join(', ')})`
          )
        }
      }
    }
  }

  if (!changedIds.has(doc.id)) {
    return { written: false, processed, dynamicEntry, freeTarget }
  }

  if (!processed.path) {
    console.warn(`skip write: id=${processed.id} has no path after transform`)
    return { written: false, processed, freeTarget, updatedRecipe }
  }

  const docId = encodeDocPathId(processed.path)
  await firestore.collection('docs').doc(docId).set(processed)

  // The doc-id is derived from the article path, so changing the alias writes a
  // new doc and orphans the old one — leaving two articles in the listings.
  // Drop any prior doc for this MODX id that now lives at a different path.
  // (Full sync handles the same case in deleteOrphanFirestoreDocs.)
  /** @type {string[]} */
  let stalePaths = []
  let staleReads = 0
  if (!isFullSync) {
    const stale = await deleteStaleDocsForId(firestore, doc.id, docId)
    stalePaths = stale.paths
    staleReads = stale.reads
  }

  if (resolved.dynamicEntry) {
    console.log(
      `  redirect id=${processed.id} → /receptsarok/${resolved.dynamicEntry.year}/${resolved.dynamicEntry.id} (dynamic match)`
    )
  }
  return {
    written: true,
    processed,
    docId,
    stalePaths,
    staleReads,
    dynamicEntry,
    freeTarget,
    createdRecipe,
    uncategorizedEntry,
    updatedRecipe,
  }
}

/**
 * @param {ReturnType<import('../src/lib/modx/transform.ts').createModxTransform>} modxTransform
 * @param {Record<string, unknown>} rawRow
 * @param {Map<number, Record<string, unknown>>} workingById
 */
function ensureRowInWorkingById(modxTransform, rawRow, workingById) {
  if (workingById.has(rawRow.id)) return
  const doc = structuredClone(rawRow)
  if (modxTransform.isReferenceDoc(doc)) {
    modxTransform.findPath(doc)
    modxTransform.setReferenceRedirect(doc)
    workingById.set(rawRow.id, modxTransform.referenceDocFields(doc))
    return
  }
  modxTransform.addTVs(doc)
  modxTransform.findPath(doc)
  if (doc.tv?.tags?.length > 0) modxTransform.extraTags(doc)
  workingById.set(rawRow.id, modxTransform.docFields(doc))
}

/**
 * @param {import('firebase-admin/firestore').Firestore} firestore
 * @param {ReturnType<import('../src/lib/modx/transform.ts').createModxTransform>} modxTransform
 * @param {typeof modx_site_content.$inferSelect[]} rowsToProcess
 * @param {Set<number>} removedIds
 * @param {Map<number, Record<string, unknown>>} workingById
 */
async function deleteRemovedDocs(firestore, modxTransform, rowsToProcess, removedIds, workingById) {
  let deleted = 0
  /** @type {string[]} */
  const paths = []

  for (const rawRow of rowsToProcess) {
    if (!removedIds.has(rawRow.id)) continue

    ensureRowInWorkingById(modxTransform, rawRow, workingById)
    const cached = workingById.get(rawRow.id)
    let pathToDelete =
      typeof cached?.path === 'string' && cached.path.trim() ? cached.path.trim() : null
    if (!pathToDelete) {
      pathToDelete = await findFirestorePathByModxId(firestore, rawRow.id)
    }
    if (!pathToDelete) {
      console.warn(`skip delete: id=${rawRow.id} has no resolvable path`)
      continue
    }

    const docId = encodeDocPathId(pathToDelete)
    const ref = firestore.collection('docs').doc(docId)
    const existing = await ref.get()
    if (existing.exists) {
      await ref.delete()
      deleted++
      console.log(`  deleted docs/${docId} (id=${rawRow.id})`)
    } else {
      console.log(`  drop projection/docs path (no Firestore doc): ${pathToDelete} (id=${rawRow.id})`)
    }
    paths.push(pathToDelete)
  }

  return { deleted, paths }
}

/**
 * Delete every `docs/*` that carries one of these MODX ids, without needing the
 * MODX row itself. Used for hard removals the row-based classification can no
 * longer see: an emptied trash (the `site_content` row is gone) and the trashed
 * descendants of a deleted folder.
 *
 * @param {import('firebase-admin/firestore').Firestore} firestore
 * @param {Iterable<number>} modxIds
 * @returns {Promise<{ deleted: number, paths: string[], reads: number }>}
 */
async function deleteDocsByModxIds(firestore, modxIds) {
  let deleted = 0
  let reads = 0
  /** @type {string[]} */
  const paths = []

  for (const modxId of modxIds) {
    const snap = await firestore.collection('docs').where('id', '==', modxId).get()
    reads += snap.size
    if (snap.empty) {
      console.log(`  removal by id: no docs/* for MODX id=${modxId} (already gone)`)
      continue
    }
    for (const docSnap of snap.docs) {
      const pathValue = docSnap.data()?.path
      const removedPath =
        typeof pathValue === 'string' && pathValue.trim()
          ? pathValue.trim()
          : decodeDocPathId(docSnap.id)
      await docSnap.ref.delete()
      deleted++
      if (removedPath) paths.push(removedPath)
      console.log(`  deleted docs/${docSnap.id} (removal by id=${modxId})`)
    }
  }

  return { deleted, paths, reads }
}

/**
 * @param {import('firebase-admin/firestore').Firestore} firestore
 * @param {number} modxId
 */
async function findFirestorePathByModxId(firestore, modxId) {
  const snap = await firestore.collection('docs').where('id', '==', modxId).limit(3).get()
  for (const docSnap of snap.docs) {
    const pathValue = docSnap.data()?.path
    if (typeof pathValue === 'string' && pathValue.trim()) return pathValue.trim()
    return decodeDocPathId(docSnap.id)
  }
  return null
}

/**
 * Delete any Firestore doc that maps to `modxId` but lives at a different
 * doc-id than `keepDocId` — the stale copy left behind when an article's alias
 * (and therefore its path / doc-id) changes. Returns the removed paths so the
 * caller can drop them from the projection, search index, and CDN cache.
 *
 * @param {import('firebase-admin/firestore').Firestore} firestore
 * @param {number} modxId
 * @param {string} keepDocId doc-id of the freshly-written canonical doc
 * @returns {Promise<{ paths: string[], reads: number }>}
 */
async function deleteStaleDocsForId(firestore, modxId, keepDocId) {
  const snap = await firestore.collection('docs').where('id', '==', modxId).get()
  /** @type {string[]} */
  const paths = []
  for (const docSnap of snap.docs) {
    if (docSnap.id === keepDocId) continue
    const pathValue = docSnap.data()?.path
    const stalePath =
      typeof pathValue === 'string' && pathValue.trim()
        ? pathValue.trim()
        : decodeDocPathId(docSnap.id)
    await docSnap.ref.delete()
    if (stalePath) paths.push(stalePath)
    console.log(`  deleted stale docs/${docSnap.id} (id=${modxId}, alias changed → docs/${keepDocId})`)
  }
  return { paths, reads: snap.size }
}

/**
 * On full backfill, drop Firestore docs whose MODX id is no longer in the
 * published set (orphans), plus stale copies left behind when an article's
 * alias changed (id still published, but the doc-id no longer matches the
 * freshly-synced path).
 *
 * @param {import('firebase-admin/firestore').Firestore} firestore
 * @param {Set<number>} syncedModxIds
 * @param {Map<number, Record<string, unknown>>} workingById
 */
async function deleteOrphanFirestoreDocs(firestore, syncedModxIds, workingById) {
  const snap = await firestore.collection('docs').select('id', 'path').get()
  let deleted = 0
  /** @type {string[]} */
  const paths = []

  for (const docSnap of snap.docs) {
    const data = docSnap.data()
    const modxId = Number(data.id)
    if (!Number.isFinite(modxId)) continue

    let reason = ''
    if (!syncedModxIds.has(modxId)) {
      reason = 'orphan'
    } else {
      const canonicalPath = workingById?.get(modxId)?.path
      if (
        typeof canonicalPath === 'string' &&
        canonicalPath.trim() &&
        encodeDocPathId(canonicalPath) !== docSnap.id
      ) {
        reason = 'alias changed'
      }
    }
    if (!reason) continue

    await docSnap.ref.delete()
    deleted++
    if (typeof data.path === 'string' && data.path.trim()) {
      paths.push(data.path.trim())
    }
    console.log(`  deleted ${reason} docs/${docSnap.id} (modx id=${modxId})`)
  }

  return { deleted, paths, reads: snap.size }
}

async function readLastEdit(firestore) {
  const snap = await firestore.collection('meta').doc(META_SYNC_DOC).get()
  if (!snap.exists) return 0
  const value = snap.data()?.lastEdit
  const n = Number(value)
  return Number.isFinite(n) && n >= 0 ? n : 0
}

/** @param {typeof modx_site_content.$inferSelect[]} rows */
function maxEditedon(rows, fallback = 0) {
  return rows.reduce((max, row) => (row.editedon > max ? row.editedon : max), fallback)
}

async function main() {
  if (!isMysqlFree) {
    for (const key of ['MODXDB_HOST', 'MODXDB_PORT', 'MODXDB_USER', 'MODXDB_DATABASE', 'MODXDB_PASSWORD']) {
      if (!process.env[key]) {
        throw new Error(`${key} is required`)
      }
    }
  }

  const { createModxTransform, loadReceptsarokRedirectMaps } = await import(
    pathToFileURL(path.join(root, 'src/lib/modx/transform.ts')).href
  )

  const firestore = getFirestoreDb()
  const readCounts = createReadCounter()

  let changedRows
  let removedRows = []
  /** @type {number[]} MODX ids to delete from Firestore without a row to classify */
  let removedModxIds = []
  let rowsToProcess
  let tmplvarContentvalues
  let lastEdit = 0

  // Date-driven publish/unpublish: one read of the list + one query for the
  // CMS-dated docs per run; snapshots of due publishes are read only when due.
  // What they produce joins this run below (applyScheduleToRun).
  const scheduleNow = modxNowSeconds()
  const publishSchedule = isReferencesOnly ? null : await loadPublishSchedule(firestore)
  const cmsOverrides = publishSchedule
    ? await loadCmsOverrides(firestore)
    : { live: new Map(), reads: 0 }
  if (publishSchedule) {
    readCounts.meta += 1
    readCounts.cmsOverrides = cmsOverrides.reads
    console.log(describeSchedule(publishSchedule))
    if (cmsOverrides.live.size > 0) {
      console.log(`publish schedule: ${cmsOverrides.live.size} doc(s) with CMS-set dates`)
    }
  }
  const scheduleOverrides = buildOverrides(cmsOverrides.live, publishSchedule)
  rowScheduleOverrides = scheduleOverrides
  const due = publishSchedule
    ? dueEntries(publishSchedule, scheduleNow)
    : { publish: [], unpublish: [] }
  const duePublish =
    due.publish.length > 0
      ? await loadDuePublishRows(firestore, due.publish, scheduleNow)
      : { rows: [], extraRows: [], tvs: [], restoredDocs: [], expiredIds: [], missingIds: [], reads: 0 }
  readCounts.meta += duePublish.reads

  /** @type {import('./lib/publish-schedule.mjs').ScheduleEntry[]} due entries carried out this run */
  let executedEntries = []
  let reconcile = emptyReconcile()
  /** @type {{ id: number, data: Record<string, unknown> }[]} CMS-parked articles put back this run */
  let restoredDocs = []
  /** @type {{ id: number, data: Record<string, unknown> }[]} docs written as-is (no MODX row) */
  let docWrites = []

  /**
   * Fold the schedule into this run: due entries, and CMS date edits of live
   * articles. A row this run already carries (a save or MySQL change of the same
   * article) wins: its current state (CMS dates applied) decides, and the planner
   * re-derives its entries from it.
   */
  const applyScheduleToRun = () => {
    const seenIds = new Set(
      [...changedRows, ...removedRows].map((row) => row.id).concat(removedModxIds)
    )
    const publishRows = duePublish.rows.filter((row) => !seenIds.has(row.id))
    restoredDocs = duePublish.restoredDocs.filter((doc) => !seenIds.has(doc.id))
    const unpublishIds = due.unpublish.map((e) => e.id).filter((id) => !seenIds.has(id))
    for (const entry of due.unpublish) {
      if (!seenIds.has(entry.id)) {
        console.log(`  scheduled unpublish due: id=${entry.id} "${entry.title ?? ''}"`)
      }
    }
    reconcile = publishSchedule
      ? reconcileCmsOverrides({
          live: cmsOverrides.live,
          schedule: publishSchedule,
          now: scheduleNow,
          skipIds: new Set([
            ...seenIds,
            ...publishRows.map((row) => row.id),
            ...restoredDocs.map((doc) => doc.id),
            ...unpublishIds,
          ]),
        })
      : emptyReconcile()
    changedRows = mergeRowsById(changedRows, publishRows)
    removedModxIds = [...new Set([...removedModxIds, ...unpublishIds, ...reconcile.removeIds])]
    docWrites = [...restoredDocs, ...reconcile.docWrites]
    const executedPublishIds = new Set([
      ...publishRows.map((row) => row.id),
      ...restoredDocs.map((doc) => doc.id),
    ])
    executedEntries = [
      ...due.publish.filter((e) => executedPublishIds.has(e.id)),
      ...due.unpublish.filter((e) => unpublishIds.includes(e.id)),
    ]
    return publishRows
  }

  /**
   * CMS dates beat MODX's: apply them to this run's MODX rows and re-sort the
   * rows into changed / removed (a future CMS publish time or a passed CMS
   * unpublish time takes a published article off, as a MODX save would).
   *
   * @param {Record<string, unknown>[]} changed
   * @param {Record<string, unknown>[]} removed
   */
  const classifyWithOverrides = (changed, removed) => {
    if (!scheduleOverrides.size) return { changed, removed }
    const adjust = (row) => applyOverridesToRows([row], scheduleOverrides, scheduleNow)[0]
    const out = { changed: [], removed: [] }
    for (const row of [...changed, ...removed]) {
      if (!scheduleOverrides.has(row.id)) {
        ;(changed.includes(row) ? out.changed : out.removed).push(row)
        continue
      }
      const adjusted = adjust(row)
      ;(shouldSyncRow(adjusted) ? out.changed : out.removed).push(adjusted)
    }
    return out
  }

  /**
   * Record new future dates from this run's rows, drop the entries carried out
   * (or no longer valid) and write the list — after the content writes, so a
   * failed run keeps its due entries for the next one.
   */
  const commitSchedule = async () => {
    if (!publishSchedule) return
    const plan = planScheduleUpdates({
      now: scheduleNow,
      changedRows: changedRows ?? [],
      removedRows: removedRows ?? [],
      removedModxIds: removedModxIds ?? [],
      rowsToProcess: rowsToProcess ?? [],
      tvs: tmplvarContentvalues ?? [],
      overrides: scheduleOverrides,
      restoredDocs,
      executed: executedEntries,
      droppedPublishIds: [...duePublish.expiredIds, ...duePublish.missingIds],
      reconcile,
      rebuild: isFullSync,
    })
    const result = await commitScheduleUpdates(firestore, publishSchedule, plan)
    console.log(
      result.written
        ? `publish schedule: saved ${result.entries} entr${result.entries === 1 ? 'y' : 'ies'}` +
            ` (executed ${executedEntries.length}, snapshots +${result.snapshotsWritten}/-${result.snapshotsDeleted})`
        : `publish schedule: unchanged (${result.entries} entr${result.entries === 1 ? 'y' : 'ies'})`
    )
  }

  if (isScheduleOnly) {
    changedRows = []
    removedRows = []
    applyScheduleToRun()
    if (changedRows.length === 0 && removedModxIds.length === 0 && docWrites.length === 0) {
      // Only list changes (expired entries, CMS unpublish times) — no content to rebuild.
      await commitSchedule()
      console.log('schedule-only: nothing due')
      // The nightly run always purges the whole site: save-triggered runs purge only
      // the changed pages + `nav`, so this bounds how long a page can show stale
      // site-wide data (counts, another article's changed title) to one day.
      await purgeNetlifyWholeSite('nightly scheduled sync')
      return
    }
  }

  // Bylines come from `authors/{slug}` (CMS-owned), never from MODX chunks — one
  // read of the aggregate serves every doc in this run, payload path included.
  const authors = await loadAuthors(firestore)
  readCounts.collections = (readCounts.collections ?? 0) + 1
  console.log(`authors: ${authors.length} rekord a collections/authors dokumentumból`)

  if (isMysqlFree) {
    // ── Payload path (no MySQL / cPanel needed) ──────────────────────────────
    // --schedule-only takes the same path with an empty payload: its only rows
    // are the due entries' snapshots (folded in before its early exit above).
    let classified
    /** @type {Record<string, unknown>[]} */
    let duePublishRows
    if (isScheduleOnly) {
      console.log('schedule-only mode: due publish/unpublish entries only (no MySQL)')
      classified = classifyPayload({ rows: [], tvs: [] })
      duePublishRows = changedRows
    } else {
      const rawPayload = process.env.MODX_SYNC_PAYLOAD
      if (!rawPayload) {
        throw new Error('--from-payload requires MODX_SYNC_PAYLOAD env var (gzip+base64 JSON)')
      }
      console.log('payload mode: loading rows from MODX_SYNC_PAYLOAD (no MySQL)')
      const payload = await parseModxSavePayload(rawPayload)
      payload.rows = applyOverridesToRows(payload.rows, scheduleOverrides, scheduleNow)
      classified = classifyPayload(payload)
      changedRows = classified.changedRows
      removedRows = classified.removedRows
      removedModxIds = classified.removedModxIds
      duePublishRows = applyScheduleToRun()
    }
    // Payload path has no MySQL: ancestors + TVs of a due publish come from its snapshot.
    rowsToProcess = sortRowsByDepth(
      mergeRowsById(
        duePublish.extraRows.filter((row) => !classified.rowsToProcess.some((r) => r.id === row.id)),
        classified.rowsToProcess,
        duePublishRows
      )
    )
    tmplvarContentvalues = mergeTvRows(classified.tmplvarContentvalues, duePublish.tvs)
    console.log(
      `payload rows: changed=${changedRows.length}, removed=${removedRows.length},` +
        ` removedIds=${removedModxIds.length}, newsletters=${classified.newsletterRows.length},` +
        ` total=${rowsToProcess.length}`
    )

    // Newsletters (children of MODX id 2) go to `hirlevelek/*` only. The site does
    // not render them, so a newsletter-only save skips the magazine rebuild, the
    // redirect refresh and the CDN purge.
    if (classified.newsletterRows.length > 0 || classified.removedModxIds.length > 0) {
      const result = await writeNewsletters(firestore, {
        rows: classified.newsletterRows,
        removedIds: classified.removedModxIds,
        baseUrl: PUBLIC_BASE_URL,
      })
      console.log(`newsletters: written ${result.written}, deleted ${result.deleted}`)
    }
    if (
      classified.newsletterRows.length > 0 &&
      changedRows.length === 0 &&
      removedRows.length === 0 &&
      removedModxIds.length === 0 &&
      docWrites.length === 0
    ) {
      await commitSchedule()
      console.log('newsletter-only save: magazine sync skipped')
      return
    }
  } else {
    // ── MySQL path (manual workflow_dispatch full / incremental) ─────────────
    lastEdit = isFullSync ? 0 : await readLastEdit(firestore)
    readCounts.meta += 1
    console.log(
      isFullSync
        ? 'full backfill (lastEdit forced to 0)'
        : `meta/${META_SYNC_DOC}.lastEdit = ${lastEdit}`
    )

    const connection = await mysql.createConnection({
      host: process.env.MODXDB_HOST,
      port: Number(process.env.MODXDB_PORT),
      user: process.env.MODXDB_USER,
      database: process.env.MODXDB_DATABASE,
      password: process.env.MODXDB_PASSWORD,
    })
    const modxdb = drizzle(connection)

    try {
      if (isReferencesOnly) {
        changedRows = await queryAllReferenceRows(modxdb)
        removedRows = []
        console.log(`references-only backfill: ${changedRows.length} root weblink/reference row(s)`)
      } else {
        changedRows = isFullSync
          ? await queryAllRows(modxdb)
          : await queryChangedRows(modxdb, lastEdit)
        if (isFullSync) {
          // Not removals (they are not in Firestore): only so the planner records
          // their publish entry while the full sync rebuilds the schedule.
          removedRows = await queryFuturePublishRows(modxdb, scheduleNow)
        } else {
          removedRows = await queryRemovedRows(modxdb, lastEdit)
          if (forceModxDocId > 0) {
            const forced = await queryForcedRow(modxdb, forceModxDocId)
            if (forced.reprocess.length > 0) {
              changedRows = mergeRowsById(changedRows, forced.reprocess)
            }
            if (forced.remove.length > 0) {
              removedRows = mergeRowsById(removedRows, forced.remove)
            }
          }
        }
      }
      if (!isReferencesOnly) {
        ;({ changed: changedRows, removed: removedRows } = classifyWithOverrides(
          changedRows,
          removedRows
        ))
        applyScheduleToRun()
      }
    } catch (error) {
      await connection.end()
      throw error
    }

    console.log(
      `${isFullSync ? 'total' : 'changed'} MODX rows: ${changedRows.length}` +
        (isFullSync
          ? `, future-dated: ${removedRows.length}`
          : `, removed candidates: ${removedRows.length}`) +
        (removedModxIds.length > 0 ? `, removal by id: ${removedModxIds.length}` : '') +
        (forceModxDocId > 0 ? `, forced doc id: ${forceModxDocId}` : '')
    )

    if (
      changedRows.length === 0 &&
      removedRows.length === 0 &&
      removedModxIds.length === 0 &&
      docWrites.length === 0
    ) {
      await connection.end()
      // Expired / snapshot-less due publishes still have to leave the list.
      await commitSchedule()
      console.log('nothing to sync')
      return
    }

    rowsToProcess = sortRowsByDepth(
      await expandRowsWithAncestors(modxdb, [...changedRows, ...removedRows])
    )
    console.log(`rows to process (incl. ancestors): ${rowsToProcess.length}`)

    tmplvarContentvalues = isReferencesOnly
      ? []
      : await modxdb.select().from(modx_site_tmplvar_contentvalues)
    await connection.end()
  }

  if (
    changedRows.length === 0 &&
    removedRows.length === 0 &&
    removedModxIds.length === 0 &&
    docWrites.length === 0
  ) {
    console.log('nothing to sync from MODX')
    await commitSchedule()
    if (!skipRedirectRefresh && !isScheduleOnly) {
      const refresh = await refreshReceptsarokRedirectsFromManifest(firestore, RS_REDIRECTS_PATH, {
        apply: true,
      })
      if (refresh.updated > 0) {
        console.log(`redirect refresh: updated ${refresh.updated} doc(s)`)
        const purgePaths = [
          ...refresh.changedPaths.map((p) => `/${p}`),
          ...refresh.redirectPaths,
        ]
        await purgeNetlifyPaths(purgePaths)
      } else {
        console.log('redirect refresh: all manifest redirects already match Firestore')
      }
    }
    return
  }

  const changedIds = new Set(changedRows.map((row) => row.id))
  const removedIds = new Set([...removedRows.map((row) => row.id), ...removedModxIds])

  const redirectMaps = loadReceptsarokRedirectMaps(RS_REDIRECTS_PATH)
  const recipes = loadRecipesFromJson(RECIPES_JSON_PATH)
  /** @type {Map<number, Record<string, unknown>>} */
  const workingById = new Map()
  /** @type {object[]} */
  const dynamicRedirectEntries = []
  /** @type {{ year: number; id: string; modxContentId?: number }[]} */
  const modxLinkedFreeTargets = []
  /** @type {Record<string, unknown>[]} recipes created this run from `recept` docs with no RS match */
  const createdRecipes = []
  /** @type {{ key: string; patch: Record<string, unknown>; setFields: Record<string, unknown>; deletedFields: string[]; changedFields: string[] }[]} existing recipes re-derived from a re-saved source doc */
  const updatedRecipes = []
  /** @type {{ year: number; id: string; title: string }[]} docs whose category could not be resolved */
  const uncategorizedEntries = []
  // Category resolution for sync-created recipes: manual overrides win over the predictor.
  const createState = {
    categoryByKey: loadCategoryReviewMap(CATEGORY_REVIEW_PATH),
    predictCategory: predictRecipeCategory,
    createdKeys: new Set(),
  }

  /** Paths of `[~id~]` link targets outside the working set (filled below). */
  let linkTargetPaths = new Map()
  const modxTransform = createModxTransform({
    publicBaseUrl: PUBLIC_BASE_URL,
    tmplvarContentvalues,
    authors,
    // An author named in a `szerzo` TV with no record gets a minimal one, so every
    // byline links to a profile and has a card on /szerzok (written below).
    createMissingAuthors: true,
    getEveryDocs: () => [...workingById.values()],
    redirectMaps,
    debugUnresolvedParents: process.env.SYNC_DEBUG_PATHS === '1',
    linkTargetPath: (id) => linkTargetPaths.get(id),
  })

  let written = 0
  let skipped = 0
  let staleDeleted = 0
  /** @type {string[]} stale paths left behind by alias changes (incremental) */
  const renamedPaths = []

  // Ancestors / reference targets: path resolution only; never overlay changed/removed rows.
  for (const rawRow of rowsToProcess) {
    if (changedIds.has(rawRow.id) || removedIds.has(rawRow.id)) continue
    ensureRowInWorkingById(modxTransform, rawRow, workingById)
  }

  for (const rawRow of rowsToProcess) {
    if (changedIds.has(rawRow.id)) {
      ensureRowInWorkingById(modxTransform, rawRow, workingById)
    }
  }

  // Internal links of the rows being written: targets outside this run's working set
  // (always the case in an incremental / payload run) get their path from Firestore,
  // otherwise the link would be stored as href="".
  const missingLinkTargets = modxLinkTargetIds(
    rowsToProcess.filter((row) => changedIds.has(row.id))
  ).filter((id) => !workingById.has(id))
  if (missingLinkTargets.length > 0) {
    const linkTargets = await loadLinkTargetPaths(firestore, missingLinkTargets)
    linkTargetPaths = linkTargets.paths
    readCounts.linkTargets = (readCounts.linkTargets ?? 0) + linkTargets.reads
    const unresolved = missingLinkTargets.filter((id) => !linkTargetPaths.has(id))
    console.log(
      `link targets: ${linkTargetPaths.size}/${missingLinkTargets.length} resolved from Firestore` +
        (unresolved.length ? ` (no published doc: ${unresolved.join(', ')})` : '')
    )
  }

  const { map: existingRedirectsByModxId, reads: redirectReads } =
    await loadExistingRedirectsForChanged(firestore, workingById, changedIds)
  readCounts.redirects += redirectReads

  /** @type {string[]} `authors/{slug}` records created from `szerzo` TV values */
  const createdAuthorSlugs = []

  for (const rawRow of rowsToProcess) {
    if (!changedIds.has(rawRow.id)) continue
    const result = await processRow(
      modxTransform,
      rawRow,
      changedIds,
      workingById,
      redirectMaps,
      firestore,
      recipes,
      existingRedirectsByModxId,
      createState
    )
    if (result.createdRecipe) {
      createdRecipes.push(result.createdRecipe)
    }
    if (result.updatedRecipe) {
      updatedRecipes.push(result.updatedRecipe)
    }
    if (result.uncategorizedEntry) {
      uncategorizedEntries.push(result.uncategorizedEntry)
    }
    if (result.dynamicEntry) {
      dynamicRedirectEntries.push(result.dynamicEntry)
      registerRedirectEntries(redirectMaps, [result.dynamicEntry])
    }
    if (result.freeTarget) {
      modxLinkedFreeTargets.push(result.freeTarget)
    }
    if (result.staleReads) readCounts.staleScan += result.staleReads
    if (result.stalePaths?.length) {
      renamedPaths.push(...result.stalePaths)
      staleDeleted += result.stalePaths.length
    }
    if (result.written) {
      written++
      if (!modxTransform.isReferenceDoc(rawRow)) {
        console.log(`  wrote docs/${result.docId} (id=${result.processed.id})`)
      }
    } else {
      skipped++
    }
    // Right after the doc that links to them, so a failed run never leaves a
    // byline pointing at a missing record for long.
    const newAuthors = modxTransform.takeNewAuthors()
    if (newAuthors.length) {
      const slugs = await createAuthorRecords(firestore, newAuthors)
      createdAuthorSlugs.push(...slugs)
      authors.push(...newAuthors)
      for (const slug of slugs) console.log(`  created authors/${slug} (szerzo TV)`)
    }
  }
  if (createdAuthorSlugs.length) {
    // The site reads only the aggregate; `writeCollections` adds the article counts.
    await rebuildAuthorsAggregate(firestore)
  }

  // Schedule writes without a MODX row: articles the CMS had parked and whose
  // publish time came, and CMS publish-date changes of live articles.
  for (const { id, data } of docWrites) {
    if (typeof data.path !== 'string' || !data.path) {
      console.warn(`skip write: scheduled doc id=${id} has no path`)
      continue
    }
    const docId = encodeDocPathId(data.path)
    await firestore.collection('docs').doc(docId).set(data)
    workingById.set(id, data)
    changedIds.add(id)
    written++
    console.log(`  wrote docs/${docId} (id=${id}, publish schedule)`)
  }

  if (isReferencesOnly) {
    /** @type {string[]} */
    const purgePaths = []
    for (const id of changedIds) {
      const doc = workingById.get(id)
      if (typeof doc?.path === 'string' && doc.path.length > 0) purgePaths.push(`/${doc.path}`)
      if (typeof doc?.redirect === 'string' && doc.redirect.length > 0) purgePaths.push(doc.redirect)
    }
    const purgeResult = await purgeNetlifyPaths(purgePaths)
    console.log(
      `references backfill complete: wrote=${written}, skipped=${skipped}, purge=${purgeResult.skipped ? 'skipped' : purgeResult.ok ? `ok(${purgeResult.status})` : 'failed'}`
    )
    return
  }

  let deleted = staleDeleted
  /** @type {string[]} */
  let deletedPaths = [...renamedPaths]
  if (removedRows.length > 0) {
    const removal = await deleteRemovedDocs(
      firestore,
      modxTransform,
      rowsToProcess,
      removedIds,
      workingById
    )
    deleted += removal.deleted
    deletedPaths = [...deletedPaths, ...removal.paths]
  }

  if (removedModxIds.length > 0) {
    const byId = await deleteDocsByModxIds(firestore, removedModxIds)
    readCounts.removalById = (readCounts.removalById ?? 0) + byId.reads
    deleted += byId.deleted
    deletedPaths = [...deletedPaths, ...byId.paths]
  }

  for (const id of removedIds) {
    workingById.delete(id)
  }

  if (isFullSync && changedRows.length > 0) {
    const syncedModxIds = new Set(changedRows.map((row) => row.id))
    const orphanRemoval = await deleteOrphanFirestoreDocs(firestore, syncedModxIds, workingById)
    readCounts.orphanScan = orphanRemoval.reads ?? 0
    deleted += orphanRemoval.deleted
    deletedPaths = [...deletedPaths, ...orphanRemoval.paths]
  }

  const redirectsAdded = appendRedirectsManifest(RS_REDIRECTS_PATH, dynamicRedirectEntries)
  if (redirectsAdded > 0) {
    console.log(`redirects manifest: added ${redirectsAdded} dynamic entries → ${RS_REDIRECTS_PATH}`)
  }

  const freeSync = await applyModxLinkedRecipeFreeFlags({
    recipes,
    targets: modxLinkedFreeTargets,
    recipesJsonPath: RECIPES_JSON_PATH,
    firestore,
    apply: true,
  })
  if (freeSync.updated > 0) {
    console.log(
      `receptsarok free: updated ${freeSync.updated} recipe(s) from MODX links → ${freeSync.keys.join(', ')}`
    )
  }

  // New Receptsarok recipes built from `recept` docs with no existing match: append
  // to `recipes` + write `recipes/{year}-{id}` + persist recipes.json. Category-
  // unresolved docs are queued in magazin-recipe-category-review.json (committed by
  // the workflow) for a human to categorise; no recipe/redirect until then.
  const createSync = await persistCreatedRecipes({
    createdRecipes,
    recipes,
    recipesJsonPath: RECIPES_JSON_PATH,
    firestore,
    apply: true,
  })
  if (createSync.created > 0) {
    console.log(`receptsarok create: added ${createSync.created} recipe(s) → ${createSync.keys.join(', ')}`)
  }

  // Existing recipes re-derived from a re-saved source doc: merge-write only the changed
  // MODX-authoritative fields (pageimage, nutrition, ingredients, instructions, …) to
  // recipes/{year}-{id} + recipes.json. Runs after create-persist so its recipes.json
  // write captures both the freshly-created and the patched recipes.
  const updateSync = await persistUpdatedRecipes({
    updates: updatedRecipes,
    recipes,
    recipesJsonPath: RECIPES_JSON_PATH,
    firestore,
    apply: true,
  })
  if (updateSync.updated > 0) {
    console.log(
      `receptsarok update: patched ${updateSync.updated} existing recipe(s) → ${updateSync.keys.join(', ')}`
    )
  }

  const reviewSync = appendUncategorizedReview({
    uncategorized: uncategorizedEntries,
    categoryReviewPath: CATEGORY_REVIEW_PATH,
    apply: true,
  })
  if (reviewSync.added > 0) {
    console.log(
      `receptsarok create: queued ${reviewSync.added} doc(s) for category review → ${reviewSync.keys.join(', ')}`
    )
  }

  // rs-home free counts and rs-{category} cards derive from recipes.json — rebuild
  // whenever free flags changed, a new recipe was created, OR an existing recipe's
  // card fields (title/img/nutrition/…) were patched from a re-saved source doc.
  let rsCollectionsRebuilt = false
  if (freeSync.updated > 0 || createSync.created > 0 || updateSync.updated > 0) {
    if (!skipRsCollections) {
      console.log('  → rebuilding collections/rs-* (rs-home totals, freeCounts, category cards)…')
      const { spawnSync } = await import('node:child_process')
      const rsCollections = spawnSync('npm', ['run', 'sync:rs-collections:apply'], {
        cwd: root,
        stdio: 'inherit',
        env: process.env,
      })
      if (rsCollections.status !== 0) {
        throw new Error('sync:rs-collections:apply failed after receptsarok free/create update')
      }
      rsCollectionsRebuilt = true
    } else {
      console.log(
        '  → skipped rs-collections rebuild (--skip-rs-collections); run `npm run sync:rs-collections:apply` manually'
      )
    }
  }

  // Recipe `relatedCards` (curated link groups): recompute from each recipe's
  // own `linkedModxIds` and write changed recipes to recipes.json + Firestore.
  const manifestEntries = loadRedirectsManifest(RS_REDIRECTS_PATH).entries
  const relatedCardsSync = await syncRecipeRelatedCards({
    recipes,
    manifestEntries,
    recipesJsonPath: RECIPES_JSON_PATH,
    firestore,
    apply: true,
  })
  if (relatedCardsSync.updated > 0) {
    console.log(
      `receptsarok relatedCards: updated ${relatedCardsSync.updated} recipe(s) → ${relatedCardsSync.keys.join(', ')}`
    )
  }

  // Recipe `authorSlug` (profile link + signature box on the recipe page, recipe list
  // on the profile): resolved from each recipe's `author` against the same author
  // records the article bylines use, so new recipes / new author records land here.
  const authorSlugSync = await syncRecipeAuthorSlugs({
    recipes,
    authors,
    recipesJsonPath: RECIPES_JSON_PATH,
    firestore,
    apply: true,
  })
  if (authorSlugSync.updated > 0) {
    console.log(
      `receptsarok authorSlug: updated ${authorSlugSync.updated} recipe(s) → ${authorSlugSync.keys.slice(0, 20).join(', ')}${authorSlugSync.updated > 20 ? ' …' : ''}`
    )
  }

  // Any recipe written above → bump meta/recipesUpload.revision, so dev servers and
  // local builds stop reusing their cached recipe list (see lib/recipes-revision.mjs).
  const writtenRecipeKeys = new Set([
    ...freeSync.keys,
    ...createSync.keys,
    ...updateSync.keys,
    ...relatedCardsSync.keys,
    ...authorSlugSync.keys,
  ])
  if (writtenRecipeKeys.size > 0) {
    const revision = await bumpRecipesRevision(firestore, writtenRecipeKeys, 'sync:modx')
    console.log(
      `meta/recipesUpload.revision → ${revision.slice(0, 12)}… (${writtenRecipeKeys.size} recipe(s) written)`
    )
  }

  const projectionResult = await loadProjectionDocsForSync(
    firestore,
    workingById,
    deletedPaths,
    {
      fullRebuild: isFullSync,
      removedModxIds: removedIds,
      overlayIds: changedIds,
    }
  )
  const projectionDocs = projectionResult.docs
  readCounts.projection += projectionResult.reads.projection
  readCounts.meta += projectionResult.reads.meta

  await uploadProjectionSnapshot(firestore, projectionDocs)

  const collectionsMod = await import(
    pathToFileURL(path.join(root, 'src/lib/modx/collections.ts')).href
  )
  const { isListedDoc } = collectionsMod
  const listedDocs = projectionDocs.filter(isListedDoc)

  const collectionsWritten = await writeCollections(firestore, projectionDocs)

  const searchChangedPaths = changedListedPaths(workingById, changedIds, isListedDoc)
  const searchIndex = await buildAndUploadSearchIndex(firestore, projectionDocs, {
    changedPaths: searchChangedPaths,
    removedPaths: deletedPaths,
    fullRebuild: isFullSync || projectionResult.fullRebuild,
    preferRecipesJson: true,
  })
  if (searchIndex.reads) {
    readCounts.searchArticles += searchIndex.reads.searchArticles ?? 0
    readCounts.searchRecipes += searchIndex.reads.searchRecipes ?? 0
    readCounts.searchMeta += searchIndex.reads.searchMeta ?? 0
  }

  const idsForRelated = isFullSync
    ? new Set(listedDocs.map((d) => d.id).filter(Boolean))
    : changedIds
  const relatedUpdated = await updateRelatedCards(
    firestore,
    listedDocs,
    workingById,
    idsForRelated,
    collectionsMod
  )

  // Magazine `doc.related` (recipe link groups): for hubs/articles whose related
  // list is a set of Receptsarok recipes (e.g. cikkek/hypertonia/1601/nyari-gyumolcsok),
  // write the group's recipe keys. Resolved + rendered as recipe cards, and it
  // suppresses the tag-based "Kapcsolódó cikkek" grid on the page.
  const { publishedKeys, bySourceModxId } = buildRecipeKeyByModxId(recipes, manifestEntries)
  /** @type {string[]} siblings' pages whose recipe group was rewritten — purged below */
  const docRelatedPaths = []
  const docRelatedIds = relatedWriteIds({
    changedIds,
    projectionDocs,
    workingById,
    isFullSync,
  })
  const docRelatedUpdated = await updateDocRelatedRecipes({
    firestore,
    projectionDocs,
    workingById,
    idsToWrite: docRelatedIds,
    publishedKeys,
    bySourceModxId,
    writtenPaths: docRelatedPaths,
  })
  if (docRelatedUpdated > 0) {
    console.log(`doc.related (recipe groups): updated ${docRelatedUpdated} doc(s)`)
  }

  const purgePaths = [
    ...[...changedIds]
      .map((id) => workingById.get(id)?.path)
      .filter((p) => typeof p === 'string' && p.length > 0),
    ...deletedPaths,
    ...docRelatedPaths,
  ]
  // Every recipe page this run rewrote (content, relatedCards, author slug, free flag,
  // new recipe): the purge is by page, not whole-site, so each must be listed.
  // Keys are `{year}-{id}` (the id itself contains hyphens); the URL is /receptsarok/{year}/{id}.
  for (const key of writtenRecipeKeys) {
    const m = /^(\d{4})-(.+)$/.exec(String(key))
    if (m) purgePaths.push(`/receptsarok/${m[1]}/${m[2]}`)
  }
  if (freeSync.updated > 0) {
    purgePaths.push('/receptsarok', '/keres')
    for (const key of freeSync.keys) {
      const [year, id] = key.split('/')
      if (year && id) purgePaths.push(`/receptsarok/${year}/${id}`)
    }
  }
  if (createSync.created > 0) {
    purgePaths.push('/receptsarok', '/keres')
    for (const { year, id } of createSync.entries) {
      purgePaths.push(`/receptsarok/${year}/${id}`)
    }
  }
  if (deleted > 0) {
    purgePaths.push('/', ...Object.keys(collectionsMod.collectionQueries))
  }
  // A new author record adds a card to the index and a profile page.
  if (createdAuthorSlugs.length) {
    purgePaths.push('/szerzok', ...createdAuthorSlugs.map((slug) => `/szerzok/${slug}`))
  }

  let redirectRefreshUpdated = 0
  if (!skipRedirectRefresh) {
    const refresh = await refreshReceptsarokRedirectsFromManifest(firestore, RS_REDIRECTS_PATH, {
      apply: true,
    })
    readCounts.redirectRefresh = refresh.reads
    redirectRefreshUpdated = refresh.updated
    if (refresh.updated > 0) {
      console.log(
        `redirect refresh: updated ${refresh.updated} doc(s), missing ${refresh.missing} (manifest entries with no Firestore doc)`
      )
      for (const p of refresh.changedPaths) purgePaths.push(`/${p}`)
      for (const r of refresh.redirectPaths) purgePaths.push(r)
    }
  }

  await commitSchedule()

  // Full backfills and the nightly scheduled run purge the whole site (see the
  // schedule-only branch above); save-triggered runs purge the changed pages + `nav`.
  const purgeResult = await purgeNetlifyPaths(purgePaths, {
    wholeSite: isFullSync || isScheduleOnly,
  })

  let lastEditSummary = `n/a (${isScheduleOnly ? 'schedule-only' : 'payload'} mode)`
  if (!isMysqlFree) {
    const newLastEdit = maxEditedon([...changedRows, ...removedRows], lastEdit)
    await firestore.collection('meta').doc(META_SYNC_DOC).set(
      {
        lastEdit: newLastEdit,
        syncedAt: new Date().toISOString(),
      },
      { merge: true }
    )
    lastEditSummary = `${lastEdit} → ${newLastEdit}`
  }

  console.log(
    `sync complete: wrote=${written}, deleted=${deleted}, skipped=${skipped}, redirectsAdded=${redirectsAdded}, redirectRefresh=${redirectRefreshUpdated}, receptsarokFree=${freeSync.updated}, receptsarokCreated=${createSync.created}, receptsarokUncategorized=${reviewSync.added}, collections=${collectionsWritten}, relatedCards=${relatedUpdated}, search v${searchIndex.version} (${searchIndex.articleCount} articles, ${searchIndex.recipeCount} recipes), purge=${purgeResult.skipped ? 'skipped' : purgeResult.ok ? `ok(${purgeResult.status})` : 'failed'}, lastEdit ${lastEditSummary}, ${formatReadCounts(readCounts)}`
  )

  // This path always rewrites meta/stats (buildAndUploadSearchIndex: the article
  // and recipe counts) and, after recipe changes, collections/rs-home — docs the
  // site caches for 60 s per instance. The purge above made the changed pages
  // visible at once; purge again once those caches have expired, so a page
  // rendered in between with the old data does not stay in the CDN for 24 h.
  await repurgeAfterSiteCaches(
    purgeResult,
    rsCollectionsRebuilt ? 'meta/stats + collections/rs-home' : 'meta/stats'
  )
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
