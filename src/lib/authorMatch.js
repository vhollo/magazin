/**
 * Author-name matching shared by the MODX transform (article bylines), the recipe
 * `authorSlug` pass (`scripts/lib/recipe-author-slugs.mjs`) and anything else that
 * maps a free-text author name onto an `authors/{slug}` record. Plain JS so Node
 * scripts can import it.
 */

/**
 * Normalised name key: `_` → space (MODX TV tokens such as `Dr._Kováts_Boglárka`),
 * NFC, lower case, dots and whitespace runs collapsed to one space.
 * @param {unknown} value
 * @returns {string}
 */
export const authorNameKey = (value) =>
  String(value ?? '')
    .replaceAll('_', ' ')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[.\s]+/g, ' ')
    .trim()

/**
 * Key for a recipe's `author` field: like `authorNameKey`, but a trailing
 * parenthetical note is ignored, e.g. „Kovács Bence (videóval)”.
 * @param {unknown} value
 * @returns {string}
 */
export const recipeAuthorKey = (value) =>
  authorNameKey(String(value ?? '').replace(/\s*\([^)]*\)\s*$/, ''))

/**
 * @typedef {{ slug?: string, displayName?: string, name?: string, legacyTokens?: string[], published?: boolean }} AuthorLike
 */

/**
 * Name key → slug for every PUBLISHED author record (an unpublished record has no
 * profile page, so linking to it would 404). Keys: the slug itself and the
 * normalised `displayName`, `name` and `legacyTokens`.
 * @param {AuthorLike[]} authors
 * @returns {Map<string, string>}
 */
export function buildAuthorSlugIndex(authors) {
  /** @type {Map<string, string>} */
  const index = new Map()
  for (const author of authors ?? []) {
    if (!author?.slug || author.published === false) continue
    index.set(author.slug, author.slug)
    for (const key of [author.displayName, author.name, ...(author.legacyTokens ?? [])]) {
      if (key) index.set(authorNameKey(key), author.slug)
    }
  }
  return index
}

/**
 * The profile slug for a recipe's `author` name, or '' when no published record matches.
 * @param {Map<string, string>} index from `buildAuthorSlugIndex`
 * @param {unknown} author
 * @returns {string}
 */
export function recipeAuthorSlug(index, author) {
  const key = recipeAuthorKey(author)
  return (key && index.get(key)) || ''
}

/**
 * `Prof. dr. Járai Zoltán` → `{ prefix: 'Prof. dr.', name: 'Járai Zoltán' }`. The
 * name without the prefix is what a slug is built from, so earning a title never
 * changes it.
 * @param {unknown} displayName
 * @returns {{ prefix: string, name: string }}
 */
export function splitAuthorPrefix(displayName) {
  const text = String(displayName ?? '').trim()
  const match = text.match(/^((?:prof\.?\s+)?(?:dr\.?)\s+)/i)
  if (!match) return { prefix: '', name: text }
  return { prefix: match[1].trim(), name: text.slice(match[1].length).trim() }
}

/**
 * Slug from a prefix-less name: `Kováts Boglárka` → `kovats-boglarka`. HTML
 * entities must already be decoded.
 * @param {unknown} name
 * @returns {string}
 */
