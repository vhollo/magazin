/**
 * Backfill for bylines synced before `sync:modx*` started creating author records:
 * every `docs/*` byline (`tv.szerzo[]`) with no slug is resolved again with the
 * sync's own resolver (`createAuthorResolver`, `src/lib/authorMatch.js`). A name
 * that matches an existing record (e.g. `Prof. dr.` vs `Dr.`, or a name split into
 * two tokens) is linked to it; any other name gets a minimal `authors/{slug}`
 * record. The doc's `tv.szerzo` and `authorSlugs` are patched in place, then
 * `collections/authors` is rebuilt.
 *
 * Afterwards run `npm run sync:modx:finish` (projection snapshot + collections +
 * article counts) and purge the CDN (FireCMS "Szerzőlista frissítése" button).
 *
 * Usage:
 *   npm run authors:create-missing              # dry run (no writes)
 *   npm run authors:create-missing -- --apply
 *
 * Env: FIREBASE_ADMIN_KEY
 */
import 'dotenv/config'
import { getFirestoreDb } from './lib/firebase-admin.mjs'
import {
  AUTHORS_AGGREGATE_DOC,
  createAuthorRecords,
  rebuildAuthorsAggregate,
} from './lib/authors-firestore.mjs'
import { createAuthorResolver } from '../src/lib/authorMatch.js'

const apply = process.argv.includes('--apply')
const BATCH_LIMIT = 400

async function main() {
  const firestore = getFirestoreDb()
  const [collectionId, docId] = AUTHORS_AGGREGATE_DOC.split('/')
  const aggregate = await firestore.collection(collectionId).doc(docId).get()
  const authors = aggregate.get('authors') ?? []
  const resolver = createAuthorResolver(authors, { createMissing: true })

  const snapshot = await firestore.collection('docs').select('tv.szerzo', 'authorSlugs').get()
  /** @type {{ ref: FirebaseFirestore.DocumentReference, szerzo: { slug: string, name: string }[], authorSlugs: string[] }[]} */
  const patches = []
  for (const doc of snapshot.docs) {
    const bylines = doc.get('tv.szerzo')
    if (!Array.isArray(bylines) || !bylines.some((entry) => entry && !entry.slug)) continue
    // A linked byline resolves by its slug; an unlinked one by its name.
    const szerzo = resolver.resolve(bylines.map((entry) => entry?.slug || entry?.name || ''))
    if (JSON.stringify(szerzo) === JSON.stringify(bylines)) continue
    const authorSlugs = [...new Set(szerzo.map((entry) => entry.slug).filter(Boolean))]
    patches.push({ ref: doc.ref, szerzo, authorSlugs })
  }
  const created = resolver.takeCreated()

  console.log(`docs: ${snapshot.size} · javítandó byline: ${patches.length} · új szerző: ${created.length}`)
  for (const record of created) console.log(`   + authors/${record.slug}  (${record.displayName})`)
  const stillUnlinked = patches.flatMap((p) => p.szerzo.filter((entry) => !entry.slug))
  if (stillUnlinked.length) {
    console.log(`kapcsolat nélkül marad: ${[...new Set(stillUnlinked.map((e) => e.name))].join(', ')}`)
  }

  if (!apply) {
    console.log('\nDry run — írás nélkül. `--apply` írja ki.')
    return
  }

  const createdSlugs = await createAuthorRecords(firestore, created)
  console.log(`írva: ${createdSlugs.length} db authors/{slug}`)

  for (let index = 0; index < patches.length; index += BATCH_LIMIT) {
    const batch = firestore.batch()
    for (const { ref, szerzo, authorSlugs } of patches.slice(index, index + BATCH_LIMIT)) {
      batch.update(ref, { 'tv.szerzo': szerzo, authorSlugs })
    }
    await batch.commit()
  }
  console.log(`írva: ${patches.length} db docs/* byline`)

  await rebuildAuthorsAggregate(firestore)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
