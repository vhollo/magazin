import { decodeHtmlEntities } from './htmlEntities.js'
import { splitIngredientListByComma, ingredientSearchNames } from './ingredientNameParts.js'
import { extractLinkedModxIds, linkedModxIdsForRecipe, stripLinkedRecipeBlocks } from './modxLinkedRecipes.js'
import { extractAlairasAuthor, extractReceptjeAuthor, extractPhotoCredit } from './modxAuthor.js'

/** @typedef {import('./receptsarok').Recipe} Recipe */
/** @typedef {import('./receptsarok').IngredientItem} IngredientItem */
/** @typedef {import('./receptsarok').IngredientGroup} IngredientGroup */
/** @typedef {import('./receptsarok').NutritionValues} NutritionValues */
/** @typedef {import('./receptsarok').RecipeCardImage} RecipeCardImage */
/** @typedef {import('./receptsarok').RecipeVideo} RecipeVideo */
/** @typedef {Exclude<keyof NutritionValues, 'label'>} NutritionKey */
/**
 * MODX resource as exported to JSON / Firestore (`content`, `path`, `tv`, `img`, …).
 * Loosely typed on purpose: field shapes vary between MODX export generations.
 * @typedef {Record<string, any>} ModxDoc
 */
/**
 * @typedef {(input: {
 *   title?: string
 *   ingredientNames?: string[]
 *   instructions?: string[]
 *   sourcePath?: string
 * }) => {
 *   resolved: boolean
 *   category: string | null
 *   confidence?: number
 *   margin?: number
 *   matchedFeatures?: Array<{ feature: string; score: number }>
 *   reason?: string
 * }} CategoryPredictor
 */
const DEFAULT_NUTRITION_LABEL = '1 adag energia- és tápanyagtartalma:'

/**
 * @param {unknown} value
 * @returns {string}
 */
function normalizeReadableText(value) {
  return decodeHtmlEntities(String(value ?? ''))
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function stripHtml(value) {
  if (!value) return ''
  const withBreaks = String(value)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<\/tr>/gi, '\n')
  return decodeHtmlEntities(withBreaks)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function normalizeText(value) {
  return decodeHtmlEntities(String(value ?? ''))
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/**
 * @param {unknown} descriptionValue
 * @param {unknown} authorValue
 * @returns {boolean}
 */
function isDescriptionAuthorCompatible(descriptionValue, authorValue) {
  const description = normalizeText(descriptionValue ?? '')
  const author = normalizeText(authorValue ?? '')
  if (!description || !author) return true
  return description.includes(author)
}

/**
 * @param {unknown} value
 * @returns {number | null}
 */
function parseNullableNumber(value) {
  const raw = String(value ?? '').trim()
  if (!raw) return null
  const match = raw.replace(/\s+/g, '').match(/-?\d+(?:[.,]\d+)?/)
  if (!match) return null
  const num = Number(match[0].replace(',', '.'))
  return Number.isFinite(num) ? num : null
}

/**
 * Magazine issue code YYMM or asset prefix dtYYMM (e.g. 0903 → 2009, 2506 → 2025).
 * @param {unknown} value
 * @returns {number | null}
 */
function parseIssueCodeYear(value) {
  const raw = String(value ?? '')
  const dtMatch = raw.match(/dt(\d{2})(0[1-9]|1[0-2])/i)
  if (dtMatch?.[1]) {
    const yy = Number(dtMatch[1])
    if (Number.isFinite(yy)) return 2000 + yy
  }
  // MODX paths never contain four-digit calendar years: a segment like /2001/
  // is always issue code YYMM (year 2020, issue 01).
  const segmentMatch = raw.match(/(?:^|\/)(\d{2})(0[1-9]|1[0-2])(?:\/|$)/)
  if (segmentMatch?.[1]) {
    const yy = Number(segmentMatch[1])
    if (!Number.isFinite(yy)) return null
    return 2000 + yy
  }
  return null
}

/**
 * @param {unknown} pathValue
 * @returns {number}
 */
function parseYearFromMagazinPath(pathValue) {
  const path = String(pathValue ?? '')

  const promoYear = path.match(/receptek-(20\d{2})/i)
  if (promoYear?.[1]) {
    const year = Number(promoYear[1])
    if (Number.isFinite(year)) return year
  }

  const fromIssueCode = parseIssueCodeYear(path)
  if (fromIssueCode) return fromIssueCode

  const explicitYear = path.match(/(?:^|[^0-9])(20\d{2})(?:[^0-9]|$)/)
  if (explicitYear?.[1]) {
    const year = Number(explicitYear[1])
    if (Number.isFinite(year)) return year
  }

  return new Date().getUTCFullYear()
}

/**
 * @param {unknown} value
 * @returns {number | null}
 */
function parseValidYear(value) {
  const parsed = Number(value)
  if (!Number.isInteger(parsed)) return null
  return parsed >= 2000 && parsed <= 2099 ? parsed : null
}

/**
 * ISO timestamp from import/Firestore `createdAt` or MODX `publishedon` only (no clock fallback).
 * @param {ModxDoc | null | undefined} doc
 * @returns {string | null}
 */
function deriveDocCreatedAtIso(doc) {
  const raw = doc?.createdAt
  if (raw && typeof raw.toDate === 'function') {
    try {
      const d = raw.toDate()
      if (d instanceof Date && !Number.isNaN(d.getTime())) return d.toISOString()
    } catch {
      /* ignore */
    }
  }
  if (typeof raw === 'string' && raw.trim()) {
    const ms = Date.parse(raw.trim())
    if (!Number.isNaN(ms)) {
      const iso = new Date(ms).toISOString()
      if (!Number.isNaN(Date.parse(iso))) return iso
    }
  }
  const num = Number(doc?.publishedon)
  if (!Number.isFinite(num) || num <= 0) return null
  const ms = num > 9999999999 ? num : num * 1000
  const iso = new Date(ms).toISOString()
  return Number.isNaN(Date.parse(iso)) ? null : iso
}

/**
 * @param {unknown} iso
 * @returns {number | null}
 */
function parseYearFromIso(iso) {
  const ms = Date.parse(String(iso ?? ''))
  if (Number.isNaN(ms)) return null
  return parseValidYear(new Date(ms).getUTCFullYear())
}

/**
 * @param {ModxDoc | null | undefined} doc
 * @param {{ year?: unknown } | null | undefined} options
 * @returns {number}
 */
function deriveYear(doc, options) {
  const fromOption = parseValidYear(options?.year)
  if (fromOption) return fromOption

  const fromContentIssue = parseIssueCodeYear(String(doc?.content ?? ''))
  if (fromContentIssue) return fromContentIssue

  const nowYear = new Date().getUTCFullYear()

  // Seasonal MODX folders named after a future calendar year (e.g. husveti-receptek-2026 → 2025 booklet).
  const promoMatch = String(doc?.path ?? '').match(/receptek-(20\d{2})/i)
  if (promoMatch?.[1]) {
    const promoYear = Number(promoMatch[1])
    if (Number.isInteger(promoYear) && promoYear > nowYear - 1) return promoYear - 1
  }

  // MODX docs under receptsarok/{category}/ mirror the current booklet, not the calendar year.
  if (String(doc?.path ?? '').startsWith('receptsarok/') && !parseIssueCodeYear(doc?.path)) {
    return nowYear - 1
  }

  const fromPathParsed = parseValidYear(parseYearFromMagazinPath(doc?.path))
  if (fromPathParsed && fromPathParsed !== nowYear) return fromPathParsed

  const fromCreatedIso = deriveDocCreatedAtIso(doc)
  const fromCreated = fromCreatedIso ? parseYearFromIso(fromCreatedIso) : null
  if (fromCreated) return fromCreated

  if (fromPathParsed) return fromPathParsed

  const publishedRaw = Number(doc?.publishedon)
  const publishedMs = Number.isFinite(publishedRaw)
    ? publishedRaw > 9999999999
      ? publishedRaw
      : publishedRaw * 1000
    : NaN
  const fromPublished = parseValidYear(new Date(publishedMs).getUTCFullYear())
  if (fromPublished) return fromPublished
  return nowYear
}

/**
 * @param {string} content
 * @param {string} tagName
 * @returns {string[]}
 */
function splitParagraphsFromTag(content, tagName) {
  const regex = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'gi')
  const out = []
  let match
  while ((match = regex.exec(content))) {
    const text = stripHtml(match[1])
    if (text) out.push(text)
  }
  return out
}

/**
 * @param {unknown} text
 * @returns {IngredientItem}
 */
function parseIngredientItem(text) {
  // Booklet/MODX lists end items with "," (and the last with ".") — strip the list
  // punctuation so `text`/`name` are clean for display and `array-contains` search.
  const clean = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\s*[,;]+$/, '')
    .replace(/\s*\.$/, '')
  if (!clean) {
    return { text: '', amount: null, unit: null, name: '' }
  }
  const amountMatch = clean.match(/^(\d+(?:[.,]\d+)?)(?:\s*[-–]\s*\d+(?:[.,]\d+)?)?\s+(.*)$/)
  if (!amountMatch) {
    return { text: clean, amount: null, unit: null, name: clean }
  }
  const amount = Number(amountMatch[1].replace(',', '.'))
  const tail = amountMatch[2].trim()
  const tokens = tail.split(/\s+/)
  const first = tokens[0] ?? ''
  const looksLikeUnit =
    /^(dkg|kg|g|mg|ml|cl|dl|l|db|ek\.?|tk\.?|kk\.?|cs\.?|tasak|szelet|adag|fej|szal|csipet|evokanal|teaskanal|csomag|gerezd|marok|pohar|kanal)$/i.test(
      first
    )
  if (!looksLikeUnit) {
    return { text: clean, amount, unit: null, name: tail }
  }
  const name = tokens.slice(1).join(' ').trim() || tail
  return { text: clean, amount, unit: first, name }
}