export function authorSlug(name) {
  return String(name ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/**
 * Name key with the `Dr.` / `Prof. dr.` prefix removed, so `Prof. dr. Farsang
 * Csaba` finds the record whose display name is `Dr. Farsang Csaba`.
 * @param {unknown} value
 * @returns {string}
 */
export const authorBareNameKey = (value) =>
  authorNameKey(splitAuthorPrefix(String(value ?? '').replaceAll('_', ' ')).name)

/** Longest run of adjacent `szerzo` tokens tried as one name (see `resolve`). */
const MAX_TOKEN_RUN = 4

/** A minimal author record created from a `szerzo` TV value that matched no record. */
export const AUTO_AUTHOR_SOURCE = 'szerzo-tv'

/**
 * @typedef {{ slug: string, name: string, prefix: string, displayName: string, published: boolean, legacyTokens: string[], source: string }} NewAuthorRecord
 */

/**
 * Resolves the `szerzo` TV (template variable 18) of a MODX doc onto
 * `authors/{slug}` records. The TV is free text an editor types by hand, one
 * token per author separated by spaces, so every spelling has to resolve: the
 * slug, the pre-migration token (`Dr._Kováts_Boglárka`), the typed-in name, and
 * the name with a different prefix (`Prof. dr.` vs `Dr.`). A name typed with a
 * space instead of `_` (`Dr._Simonyi Gábor`) splits into several tokens, so runs
 * of adjacent tokens are tried as one name, longest first.
 *
 * With `createMissing`, a token that resolves to nothing becomes a new minimal
 * record (slug from the prefix-less name, `published: true`), so every author who
 * signs an article gets a profile and a card on `/szerzok`. A one-word token
 * (e.g. a stray first name) never creates a record. The caller must write the
 * records `takeCreated()` returns to `authors/{slug}`.
 *
 * @param {AuthorLike[]} authors
 * @param {{ createMissing?: boolean }} [options]
 */
export function createAuthorResolver(authors, { createMissing = false } = {}) {
  /** @type {Map<string, AuthorLike>} exact keys: slug, display name, name, legacy tokens */
  const byKey = new Map()
  /** @type {Map<string, AuthorLike>} prefix-less name keys; the first record wins */
  const byBareName = new Map()
  /** @type {NewAuthorRecord[]} */
  let created = []

  /** @param {AuthorLike} author */
  const register = (author) => {
    if (!author?.slug) return
    byKey.set(author.slug, author)
    for (const key of [author.displayName, author.name, ...(author.legacyTokens ?? [])]) {
      if (!key) continue
      byKey.set(authorNameKey(key), author)
      const bare = authorBareNameKey(key)
      if (bare && !byBareName.has(bare)) byBareName.set(bare, author)
    }
  }
  for (const author of authors ?? []) register(author)

  /** @param {string} token */
  const lookup = (token) =>
    byKey.get(token) ?? byKey.get(authorNameKey(token)) ?? byBareName.get(authorBareNameKey(token))

  /** @param {string} token */
  const tokenName = (token) => token.replaceAll('_', ' ').normalize('NFC').replace(/\s+/g, ' ').trim()

  /** @param {string} token @returns {AuthorLike | undefined} */
  const create = (token) => {
    const displayName = tokenName(token)
    const { prefix, name } = splitAuthorPrefix(displayName)
    if (name.split(' ').length < 2) return undefined
    const slug = authorSlug(name)
    if (!slug) return undefined
    // Same slug, different accents (`Hegedüs` / `Hegedűs`): the same person.
    const existing = byKey.get(slug)
    if (existing) return existing
    /** @type {NewAuthorRecord} */
    const record = {
      slug,
      name,
      prefix,
      displayName,
      published: true,
      legacyTokens: token.includes('_') ? [token] : [],
      source: AUTO_AUTHOR_SOURCE
    }
    register(record)
    created.push(record)
    return record
  }

  return {
    /**
     * @param {string[]} tokens the TV value split on spaces (or a doc's byline names)
     * @returns {{ slug: string, name: string }[]}
     */
    resolve(tokens) {
      const clean = tokens.filter(Boolean)
      /** @type {{ slug: string, name: string }[]} */
      const out = []
      for (let i = 0; i < clean.length; ) {
        let author
        let span = 1
        for (let n = Math.min(MAX_TOKEN_RUN, clean.length - i); n >= 1; n--) {
          author = lookup(clean.slice(i, i + n).join(' '))
          if (author) {
            span = n
            break
          }
        }
        if (!author && createMissing) author = create(clean[i])
        out.push({ slug: author?.slug ?? '', name: author?.displayName || tokenName(clean[i]) })
        i += span
      }
      return out
    },
    /** Records created since the last call — write them to `authors/{slug}`. */
    takeCreated() {
      const out = created
      created = []
      return out
    }
  }
}
