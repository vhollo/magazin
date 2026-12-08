import fs from 'node:fs'
import path from 'node:path'
import { chooseWinner } from '../src/lib/receptsarokDedupeShared.js'
import { stringifyRecipesJson } from '../src/lib/recipesJsonFormat.js'
import { normalizeText } from './lib/modx-to-rs-parser.mjs'
import { isSameDish } from './lib/recipe-ingredient-overlap.mjs'

const RECIPES_PATH = path.resolve(process.cwd(), 'src/lib/data/recipes.json')
const AUDIT_PATH = path.resolve(process.cwd(), 'scripts/data/receptsarok-internal-dedupe-audit.json')

const applyLocal = process.argv.includes('--apply-local')

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'))
}

function writeJson(filePath, value) {
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`)
}

const recipes = readJson(RECIPES_PATH)
if (!Array.isArray(recipes)) throw new Error('recipes.json must be an array')

// Same normalized title AND same dish: a title alone is not enough — „Joghurttorta”,
// „Töltött paprika” or „Kakaóscsiga” name different recipes by different authors, and
// unpublishing one of them hid an article's own recipe. Within a title group, recipes
// are joined when they share ≥ half of their ingredient names (`isSameDish`; an empty
// ingredient list never separates), as connected components.
const titleGroups = new Map()
for (const recipe of recipes) {
  if (recipe?.published === false) continue
  const key = normalizeText(recipe?.title || '')
  if (!key) continue
  if (!titleGroups.has(key)) titleGroups.set(key, [])
  titleGroups.get(key).push(recipe)
}

/** @param {Record<string, any>[]} group */
function splitBySameDish(group) {
  const parent = group.map((_, i) => i)
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])))
  for (let i = 0; i < group.length; i += 1)
    for (let j = i + 1; j < group.length; j += 1)
      if (isSameDish(group[i], group[j])) parent[find(i)] = find(j)
  const byRoot = new Map()
  group.forEach((recipe, i) => {
    const root = find(i)
    if (!byRoot.has(root)) byRoot.set(root, [])
    byRoot.get(root).push(recipe)
  })
  return [...byRoot.values()]
}

const clusters = new Map()
let sameTitleDifferentDish = 0
for (const [key, group] of titleGroups) {
  const dishes = group.length > 1 ? splitBySameDish(group) : [group]
  if (dishes.length > 1) sameTitleDifferentDish += 1
  dishes.forEach((dish, i) => clusters.set(`${key}#${i}`, dish))
}

const duplicateClusters = [...clusters.values()].filter((cluster) => cluster.length > 1)
const losersToUnpublish = new Set()
const entries = []

const winnersToFree = new Set()

for (const cluster of duplicateClusters) {
  const { winner, reason } = chooseWinner(cluster)
  if (!winner) continue
  const winnerKey = `${winner.year}-${winner.id}`
  let loserIsFree = false
  for (const candidate of cluster) {
    const key = `${candidate.year}-${candidate.id}`
    if (key === winnerKey) continue
    losersToUnpublish.add(key)
    if (candidate.free === true) loserIsFree = true
  }
  // Unpublishing a free loser must not paywall the recipe: the winner inherits free.
  const freeWinner = loserIsFree && winner.free !== true
  if (freeWinner) winnersToFree.add(winnerKey)
  entries.push({
    title: winner.title,
    winner: winnerKey,
    reason,
    clusterSize: cluster.length,
    matched: cluster.map((candidate) => `${candidate.year}-${candidate.id}`),
    ...(freeWinner ? { freeWinner: true } : {}),
  })
}

if (applyLocal) {
  for (const recipe of recipes) {
    const key = `${recipe.year}-${recipe.id}`
    if (losersToUnpublish.has(key)) recipe.published = false
    if (winnersToFree.has(key)) recipe.free = true
  }
  fs.writeFileSync(RECIPES_PATH, stringifyRecipesJson(recipes))
}

writeJson(AUDIT_PATH, {
  generatedAt: new Date().toISOString(),
  sourceRecipes: 'src/lib/data/recipes.json',
  summary: {
    applyLocal,
    publishedRecipes: recipes.filter((recipe) => recipe?.published !== false).length,
    duplicateClusters: duplicateClusters.length,
    losersUnpublished: losersToUnpublish.size,
    winnersFreed: winnersToFree.size,
  },
  entries: entries.sort((a, b) => a.title.localeCompare(b.title, 'hu')),
})

console.log(
  `internal dedupe: duplicateClusters=${duplicateClusters.length}, sameTitleDifferentDish=${sameTitleDifferentDish}, losers=${losersToUnpublish.size}, winnersFreed=${winnersToFree.size}, applyLocal=${applyLocal}`
)