/**
 * @param {unknown[]} lines
 * @returns {string[]}
 */
function mergeSplitDecimalIngredientLines(lines) {
  const merged = []
  for (let i = 0; i < lines.length; i += 1) {
    const current = String(lines[i] ?? '').trim()
    const next = String(lines[i + 1] ?? '').trim()
    if (/^\d+,\s*$/.test(current) && /^\d+(?:[.,]\d+)?\s+\S+/.test(next)) {
      merged.push(`${current}${next}`)
      i += 1
      continue
    }
    if (current) merged.push(current)
  }
  return merged
}

/**
 * @param {unknown[]} lines
 * @returns {IngredientItem[]}
 */
function parseIngredientLines(lines) {
  const merged = mergeSplitDecimalIngredientLines(lines)
  const out = []
  for (const line of merged) {
    const chunks = splitIngredientListByComma(line)
    if (chunks.length <= 1) {
      out.push(parseIngredientItem(line))
      continue
    }
    for (const chunk of chunks) {
      out.push(parseIngredientItem(chunk))
    }
  }
  return out.filter((item) => item.name)
}

/**
 * @param {unknown} content
 * @returns {IngredientGroup[]}
 */
function parseParagraphIngredientGroups(content) {
  /** @type {IngredientGroup[]} */
  const out = []
  const sectionMatch = String(content ?? '').match(
    /<h[1-6][^>]*>\s*Hozz[aá]val[oó]k[^<]*<\/h[1-6]>([\s\S]*?)(?:<h[1-6][^>]*>\s*(?:A\s+recept\s+elk[eé]sz[íi]t[eé]se|Elk[eé]sz[íi]t[eé]s)\s*<\/h[1-6]>|$)/i
  )
  if (!sectionMatch?.[1]) return out
  const lines = splitParagraphsFromTag(sectionMatch[1], 'p')
  if (lines.length === 0) return out
  const defaultItems = []
  for (const line of lines) {
    const clean = String(line ?? '').trim()
    if (!clean) continue
    const sectionLine = clean.match(/^(.{2,}?)\s+hoz:\s*(.+)$/i)
    if (sectionLine?.[1] && sectionLine?.[2]) {
      out.push({
        section: sectionLine[1].trim(),
        items: parseIngredientLines([sectionLine[2]]),
      })
      continue
    }
    defaultItems.push(clean)
  }
  const parsedDefaults = parseIngredientLines(defaultItems)
  if (parsedDefaults.length > 0) {
    out.push({ section: null, items: parsedDefaults })
  }
  return out.filter((group) => group.items.length > 0)
}

/**
 * @param {unknown} content
 * @returns {string}
 */
function preInstructionContent(content) {
  const source = String(content ?? '')
  const match = source.match(
    /([\s\S]*?)(?:<h[1-6][^>]*>\s*(?:A\s+recept\s+elk[eé]sz[íi]t[eé]se|Elk[eé]sz[íi]t[eé]s)\s*<\/h[1-6]>|$)/i
  )
  return match?.[1] ?? source
}

/**
 * @param {string} content
 * @returns {import('./receptsarok').IngredientGroup[]}
 */
function parseIngredientGroups(content) {
  const source = String(content ?? '')
  const cleanIngredientSectionLabel = (/** @type {unknown} */ sectionValue) => {
    const raw = String(sectionValue ?? '').replace(/\s+/g, ' ').trim()
    if (!raw) return null
    // FIREBASE.md: `section` is the text AFTER "Hozzávalók" (e.g. "15 szelethez (3 rúdhoz)"),
    // matching parseBookletHtml.mjs; subsection headings ("A rántáshoz:") are kept as-is.
    const afterHozzavalok = raw.match(/Hozz[aá]val[oó]k\s*:?\s*(.*)$/i)
    if (afterHozzavalok) return afterHozzavalok[1].trim() || null
    return raw
  }
  const isLikelyIngredientHeading = (/** @type {unknown} */ section) => {
    const normalized = normalizeReadableText(section)
    if (!normalized) return false
    return /hozzaval/.test(normalized) || /\bhoz:?$/.test(normalized) || /\bhez:?$/.test(normalized)
  }
  const hasMeasuredIngredientItems = (/** @type {IngredientItem[]} */ items) =>
    items.some((item) => item.amount !== null || (typeof item.unit === 'string' && item.unit.trim()))

  /**
   * @param {string} htmlSource
   * @returns {IngredientGroup[]}
   */
  const parseGroupsFromSource = (htmlSource) => {
    /** @type {IngredientGroup[]} */
    const groups = []
    const headingListRegex = /<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>\s*<(ul|ol)[^>]*>([\s\S]*?)<\/\2>/gi
    let match
    while ((match = headingListRegex.exec(htmlSource))) {
      const rawSection = stripHtml(match[1])
      const section = cleanIngredientSectionLabel(rawSection)
      const itemTexts = splitParagraphsFromTag(match[3], 'li')
      if (itemTexts.length === 0) continue
      const items = parseIngredientLines(itemTexts)
      if (items.length === 0) continue
      // Prevent non-ingredient promo/navigation lists from becoming ingredient groups.
      // (Heuristic runs on the raw heading so the stripped "Hozzávalók" prefix still counts.)
      if (!hasMeasuredIngredientItems(items) && !isLikelyIngredientHeading(rawSection)) continue
      groups.push({
        section,
        items,
      })
    }

    if (groups.length === 0) {
      const listRegex = /<(ul|ol)[^>]*>([\s\S]*?)<\/\1>/gi
      while ((match = listRegex.exec(htmlSource))) {
        const itemTexts = splitParagraphsFromTag(match[2], 'li')
        if (itemTexts.length === 0) continue
        const items = parseIngredientLines(itemTexts)
        if (items.length === 0) continue
        if (!hasMeasuredIngredientItems(items)) continue
        groups.push({
          section: null,
          items,
        })
      }
    }
    if (groups.length > 0) return groups
    return parseParagraphIngredientGroups(htmlSource)
  }

  const beforeInstruction = preInstructionContent(source)
  const groupsBeforeInstruction = parseGroupsFromSource(beforeInstruction)
  if (groupsBeforeInstruction.length > 0) return groupsBeforeInstruction

  // Some MODX imports place "Hozzávalók" after "A recept elkészítése";
  // fallback to the full HTML so those lists can still be parsed.
  const groupsFromFullContent = parseGroupsFromSource(source)
  if (groupsFromFullContent.length > 0) return groupsFromFullContent

  const instructionHtml = deriveInstructionsHtml(source)
  if (!instructionHtml) {
    return []
  }
  return parseGroupsFromSource(instructionHtml)
}

