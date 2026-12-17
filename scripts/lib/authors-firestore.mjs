/**
 * Firestore writes for the `authors` collection, shared by `sync:authors*`,
 * `sync:modx*` and `authors:create-missing`.
 *
 *   authors/{slug}        the editable source of truth (FireCMS edits these)
 *   collections/authors   one aggregate doc the site reads (memory-cached, 1 read)
 */

export const AUTHORS_COLLECTION = 'authors'
export const AUTHORS_AGGREGATE_DOC = 'collections/authors'

const FIRESTORE_SOFT_LIMIT_BYTES = 900 * 1024

/** Fields the aggregate carries — everything the site renders, plus the token map. */
const AGGREGATE_FIELDS = [
  'slug',
  'name',
  'prefix',
  'displayName',
  'title',
  'affiliations',
  'cv',
  'quote',
  'photo',
  'links',
  'email',
  'support',
  'role',
  'published',
  'articleCount',
  'legacyTokens',
]

function pickAggregateFields(author) {
  const out = {}
  for (const field of AGGREGATE_FIELDS) {
    const value = author[field]
    if (value === undefined) continue
    out[field] = value
  }
  return out
}

function approxDocSize(value) {
  return Buffer.byteLength(JSON.stringify(value), 'utf8')
}

/**
 * Rebuild `collections/authors` from every `authors/{slug}` doc.
 * @param {import('firebase-admin/firestore').Firestore} firestore
 * @param {{ apply?: boolean }} [options] without `apply` only the size is reported
 * @returns {Promise<Record<string, unknown>[]>} the aggregate's author list
 */
export async function rebuildAuthorsAggregate(firestore, { apply = true } = {}) {
  const snapshot = await firestore.collection(AUTHORS_COLLECTION).get()
  const authors = snapshot.docs
    .map((doc) => pickAggregateFields(doc.data()))
    .filter((author) => typeof author.slug === 'string' && author.slug)
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'hu'))

  const target = {
    authors,
    count: authors.length,
    generatedAt: new Date().toISOString(),
  }
  const size = approxDocSize(target)
  const flag = size > FIRESTORE_SOFT_LIMIT_BYTES ? ' ⚠ NEAR 1 MiB' : ''
  console.log(`${AUTHORS_AGGREGATE_DOC}: ${authors.length} szerző, ≈ ${size} bájt${flag}`)

  if (!apply) {
    console.log('Dry run — az aggregátum nem íródott ki.')
    return authors
  }
  const [collectionId, docId] = AUTHORS_AGGREGATE_DOC.split('/')
  // merge: `articleCounts` on the same doc is written by the magazine sync
  // (`writeCollections`); a plain set() would wipe it until the next sync.
  await firestore.collection(collectionId).doc(docId).set(target, { merge: true })
  console.log(`írva: ${AUTHORS_AGGREGATE_DOC}`)
  return authors
}

/**
 * Create `authors/{slug}` for records built from `szerzo` TV values
 * (`createAuthorResolver` in `src/lib/authorMatch.js`). Create-only: a doc that
 * already exists belongs to the CMS and is left untouched.
 * @param {import('firebase-admin/firestore').Firestore} firestore
 * @param {{ slug: string }[]} records
 * @returns {Promise<string[]>} slugs actually created
 */
export async function createAuthorRecords(firestore, records) {
  const created = []
  for (const record of records) {
    try {
      await firestore
        .collection(AUTHORS_COLLECTION)
        .doc(record.slug)
        .create({ ...record, updatedon: new Date().toISOString() })
      created.push(record.slug)
    } catch (error) {
      // 6 = ALREADY_EXISTS: the CMS already has this author.
      if (error?.code !== 6) throw error
    }
  }
  return created
}
