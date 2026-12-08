/**
 * Ingredient-line helpers shared by the MODX → Receptsarok parsers
 * (`src/lib/modxToRsParser.js`, `scripts/lib/modx-to-rs-parser.mjs`) and the
 * dedupe pipeline.
 *
 * A MODX ingredient paragraph can hold several comma-separated ingredients
 * ("1 hagyma, 2 gerezd fokhagyma"), but a comma inside parentheses belongs to
 * one ingredient ("300 g savanyú gyümölcs (pl. eper, áfonya, málna)"). The
 * display line (`ingredientGroups[].items[]`) keeps such an ingredient whole;
 * only the search list (`ingredientNames`) lists the examples separately.
 */

/**
 * Split an ingredient paragraph on ", " — but only outside parentheses.
 *
 * @param {unknown} text
 * @returns {string[]} trimmed, non-empty chunks
 */
export function splitIngredientListByComma(text) {
  const source = String(text ?? '')
  const chunks = []
  let depth = 0
  let start = 0
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i]
    if (ch === '(' || ch === '[') depth += 1
    else if ((ch === ')' || ch === ']') && depth > 0) depth -= 1
    else if (ch === ',' && depth === 0 && /\s/.test(source[i + 1] ?? '')) {
      chunks.push(source.slice(start, i))
      start = i + 1
    }
  }
  chunks.push(source.slice(start))
  return chunks.map((chunk) => chunk.trim()).filter(Boolean)
}

// "savanyú gyümölcs (pl. eper, áfonya, málna)" → base + example list.
const EXAMPLE_LIST_RE = /^(.*?)\s*\(\s*(?:pl\.?|például)\s+([^()]+?)\s*\)\s*(.*)$/i

/**
 * The names an ingredient contributes to `ingredientNames`: the item name
 * itself, except that a "(pl. a, b, c)" example list is split into the base
 * name plus each example.
 *
 * @param {unknown} name an `ingredientGroups[].items[].name`
 * @returns {string[]}
 */
export function ingredientSearchNames(name) {
  const clean = String(name ?? '').replace(/\s+/g, ' ').trim()
  if (!clean) return []
  const match = clean.match(EXAMPLE_LIST_RE)
  if (!match) return [clean]
  const base = `${match[1]} ${match[3]}`.trim()
  const examples = match[2]
    .split(/\s*,\s*|\s+(?:vagy|és|illetve)\s+/i)
    .map((part) => part.trim().replace(/\s*\.+$/, ''))
    .filter(Boolean)
  return [base, ...examples].filter(Boolean)
}
