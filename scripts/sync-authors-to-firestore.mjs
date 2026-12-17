/**
 * Import the extracted author records into Firestore and rebuild the read path.
 *
 *   authors/{slug}        the editable source of truth (FireCMS edits these)
 *   collections/authors   one aggregate doc the site reads (memory-cached, 1 read)
 *
 * The import is **create-only**: once a record exists, the CMS owns it and this
 * script never overwrites it (`--force` is the deliberate escape hatch, e.g. to
 * re-import after fixing the extractor). The aggregate, by contrast, is always
 * rebuilt from `authors/*` — run `--collection-only` after editing in the CMS.
 *
 * Usage:
 *   npm run sync:authors                  # dry run (no writes)
 *   npm run sync:authors:apply            # create missing docs + rebuild aggregate
 *   npm run sync:authors:collection       # rebuild the aggregate only
 *   node scripts/sync-authors-to-firestore.mjs --apply --force   # re-import over the CMS
 *
 * Env: FIREBASE_ADMIN_KEY
 */
import 'dotenv/config'
import fs from 'node:fs'
import path from 'node:path'
import { getFirestoreDb } from './lib/firebase-admin.mjs'
import { AUTHORS_COLLECTION, rebuildAuthorsAggregate } from './lib/authors-firestore.mjs'

const apply = process.argv.includes('--apply')
const force = process.argv.includes('--force')
const collectionOnly = process.argv.includes('--collection-only')

const AUTHORS_PATH = path.resolve(process.cwd(), 'scripts/data/authors.json')
const BATCH_LIMIT = 400

/** @param {import('firebase-admin/firestore').Firestore} firestore */
const rebuildAggregate = (firestore) => rebuildAuthorsAggregate(firestore, { apply })

async function main() {
  const firestore = getFirestoreDb()

  if (collectionOnly) {
    await rebuildAggregate(firestore)
    return
  }

  const authors = JSON.parse(fs.readFileSync(AUTHORS_PATH, 'utf8'))
  if (!Array.isArray(authors)) throw new Error('authors.json must be an array')

  const existing = new Set(
    (await firestore.collection(AUTHORS_COLLECTION).select().get()).docs.map((doc) => doc.id)
  )

  const toWrite = []
  const skipped = []
  for (const author of authors) {
    if (!author?.slug) throw new Error(`author record without slug: ${JSON.stringify(author)}`)
    if (existing.has(author.slug) && !force) {
      skipped.push(author.slug)
      continue
    }
    toWrite.push({
      ...author,
      updatedon: new Date().toISOString(),
      source: author.source ?? 'modx-chunk',
    })
  }

  console.log(
    `authors.json: ${authors.length} rekord · Firestore-ban már: ${existing.size} · ` +
      `${force ? 'felülírandó' : 'létrehozandó'}: ${toWrite.length} · érintetlen (CMS): ${skipped.length}`
  )
  for (const author of toWrite.slice(0, 10)) console.log(`   + ${author.slug}`)
  if (toWrite.length > 10) console.log(`   … +${toWrite.length - 10}`)

  if (!apply) {
    console.log('\nDry run — írás nélkül. `--apply` írja ki.')
    await rebuildAggregate(firestore)
    return
  }

  for (let index = 0; index < toWrite.length; index += BATCH_LIMIT) {
    const batch = firestore.batch()
    for (const author of toWrite.slice(index, index + BATCH_LIMIT)) {
      batch.set(firestore.collection(AUTHORS_COLLECTION).doc(author.slug), author, { merge: force })
    }
    await batch.commit()
  }
  console.log(`írva: ${toWrite.length} db authors/{slug}`)

  await rebuildAggregate(firestore)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