/**
 * @param {string} [label]
 * @returns {NutritionValues}
 */
function emptyNutritionTable(label = DEFAULT_NUTRITION_LABEL) {
  return {
    label,
    energy: null,
    protein: null,
    fat: null,
    saturatedFat: null,
    carbs: null,
    fiber: null,
  }
}

/** @returns {Array<{ key: NutritionKey; header: RegExp; value: RegExp }>} */
function nutritionFieldPatterns() {
  return [
    { key: 'energy', header: /ener/, value: /(?:\be(?:\.|nergia)?\b|energia|kcal)/i },
    { key: 'protein', header: /feherje|protein/, value: /(?:feherje|protein)/i },
    { key: 'fat', header: /zsir(?!sav)/, value: /(?:\bzsir\b|zsir\s*tartalom|fat)/i },
    { key: 'saturatedFat', header: /telitett|saturated/, value: /(?:telitett|saturated)/i },
    { key: 'carbs', header: /szenhidrat|carb/, value: /(?:szenhidrat|carb)/i },
    { key: 'fiber', header: /rost|fiber/, value: /(?:\brost\b|fiber)/i },
  ]
}

/**
 * @param {NutritionValues | null | undefined} table
 * @returns {number}
 */
function countNutritionValues(table) {
  /** @type {NutritionKey[]} */
  const fields = ['energy', 'protein', 'fat', 'saturatedFat', 'carbs', 'fiber']
  return fields.filter((field) => {
    const v = table?.[field]
    // `null`/`undefined` means “missing”, not “0”.
    if (v === null || v === undefined) return false
    return Number.isFinite(Number(v))
  }).length
}

/**
 * @param {string[][]} rows table rows → cell texts
 * @returns {NutritionValues | null}
 */
function parseNutritionFromRows(rows) {
  const rowMeta = rows.map((cells) => cells.map((cell) => normalizeReadableText(cell)))
  const fieldDefs = nutritionFieldPatterns()
  const headerRowIndex = rowMeta.findIndex((cells) => {
    const hits = fieldDefs.filter((field) => cells.some((cell) => field.header.test(cell)))
    return hits.length >= 2
  })
  if (headerRowIndex < 0) return null
  const valuesRowIndex = rowMeta.findIndex((cells, idx) => idx > headerRowIndex && cells.length > 0)
  if (valuesRowIndex < 0) return null
  const headers = rowMeta[headerRowIndex]
  const values = rows[valuesRowIndex]
  const labelRow = rows.find((row, idx) => idx < headerRowIndex && row.length === 1)
  const table = emptyNutritionTable(labelRow?.[0] || DEFAULT_NUTRITION_LABEL)
  for (const field of fieldDefs) {
    const index = headers.findIndex((header) => field.header.test(header))
    if (index < 0) continue
    table[field.key] = parseNullableNumber(values[index])
  }
  return countNutritionValues(table) > 0 ? table : null
}

/**
 * @param {unknown} content
 * @returns {NutritionValues[]}
 */
function parseNutritionFromText(content) {
  const textRows = []
  const paragraphRegex = /<(p|div|li)\b[^>]*>([\s\S]*?)<\/\1>/gi
  let paragraphMatch
  while ((paragraphMatch = paragraphRegex.exec(String(content ?? '')))) {
    const line = stripHtml(paragraphMatch[2])
    if (!line) continue
    textRows.push(line)
  }
  if (textRows.length === 0) return []

  const table = emptyNutritionTable()
  for (const row of textRows) {
    const normalized = normalizeReadableText(row)
    if (
      !table.label &&
      /(energia|tapanyag|tapertek|kcal|feherje|zsir|szenhidrat|rost|e\.)/.test(normalized)
    ) {
      table.label = row
    }
    for (const field of nutritionFieldPatterns()) {
      if (!field.value.test(normalized)) continue
      if (table[field.key] !== null) continue
      const valueMatch = normalized.match(
        new RegExp(`${field.value.source}[^0-9-]*(-?\\d+(?:[.,]\\d+)?)`, 'i')
      )
      if (!valueMatch?.[1]) continue
      table[field.key] = parseNullableNumber(valueMatch[1])
    }
  }

  return countNutritionValues(table) >= 2 ? [table] : []
}

/**
 * @param {string} content
 * @returns {NutritionValues[]}
 */
function parseNutritionTables(content) {
  const tables = []
  const tableRegex = /<table\b[\s\S]*?<\/table>/gi
  let tableMatch
  while ((tableMatch = tableRegex.exec(content))) {
    const tableHtml = tableMatch[0]
    const rowRegex = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi
    const rows = []
    let rowMatch
    while ((rowMatch = rowRegex.exec(tableHtml))) {
      const cellRegex = /<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi
      const cells = []
      let cellMatch
      while ((cellMatch = cellRegex.exec(rowMatch[1]))) {
        cells.push(stripHtml(cellMatch[1]))
      }
      if (cells.length > 0) rows.push(cells)
    }
    if (rows.length === 0) continue

    const parsed = parseNutritionFromRows(rows)
    if (parsed) tables.push(parsed)
  }
  if (tables.length > 0) return tables
  return parseNutritionFromText(content)
}

/**
 * @param {ModxDoc | null | undefined} doc
 * @param {{ allowDescription?: boolean }} [options]
 * @returns {string}
 */
function deriveAuthor(doc, { allowDescription = true } = {}) {
  if (Array.isArray(doc?.tv?.szerzo) && doc.tv.szerzo.length > 0) {
    const first = doc.tv.szerzo[0]
    const fromTv = typeof first?.name === 'string' ? first.name.trim() : ''
    if (fromTv) return fromTv
  }
  // A per-recipe "X receptje" heading names the recipe's own author and wins over
  // the article's `alairas` (which may be the journalist who wrote the feature).
  const fromReceptje = extractReceptjeAuthor(doc?.content ?? '')
  if (fromReceptje) return fromReceptje
  // Footer signature byline (collection articles like recept-sarok) — a strong
  // author signal, preferred over the description heuristic which on collections
  // often holds an intro/quote rather than the author.
  const fromAlairas = extractAlairasAuthor(doc?.content ?? '')
  if (fromAlairas) return fromAlairas
  // On collection articles the description is an intro/award, not an author — skip it.
  if (!allowDescription) return ''
  const description = stripHtml(doc?.description ?? '')
  if (!description) return ''
  return description
    .replace(/\breceptje\b\.?/i, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * @param {{
 *   year: number
 *   id: string
 *   sourcePath: string | undefined
 *   categoryByKey: Map<string, string>
 *   title: string
 *   ingredientNames: string[]
 *   instructions: string[]
 *   predictCategory?: CategoryPredictor
 * }} input
 */
function deriveCategoryDecision({
  year,
  id,
  sourcePath,
  categoryByKey,
  title,
  ingredientNames,
  instructions,
  predictCategory,
}) {
  const slashKey = `${year}/${id}`
  const dashKey = `${year}-${id}`
  const manualCategory = categoryByKey.get(slashKey) || categoryByKey.get(dashKey)
  if (manualCategory) {
    return {
      resolved: true,
      category: manualCategory,
      categorySource: 'manual',
      confidence: 1,
      margin: 1,
      matchedFeatures: [],
      reason: 'manual-map',
    }
  }

  if (typeof predictCategory === 'function') {
    const prediction = predictCategory({ title, ingredientNames, sourcePath, instructions })
    if (prediction?.resolved && prediction?.category) {
      return {
        resolved: true,
        category: prediction.category,
        categorySource: 'predicted',
        confidence: Number(prediction.confidence ?? 0),
        margin: Number(prediction.margin ?? 0),
        matchedFeatures: Array.isArray(prediction.matchedFeatures) ? prediction.matchedFeatures : [],
        reason: prediction.reason || 'predicted',
      }
    }

    return {
      resolved: false,
      category: null,
      categorySource: 'unresolved',
      confidence: Number(prediction?.confidence ?? 0),
      margin: Number(prediction?.margin ?? 0),
      matchedFeatures: Array.isArray(prediction?.matchedFeatures) ? prediction.matchedFeatures : [],
      reason: prediction?.reason || 'prediction-unresolved',
    }
  }

  return {
    resolved: false,
    category: null,
    categorySource: 'unresolved',
    confidence: 0,
    margin: 0,
    matchedFeatures: [],
    reason: 'no-manual-category',
  }
}

/**
 * @param {unknown[]} values
 * @returns {string[]}
 */
function uniqueByNormalized(values) {
  /** @type {string[]} */
  const out = []
  const seen = new Set()
  for (const value of values) {
    const clean = String(value ?? '').trim()
    if (!clean) continue
    const key = normalizeText(clean)
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(clean)
  }
  return out
}

// Lines that are never a cooking step — facts/footers/headers some imports leak into
// the instruction flow; dropped from derived `instructions`:
//   • nutrition summary, shorthand "E.: 225 kcal Sz.: … Fehérje: … Zsír: …"        (2008 `enni-jo`)
//     or prose "Energia- és tápanyagtartalom 1 szeletben: energia: 122 kcal (510 kJ), …" (2014 junior)
//   • per-piece disclaimer "A feltüntetett értékek … egy darabra vonatkoznak."
//   • a leaked ingredients header "Hozzávalók 10 …hoz:" — the items live in `ingredientGroups`
//     (`\b` so it matches the header forms but not a step like "Hozzávalókat összekeverjük")
const NUTRITION_SHORTHAND_RE = /^\s*E\.?\s*:?\s*\d+(?:[.,]\d+)?\s*kcal\b/i
const NUTRITION_PROSE_RE = /^\s*energia-?\s*és\s*t[áa]panyagtartal(?:om|ma)\b/i
const VALUE_DISCLAIMER_RE = /^\s*A feltüntetett értékek\b[\s\S]*vonatkoznak\.?\s*$/i
const INGREDIENTS_HEADER_RE = /^\s*Hozzávalók\b/i
/**
 * @param {string} text
 * @returns {boolean}
 */
function isNonStepLine(text) {
  return (
    NUTRITION_SHORTHAND_RE.test(text) ||
    NUTRITION_PROSE_RE.test(text) ||
    VALUE_DISCLAIMER_RE.test(text) ||
    INGREDIENTS_HEADER_RE.test(text)
  )
}

/**
 * @param {unknown} content
 * @returns {string[]}
 */
function deriveInstructions(content) {
  // Drop image markup (e.g. the next dish's lead-in `<figure><figcaption>`), the
  // article's `alairas` signature (author + "Fotó: …" byline, sits at the end of the
  // last dish's block), and trailing "További receptek" linked-recipe blocks so their
  // text never leaks into this recipe's instructions.
  const cleaned = stripLinkedRecipeBlocks(String(content ?? ''))
    .replace(/<p[^>]*class="alairas"[^>]*>[\s\S]*?<\/p>/gi, ' ')
    .replace(/<figure\b[\s\S]*?<\/figure>/gi, ' ')
    // Ingredients belong to `ingredientGroups`, never to the steps. Some MODX imports
    // place the "Hozzávalók" block AFTER "A recept elkészítése" (e.g. 2102/grillreceptek,
    // whose elkészítés heading sits in a video `nicebox` before the ingredients), so
    // `deriveInstructionsHtml` would otherwise flatten the ingredient list into the
    // steps. Drop the "Hozzávalók …" heading + its immediately-following list up front.
    .replace(/<h[1-6][^>]*>\s*Hozzávalók\b[^<]*<\/h[1-6]>\s*(?:<(ul|ol)\b[\s\S]*?<\/\1>)?/gi, ' ')
  const instructionHtml = deriveInstructionsHtml(cleaned)
  if (instructionHtml) {
    // Preserve full imported MODX instruction flow (including heading/list text).
    const lines = htmlToTextLines(instructionHtml).filter(
      (text) => text.length > 1 && !isNonStepLine(text)
    )
    return uniqueByNormalized(lines)
  }
  const source = instructionHtml || cleaned
  const paragraphs = splitParagraphsFromTag(source, 'p')
  const orderedListItems = []
  const orderedListRegex = /<ol\b[^>]*>([\s\S]*?)<\/ol>/gi
  let listMatch
  while ((listMatch = orderedListRegex.exec(source))) {
    orderedListItems.push(...splitParagraphsFromTag(listMatch[1], 'li'))
  }
  const divLines = splitParagraphsFromTag(source, 'div')
  const instructionItems = orderedListItems
  // Avoid flattening full HTML (tables, ingredient lists, side lists) into instructions.
  const steps = [...paragraphs, ...instructionItems, ...divLines].filter(
    (text) => text.length > 6 && !isNonStepLine(text)
  )
  return uniqueByNormalized(steps)
}

/**
 * @param {unknown} content
 * @returns {string[]}
 */
function htmlToTextLines(content) {
  if (!content) return []
  const text = decodeHtmlEntities(
    String(content)
      // Drop the article's `alairas` signature (author + "Fotó: …") — it sits at the
      // end of the last dish's block but is a byline, never a recipe step.
      .replace(/<p[^>]*class="alairas"[^>]*>[\s\S]*?<\/p>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
      .replace(/<[^>]+>/g, '')
  )
  return text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
}

/**
 * @param {unknown} content
 * @returns {string}
 */
function deriveInstructionsHtml(content) {
  const headingRegex =
    /<h[1-6][^>]*>\s*(?:A\s+recept\s+elk[eé]sz[íi]t[eé]se|Elk[eé]sz[íi]t[eé]s)\s*<\/h[1-6]>([\s\S]*)/i
  const match = String(content ?? '').match(headingRegex)
  if (!match?.[1]) return ''
  return match[1].trim()
}

/**
 * @param {unknown} videoHtmlOrUrl
 * @returns {RecipeVideo | undefined}
 */
function parseVideoObject(videoHtmlOrUrl) {
  const raw = String(videoHtmlOrUrl ?? '').trim()
  if (!raw) return undefined
  if (!raw.includes('<')) {
    return { src: raw, poster: null }
  }
  const srcMatch =
    raw.match(/<source\b[^>]*\bsrc=(['"])(.*?)\1/i) ||
    raw.match(/<video\b[^>]*\bsrc=(['"])(.*?)\1/i)
  const posterMatch = raw.match(/<video\b[^>]*\bposter=(['"])(.*?)\1/i)
  const src = String(srcMatch?.[2] ?? '').trim()
  if (!src) return undefined
  const poster = String(posterMatch?.[2] ?? '').trim()
  return { src, poster: poster || null }
}

/**
 * @param {ModxDoc | null | undefined} doc
 * @param {unknown} content
 * @returns {RecipeVideo | undefined}
 */
function deriveVideo(doc, content) {
  if (doc?.video && typeof doc.video === 'object') {
    const src = String(doc.video.src ?? '').trim()
    if (src) {
      const poster = String(doc.video.poster ?? '').trim()
      return { src, poster: poster || null }
    }
  }
  if (typeof doc?.video === 'string' && doc.video.trim()) {
    const parsed = parseVideoObject(doc.video)
    if (parsed) return parsed
  }
  const match = String(content ?? '').match(/<video\b[\s\S]*?<\/video>/i)
  if (!match?.[0]) return undefined
  return parseVideoObject(match[0])
}

/**
 * Canonical `img` shape: card fields (`src`, `pos`, `ext`) + optional `alt`/`caption`.
 * @param {unknown} src
 * @param {{ pos?: unknown; ext?: unknown; alt?: string; caption?: string | null }} [options]
 * @returns {RecipeCardImage | null}
 */
function cardImgFromSrc(src, { pos, ext, alt, caption } = {}) {
  if (!src || typeof src !== 'string') return null
  /** @type {RecipeCardImage} */
  const img = {
    src,
    pos: (typeof pos === 'string' && pos) || '50% 40%',
    ext: (typeof ext === 'string' && ext) || src.split('.').pop()?.split('?')[0] || 'jpg',
  }
  // `alt` falls back to the recipe title at render time — only store a real override.
  if (alt) img.alt = alt
  if (caption) img.caption = caption
  return img
}

/**
 * @param {ModxDoc | null | undefined} doc
 * @returns {RecipeCardImage | null}
 */
function deriveImg(doc) {
  if (doc?.img && typeof doc.img === 'object' && typeof doc.img.src === 'string') {
    return cardImgFromSrc(doc.img.src, {
      pos: doc.img.pos,
      ext: doc.img.ext,
      caption:
        typeof doc.img.caption === 'string' && doc.img.caption.trim()
          ? decodeHtmlEntities(doc.img.caption)
          : undefined,
    })
  }
  return null
}

/**
 * Last `<img>` in an HTML fragment → `{ src, alt }` (or null).
 * Used to attach a recipe's lead-in image, which sits just before its heading
 * (the MODX `[[nagyito]]` snippets are rendered to `<img>` before parsing).
 * @param {string} html
 * @returns {{ src: string, alt: string } | null}
 */
function lastImageInHtml(html) {
  const re = /<img\b[^>]*>/gi
  let m
  let last = null
  while ((m = re.exec(String(html ?? '')))) last = m[0]
  if (!last) return null
  const src = (last.match(/\bsrc\s*=\s*["']([^"']+)["']/i) || [])[1]
  if (!src) return null
  const alt = (last.match(/\balt\s*=\s*["']([^"']*)["']/i) || [])[1] || ''
  return { src, alt: decodeHtmlEntities(alt) }
}

/**
 * @param {{ title: string; ingredientNames: string[]; subRecipeTitles?: string[] }} input
 * @returns {string[]}
 */
function deriveSearchTerms({ title, ingredientNames, subRecipeTitles = [] }) {
  // FIREBASE.md: searchTerms aggregate the main title + all sub-recipe titles
  // (+ ingredient names) so one array-contains query finds the parent recipe.
  const words = [
    ...normalizeText(title).split(/\s+/),
    ...subRecipeTitles.flatMap((subTitle) => normalizeText(subTitle).split(/\s+/)),
    ...ingredientNames.flatMap((name) => normalizeText(name).split(/\s+/)),
  ].filter((token) => token.length >= 3)
  return uniqueByNormalized(words)
}

/**
 * @param {unknown} unitValue
 * @returns {string}
 */
function normalizeServingUnit(unitValue) {
  const key = normalizeReadableText(unitValue).replace(/\./g, '')
  const unitMap = new Map([
    ['adag', 'adag'],
    ['db', 'db'],
    ['darab', 'db'],
    ['szelet', 'szelet'],
    ['fo', 'fő'],
    ['pohar', 'pohár'],
    ['tepsi', 'tepsi'],
    ['tortaforma', 'tortaforma'],
    ['rud', 'rúd'],
  ])
  return unitMap.get(key) || key || 'adag'
}

/**
 * "3 rúdhoz" → "3 rúd"; anything else (e.g. "18×27 cm-es tepsi") is kept as written.
 * @param {unknown} value
 * @returns {string | null}
 */
function cleanServingParenthetical(value) {
  const raw = String(value ?? '').replace(/\s+/g, ' ').trim()
  if (!raw) return null
  const m = raw.match(/^(\d+(?:[.,]\d+)?)\s+(\S+)$/)
  if (m) {
    const bare = m[2].replace(/(?:hoz|hez|h[öo]z|nak|nek|ra|re)$/i, '')
    if (/^(adag|db|darab|szelet|f[őo]|poh[aá]r|tepsi|tortaforma|r[úu]d)$/i.test(bare)) {
      return `${m[1]} ${bare}`
    }
  }
  return raw
}

/**
 * @param {unknown} value
 * @returns {{ amount: number; unit: string } | null}
 */
function parseServingsFromText(value) {
  const text = normalizeReadableText(value)
  if (!text) return null
  const match = text.match(
    /(\d+(?:[.,]\d+)?)\s*(adag|db|darab|szelet|fo|pohar|tepsi|tortaforma|rud)\s*(?:hoz|hez|hoz|re|ra|nak|nek)?/
  )
  if (!match?.[1]) return null
  const amount = parseNullableNumber(match[1])
  if (amount === null || amount <= 0) return null
  const unit = normalizeServingUnit(match[2] || 'adag')
  // FIREBASE.md: keep the heading's parenthetical, e.g. "15 szelethez (3 rúdhoz)"
  // → unit "szelet (3 rúd)".
  const rawText = decodeHtmlEntities(String(value ?? '')).replace(/\s+/g, ' ').trim()
  const paren = rawText.match(/\(([^)]+)\)/)
  if (paren?.[1]) {
    const detail = cleanServingParenthetical(paren[1])
    if (detail) return { amount, unit: `${unit} (${detail})` }
  }
  return { amount, unit }
}

/**
 * @param {{ ingredientGroups: IngredientGroup[]; content: string; nutritionTables: NutritionValues[] }} input
 * @returns {{ amount: number; unit: string }}
 */
function deriveServings({ ingredientGroups, content, nutritionTables }) {
  for (const group of ingredientGroups) {
    const parsed = parseServingsFromText(group?.section ?? '')
    if (parsed) return parsed
  }

  const paragraphLines = splitParagraphsFromTag(content, 'p')
  for (const line of paragraphLines) {
    const parsed = parseServingsFromText(line)
    if (parsed) return parsed
  }

  for (const table of nutritionTables) {
    const parsed = parseServingsFromText(table?.label ?? '')
    if (parsed) return parsed
  }

  return { amount: 0, unit: '' }
}

/**
 * Magazine-style main ingredients are usually an `<h2>` whose text starts with Hozzávalók.
 * @param {unknown} content
 * @returns {boolean}
 */
function hasMainStyleHozzavalokH2(content) {
  return /<h2\b[^>]*>\s*Hozzávalók/i.test(String(content ?? ''))
}

/**
 * @param {unknown} content
 * @returns {boolean}
 */
function hasExplicitInstructionHeading(content) {
  return /<h[1-6][^>]*>\s*(?:A\s+recept\s+elk[eé]sz[íi]t[eé]se|Elk[eé]sz[íi]t[eé]s)\s*<\/h[1-6]>/i.test(
    String(content ?? '')
  )
}

/**
 * @param {unknown} content
 * @returns {{ subRecipes: import('./receptsarok').SubRecipe[]; fallbackInstructionLines: string[]; mainContentHtml: string | null }}
 */
function deriveSubRecipes(content) {
  const source = String(content ?? '')
  const preInstruction = source.split(
    /<h[1-6][^>]*>\s*(?:A\s+recept\s+elk[eé]sz[íi]t[eé]se|Elk[eé]sz[íi]t[eé]s)\s*<\/h[1-6]>/i
  )[0]
  if (!preInstruction) return { subRecipes: [], fallbackInstructionLines: [], mainContentHtml: null }

  const useH2OnlySubrecipeHeadings =
    !hasMainStyleHozzavalokH2(source) && !hasExplicitInstructionHeading(source)

  const hasLinkOnlyList = (/** @type {unknown} */ html) => {
    const liMatches = [...String(html ?? '').matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)]
    if (liMatches.length === 0) return false
    const linkLiCount = liMatches.filter((li) => /<a\b/i.test(li[1])).length
    return linkLiCount > 0 && linkLiCount === liMatches.length
  }

  const hasIngredientLikeItems = (/** @type {IngredientGroup[]} */ ingredientGroups) =>
    ingredientGroups.some((group) =>
      group.items.some((item) => item.amount !== null || (typeof item.unit === 'string' && item.unit.trim()))
    )

  const subRecipes = []
  const fallbackInstructionLines = []
  const blockToInstructionLines = (/** @type {string} */ title, /** @type {string} */ blockHtml) => {
    const lines = htmlToTextLines(blockHtml)
    const heading = String(title ?? '').trim()
    if (!heading && lines.length === 0) return []
    return [heading ? `${heading}:` : '', ...lines].filter(Boolean)
  }
  const headingRegex = useH2OnlySubrecipeHeadings
    ? /<h2\b[^>]*>([\s\S]*?)<\/h2>([\s\S]*?)(?=<h2\b[^>]*>|$)/gi
    : /<h([2-5])[^>]*>([\s\S]*?)<\/h\1>([\s\S]*?)(?=<h[2-5][^>]*>|$)/gi
  /**
   * @param {string} title
   * @param {string} blockHtml
   * @param {{ src: string, alt: string } | null} [image]
   */
  const parseSubRecipeBlock = (title, blockHtml, image = null) => {
    const titleKey = normalizeText(title)
    if (!titleKey || /hozzavalok|elkeszites/.test(titleKey)) return null
    if (/tovabbi\s+recept|kapcsolodo|ajanlott/.test(titleKey)) return null
    if (hasLinkOnlyList(blockHtml)) return null
    const ingredientGroups = parseIngredientGroups(blockHtml)
    const nutritionTables = parseNutritionTables(blockHtml)
    const instructions = deriveInstructions(blockHtml)
    const ingredientLikeBlock =
      ingredientGroups.length > 0 && hasIngredientLikeItems(ingredientGroups)
    const hasCompleteSubRecipe =
      ingredientLikeBlock &&
      nutritionTables.length > 0 &&
      instructions.length > 0
    if (!hasCompleteSubRecipe) {
      // If this block is clearly an ingredient subsection (e.g. "A ...hoz"),
      // keep it only in ingredientGroups and do not duplicate it in instructions.
      if (ingredientLikeBlock) return { ignoredInstructionFallback: true }
      return { fallbackLines: blockToInstructionLines(title, blockHtml) }
    }
    const servings = deriveServings({ ingredientGroups, content: blockHtml, nutritionTables })
    return {
      subRecipe: {
        title,
        servings,
        nutritionTables,
        ingredientGroups,
        instructions,
        img: image
          ? cardImgFromSrc(image.src, {
              alt: image.alt && image.alt !== title ? image.alt : undefined,
            })
          : null,
      },
    }
  }

  /**
   * @param {string} title
   * @param {string} blockHtml
   * @param {{ src: string, alt: string } | null} [image]
   */
  const appendParsedBlock = (title, blockHtml, image = null) => {
    const parsed = parseSubRecipeBlock(title, blockHtml, image)
    if (!parsed) return
    if (parsed.subRecipe) {
      subRecipes.push(parsed.subRecipe)
      return
    }
    if (parsed.ignoredInstructionFallback) return
    if (Array.isArray(parsed.fallbackLines) && parsed.fallbackLines.length > 0) {
      fallbackInstructionLines.push(...parsed.fallbackLines)
    }
  }

  // An <h2> article section that holds several complete dishes under their own
  // <h3>/<h4> headings (e.g. cikkek/diabetes/1603/nyari-husitok: "Diétás fagylalt …"
  // → three ice creams) is split per dish; the section's lead text stays out of them.
  // Needs ≥2 complete dishes, so ingredient sub-headings ("A krémhez") never split a recipe.
  // Mirrored in scripts/lib/modx-to-rs-parser.mjs — keep in sync.
  /** @param {string} blockHtml @param {{ src: string, alt: string } | null} image */
  const parseNestedDishes = (blockHtml, image) => {
    const headings = [...blockHtml.matchAll(/<h([3-5])\b[^>]*>([\s\S]*?)<\/h\1>/gi)].filter(
      (h) => !/hozzavalok|elkeszites/.test(normalizeText(stripHtml(h[2])))
    )
    if (headings.length < 2) return []
    const level = headings[0][1]
    const dishHeadings = headings.filter((h) => h[1] === level)
    let dishImage = lastImageInHtml(blockHtml.slice(0, dishHeadings[0].index)) ?? image
    const dishes = []
    for (let i = 0; i < dishHeadings.length; i += 1) {
      const start = dishHeadings[i].index + dishHeadings[i][0].length
      const end = i + 1 < dishHeadings.length ? dishHeadings[i + 1].index : blockHtml.length
      const dishHtml = blockHtml.slice(start, end)
      const parsed = parseSubRecipeBlock(stripHtml(dishHeadings[i][2]), dishHtml, dishImage)
      dishImage = lastImageInHtml(dishHtml)
      if (parsed?.subRecipe) dishes.push(parsed.subRecipe)
    }
    return dishes.length >= 2 ? dishes : []
  }

  // A recipe's image sits just before its heading (image between two titles
  // belongs to the recipe whose heading follows it). Carry the image seen before
  // each heading and attach it to that recipe.
  let pendingImage = null
  const firstHeadingIdx = preInstruction.search(useH2OnlySubrecipeHeadings ? /<h2\b/i : /<h[2-5]\b/i)
  if (firstHeadingIdx > 0) pendingImage = lastImageInHtml(preInstruction.slice(0, firstHeadingIdx))
  let match
  while ((match = headingRegex.exec(preInstruction))) {
    const title = stripHtml(useH2OnlySubrecipeHeadings ? match[1] : match[2])
    const blockHtml = useH2OnlySubrecipeHeadings ? match[2] : match[3]
    const imageForThisRecipe = pendingImage
    pendingImage = lastImageInHtml(blockHtml)
    const nestedDishes = useH2OnlySubrecipeHeadings ? parseNestedDishes(blockHtml, imageForThisRecipe) : []
    if (nestedDishes.length) {
      subRecipes.push(...nestedDishes)
      continue
    }
    appendParsedBlock(title, blockHtml, imageForThisRecipe)
  }

  // General inline multi-recipe format: repeated <h3> dish blocks where each
  // block has its own table + ingredients + instructions.
  if (subRecipes.length === 0) {
    const h3BlockRegex = /<h3\b[^>]*>([\s\S]*?)<\/h3>([\s\S]*?)(?=<h3\b[^>]*>|$)/gi
    const h3ParsedSubRecipes = []
    let h3PendingImage = null
    const firstH3Idx = source.search(/<h3\b/i)
    if (firstH3Idx > 0) h3PendingImage = lastImageInHtml(source.slice(0, firstH3Idx))
    while ((match = h3BlockRegex.exec(source))) {
      const title = stripHtml(match[1])
      const blockHtml = match[2]
      const imageForThisRecipe = h3PendingImage
      h3PendingImage = lastImageInHtml(blockHtml)
      const parsed = parseSubRecipeBlock(title, blockHtml, imageForThisRecipe)
      if (parsed?.subRecipe) {
        h3ParsedSubRecipes.push(parsed.subRecipe)
      }
    }
    // Require multiple complete blocks to avoid splitting regular single recipes.
    if (h3ParsedSubRecipes.length >= 2) {
      subRecipes.push(...h3ParsedSubRecipes)
    }
  }

  // Booklet-style variations placed AFTER the main instruction block (FIREBASE.md:
  // "Rántásos rétesvariációk"): <h2>Töltelék</h2> <table…> <h3|h4>Hozzávalók…</h3|h4>
  // <ul…> <h3>A recept elkészítése</h3> <p…>, repeated per filling. When found,
  // `mainContentHtml` is the content up to the first such block, so the caller can
  // keep sub-recipe text out of the parent's instructions.
  let mainContentHtml = null
  if (subRecipes.length === 0) {
    const instructionHeadingMatch = source.match(
      /<h[1-6][^>]*>\s*(?:A\s+recept\s+elk[eé]sz[íi]t[eé]se|Elk[eé]sz[íi]t[eé]s)\s*<\/h[1-6]>/i
    )
    if (instructionHeadingMatch) {
      // A non-global `match` always sets `index`; `?? 0` only satisfies the type checker.
      const tailStart = (instructionHeadingMatch.index ?? 0) + instructionHeadingMatch[0].length
      const tail = source.slice(tailStart)
      // First dish-like heading in the tail decides the block level (h2 in booklet HTML).
      const headingProbe = /<h([2-5])\b[^>]*>([\s\S]*?)<\/h[1-6]>/gi
      let probe
      let blockLevel = null
      let firstBlockIdx = -1
      while ((probe = headingProbe.exec(tail))) {
        const probeKey = normalizeText(stripHtml(probe[2]))
        if (!probeKey || /hozzavalok|elkeszites/.test(probeKey)) continue
        if (/tovabbi\s+recept|kapcsolodo|ajanlott/.test(probeKey)) continue
        blockLevel = probe[1]
        firstBlockIdx = probe.index
        break
      }
      if (blockLevel !== null && firstBlockIdx >= 0) {
        const blockRegex = new RegExp(
          `<h${blockLevel}\\b[^>]*>([\\s\\S]*?)<\\/h[1-6]>([\\s\\S]*?)(?=<h${blockLevel}\\b[^>]*>|$)`,
          'gi'
        )
        blockRegex.lastIndex = firstBlockIdx
        const parsedBlocks = []
        let blockMatch
        while ((blockMatch = blockRegex.exec(tail))) {
          const title = stripHtml(blockMatch[1])
          const blockHtml = blockMatch[2]
          // Trailing blocks carry their own image inside the block (figure after the table).
          parsedBlocks.push({ parsed: parseSubRecipeBlock(title, blockHtml, lastImageInHtml(blockHtml)) })
        }
        const completeCount = parsedBlocks.filter((b) => b.parsed?.subRecipe).length
        if (completeCount > 0) {
          for (const b of parsedBlocks) {
            if (b.parsed?.subRecipe) {
              subRecipes.push(b.parsed.subRecipe)
            } else if (Array.isArray(b.parsed?.fallbackLines) && b.parsed.fallbackLines.length > 0) {
              fallbackInstructionLines.push(...b.parsed.fallbackLines)
            }
          }
          mainContentHtml = source.slice(0, tailStart + firstBlockIdx)
        }
      }
    }
  }
  return { subRecipes, fallbackInstructionLines, mainContentHtml }
}

/**
 * HTML is a multi-recipe collection (e.g. several `<h2>Dish name</h2>` blocks with table + ingredients + steps),
 * with no single parent recipe skeleton.
 * @param {unknown} content
 * @param {unknown[]} subRecipes
 * @returns {boolean}
 */
function isOnlyStandaloneRecipeCollection(content, subRecipes) {
  if (!Array.isArray(subRecipes) || subRecipes.length < 2) return false
  const c = String(content ?? '')
  if (hasMainStyleHozzavalokH2(c)) return false
  if (hasExplicitInstructionHeading(c)) return false
  return true
}

/**
 * @param {unknown} title
 * @returns {string}
 */
function idSlugFromRecipeTitle(title) {
  const key = normalizeText(String(title ?? ''))
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  return key || 'recept'
}

/**
 * Pull a trailing serving count out of a dish heading:
 *   "Margit tészta (45 darab)" → { title: "Margit tészta", servings: { amount: 45, unit: "darab" } }
 * Returns `servings: null` when there is no recognised "(N unit)" yield (so a real
 * parenthetical like "Csirke (sült)" is left in the title).
 * @param {unknown} title
 * @returns {{ title: string; servings: { amount: number; unit: string } | null }}
 */
function extractTitleServings(title) {
  const m = String(title ?? '').match(
    /^(.*?)\s*\((\d+)\s*(darab|db|szelet|adag|fő|fo|személy|szemely|gombóc|gomboc|pohár|pohar)\)\s*$/i
  )
  if (!m) return { title: String(title ?? '').trim(), servings: null }
  return { title: m[1].trim(), servings: { amount: Number(m[2]), unit: m[3].toLowerCase() } }
}

/**
 * Stamp the article's "Fotó: …" credit onto the recipe image's caption (when unset).
 * @param {Recipe} recipe
 * @param {string} content
 */
function applyPhotoCredit(recipe, content) {
  if (!recipe?.img || recipe.img.caption) return
  const credit = extractPhotoCredit(content)
  if (credit) recipe.img = { ...recipe.img, caption: credit }
}

/**
 * When MODX content is only multiple complete mini-recipes (no main Hozzávalók / Elkészítés shell),
 * returns one `{ recipe, categoryDecision }` per dish. Otherwise returns a single-item array (same as {@link buildRecipeFromModxDoc}).
 *
 * @param {any} doc
 * @param {{
 *   year?: number
 *   id?: string
 *   categoryByKey: Map<string, string>
 *   recipeModxIds?: ReadonlySet<number>
 *   predictCategory?: CategoryPredictor
 * }} options
 * @returns {Array<{ recipe: Recipe, categoryDecision: object }>}
 */
export function buildRecipesFromModxDoc(doc, options) {
  const nowIso = new Date().toISOString()
  const year = deriveYear(doc, options)
  const createdAt = deriveDocCreatedAtIso(doc) ?? timestampFromUnix(doc?.publishedon, nowIso)
  const content = String(doc?.content || '')
  const { subRecipes } = deriveSubRecipes(content)

  if (!isOnlyStandaloneRecipeCollection(content, subRecipes)) {
    return [buildRecipeFromModxDoc(doc, options)]
  }

  const usedIds = new Set()
  const out = []
  for (const sub of subRecipes) {
    const rawTitle = String(sub.title ?? '').trim()
    if (!rawTitle) continue
    const { title: subTitle, servings: titleServings } = extractTitleServings(rawTitle)

    let id = idSlugFromRecipeTitle(subTitle)
    let uniqueId = id
    let n = 2
    while (usedIds.has(uniqueId)) {
      uniqueId = `${id}-${n}`
      n += 1
    }
    usedIds.add(uniqueId)

    const ingredientNames = uniqueByNormalized(
      sub.ingredientGroups.flatMap((group) => group.items.flatMap((item) => ingredientSearchNames(item.name)))
    )
    const categoryDecision = deriveCategoryDecision({
      year,
      id: uniqueId,
      sourcePath: doc?.path,
      categoryByKey: options.categoryByKey,
      title: subTitle,
      ingredientNames,
      instructions: sub.instructions,
      predictCategory: options.predictCategory,
    })
    const firstNutrition = sub.nutritionTables[0] || {
      energy: null,
      protein: null,
      fat: null,
      saturatedFat: null,
      carbs: null,
      fiber: null,
    }
    /** @type {Recipe} */
    const recipe = {
      id: uniqueId,
      year,
      title: subTitle,
      author: deriveAuthor(doc, { allowDescription: false }),
      category: categoryDecision.category || '',
      servings: titleServings ?? sub.servings,
      energy: firstNutrition.energy ?? null,
      protein: firstNutrition.protein ?? null,
      fat: firstNutrition.fat ?? null,
      saturatedFat: firstNutrition.saturatedFat ?? null,
      carbs: firstNutrition.carbs ?? null,
      fiber: firstNutrition.fiber ?? null,
      nutritionTables: sub.nutritionTables,
      ingredientGroups: sub.ingredientGroups,
      ingredientNames,
      searchTerms: deriveSearchTerms({ title: subTitle, ingredientNames }),
      instructions: sub.instructions,
      // Each split recipe keeps its own lead-in image; only the first recipe
      // falls back to the document's main (page) image.
      img: sub.img ?? (out.length === 0 ? deriveImg(doc) ?? undefined : undefined),
      subRecipes: [],
      hasSubRecipes: false,
      createdAt,
      updatedAt: timestampFromUnix(doc?.editedon, nowIso),
      free: true,
      video: deriveVideo(doc, content),
    }
    applyPhotoCredit(recipe, content)
    const sourceModxId = Number(doc?.id)
    if (Number.isFinite(sourceModxId)) {
      recipe.sourceModxId = sourceModxId
    }
    const linkedModxIds = linkedModxIdsForRecipe(
      extractLinkedModxIds(content).filter((id) => id !== Number(doc?.id)),
      options?.recipeModxIds
    )
    if (linkedModxIds.length) recipe.linkedModxIds = linkedModxIds
    out.push({ recipe, categoryDecision })
  }

  return out.length > 0 ? out : [buildRecipeFromModxDoc(doc, options)]
}

/**
 * @param {unknown} value — MODX unix timestamp (seconds or ms)
 * @param {string} fallback
 * @returns {string}
 */
function timestampFromUnix(value, fallback) {
  const num = Number(value)
  if (!Number.isFinite(num) || num <= 0) return fallback
  const ms = num > 9999999999 ? num : num * 1000
  const iso = new Date(ms).toISOString()
  return Number.isNaN(Date.parse(iso)) ? fallback : iso
}

/**
 * @param {any} doc
 * @param {{
 *   year?: number
 *   id?: string
 *   categoryByKey: Map<string, string>
 *   recipeModxIds?: ReadonlySet<number>
 *   predictCategory?: CategoryPredictor
 * }} options
 */
export function buildRecipeFromModxDoc(doc, options) {
  const nowIso = new Date().toISOString()
  const year = deriveYear(doc, options)
  const createdAt = deriveDocCreatedAtIso(doc) ?? timestampFromUnix(doc?.publishedon, nowIso)
  const id = String(options?.id || doc?.alias || '').trim()
  const title = String(doc?.longtitle || doc?.title || '').trim()
  const content = String(doc?.content || '')
  const ingredientGroups = parseIngredientGroups(content)
  const { subRecipes, fallbackInstructionLines, mainContentHtml } = deriveSubRecipes(content)
  // Parent tables come only from the parent's own region; tables inside trailing
  // sub-recipe blocks belong to the sub-recipes (FIREBASE.md).
  const nutritionTables = parseNutritionTables(mainContentHtml ?? content)
  // FIREBASE.md: the parent's `nutritionTables` holds only its own tables; when it has
  // none, the root-level macro fields duplicate the FIRST sub-recipe's first table row
  // (the parent array stays empty).
  const firstSubNutrition = subRecipes.find(
    (sub) => Array.isArray(sub.nutritionTables) && sub.nutritionTables.length > 0
  )?.nutritionTables?.[0]
  const firstNutrition = nutritionTables[0] || firstSubNutrition || {
    energy: null,
    protein: null,
    fat: null,
    saturatedFat: null,
    carbs: null,
    fiber: null,
  }
  // FIREBASE.md: `ingredientNames` aggregates parent + all sub-recipe ingredient names
  // (unique, deduplicated) so one array-contains query finds the parent recipe.
  const ingredientNames = uniqueByNormalized([
    ...ingredientGroups.flatMap((group) => group.items.flatMap((item) => ingredientSearchNames(item.name))),
    ...subRecipes.flatMap((sub) =>
      (sub.ingredientGroups || []).flatMap((group) => group.items.flatMap((item) => ingredientSearchNames(item.name)))
    ),
  ])
  // When sub-recipes follow the main instruction block, derive the parent's
  // instructions only from the content before the first sub-recipe heading.
  const mainInstructions = deriveInstructions(mainContentHtml ?? content)
  const seenInstructions = new Set(mainInstructions.map((line) => String(line ?? '').trim()).filter(Boolean))
  const instructions = [...mainInstructions]
  for (const line of fallbackInstructionLines) {
    const trimmed = String(line ?? '').trim()
    if (!trimmed || seenInstructions.has(trimmed)) continue
    instructions.push(line)
    seenInstructions.add(trimmed)
  }
  const categoryDecision = deriveCategoryDecision({
    year,
    id,
    sourcePath: doc?.path,
    categoryByKey: options.categoryByKey,
    title,
    ingredientNames,
    instructions,
    predictCategory: options.predictCategory,
  })
  const servings = deriveServings({ ingredientGroups, content, nutritionTables })

  /** @type {Recipe} */
  const recipe = {
    id,
    year,
    title,
    author: deriveAuthor(doc),
    category: categoryDecision.category || '',
    servings,
    energy: firstNutrition.energy ?? null,
    protein: firstNutrition.protein ?? null,
    fat: firstNutrition.fat ?? null,
    saturatedFat: firstNutrition.saturatedFat ?? null,
    carbs: firstNutrition.carbs ?? null,
    fiber: firstNutrition.fiber ?? null,
    nutritionTables,
    ingredientGroups,
    ingredientNames,
    searchTerms: deriveSearchTerms({
      title,
      ingredientNames,
      subRecipeTitles: subRecipes.map((sub) => sub.title),
    }),
    instructions,
    img: deriveImg(doc) ?? undefined,
    subRecipes,
    hasSubRecipes: subRecipes.length > 0,
    createdAt,
    updatedAt: timestampFromUnix(doc?.editedon, nowIso),
    free: true,
    video: deriveVideo(doc, content),
  }
  applyPhotoCredit(recipe, content)
  // The article lead (MODX `introtext`) is shown under the recipe title. Single-recipe
  // docs only — a collection article's lead introduces the whole set, not one dish.
  // An introtext that is only a byline („Kard Éva receptje”, e.g. 1906/receptsarok) is
  // not a lead — the author line already shows it — so it is skipped.
  const introtext = String(doc?.introtext ?? '').trim()
  if (introtext && !/^[^.!?\n]{1,80}\breceptje\.?$/i.test(stripHtml(introtext).trim())) recipe.introtext = introtext
  const sourceModxId = Number(doc?.id)
  if (Number.isFinite(sourceModxId)) {
    recipe.sourceModxId = sourceModxId
  }
  const linkedModxIds = linkedModxIdsForRecipe(
    extractLinkedModxIds(content).filter((id) => id !== Number(doc?.id)),
    options?.recipeModxIds
  )
  if (linkedModxIds.length) recipe.linkedModxIds = linkedModxIds
  return { recipe, categoryDecision }
}

export { parseYearFromMagazinPath, parseIssueCodeYear, normalizeText, isDescriptionAuthorCompatible }
