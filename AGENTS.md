# Route Logic Documentation

This document describes the logic and behavior of all routes in the Diabetes.hu magazine application.

## Table of Contents

1. [Navigation System](#navigation-system)
2. [Analytics](#analytics)
3. [Home Route (`/`)](#home-route-)
4. [Quiz Routes (`/kviz`)](#quiz-routes-kviz)
5. [Search Route (`/keres`)](#search-route-keres)
6. [Pharmacy Route (`/patika`)](#pharmacy-route-patika)
7. [Subscription Route (`/elofizetes`)](#subscription-route-elofizetes)
8. [Newsletter Route (`/hirlevel`)](#newsletter-route-hirlevel)
9. [Legal pages and footer](#legal-pages-impresszum-adatkezelesi-tajekoztato-felhasznalasi-feltetelek-and-footer)
10. [Dynamic Content Routes (`/[...path]`)](#dynamic-content-routes-path)
11. [Ad banners](#ad-banners)
12. [Authentication Logic](#authentication-logic)
13. [Receptsarok Routes (`/receptsarok`)](#receptsarok-routes-receptsarok) — includes [Magazine → Receptsarok redirects](#magazine--receptsarok-redirects-storage--processing)
14. [Authors (`authors` collection, `/szerzok`)](#authors-authors-collection-szerzok)
15. [Magazine Content Sync (MODX → Firestore)](#magazine-content-sync-modx--firestore) — includes [Unpublish / delete propagation](#unpublish--delete-propagation), [Scheduled publish / unpublish](#scheduled-publish--unpublish-pub_date--unpub_date), [Storage artifacts & retention](#storage-artifacts--retention)
16. [FireCMS sync button (CMS → GitHub Actions)](#firecms-sync-button-cms--github-actions)
17. [Netlify costs (credit plan)](#netlify-costs-credit-plan) — request count per page view, cache tags and targeted purges

---

## Navigation System

**Files:**
- `src/lib/components/Nav.svelte`
- `src/lib/nav1.js`
- `src/lib/nav2.js`

### Primary Navigation (Nav1)

**Location**: `src/lib/nav1.js`

Nav1 defines the main navigation menu items displayed at the top of every page:

```javascript
{
  'Hírek': '/hirek',
  'DiabKVÍZ': '/kviz',
  'Előfizetés': '/elofizetes',
  'Partnereink': {
    'Alapítvány a Cukorbetegekért': '/alapitvany',
    'Tudomány Kiadó': 'https://www.tudomany-kiado.hu',
    'CEOSZ': 'https://ceosz.hu',
    'Gyógyszertárkereső': '/patika'
  }
}
```

**Structure**:
- **Simple Links**: String values map directly to routes (e.g., `'Hírek': '/hirek'`)
- **Dropdown Menus**: Object values create submenus with multiple links
- **External Links**: Can include full URLs (e.g., `'https://www.tudomany-kiado.hu'`)

### Secondary Navigation (Nav2)

**Location**: `src/lib/nav2.js`

Nav2 defines the secondary navigation menu with categorized content sections:

- **Kezelés** (Treatment): Inzulinok, Gyógyszerek, Technikai eszközök, Orvos–beteg kapcsolat, Önmenedzselés
- **Életmód** (Lifestyle): Táplálkozás, Receptek, Testmozgás, Psziché, Művészet, Jogi útmutatók, DiaEuro
- **Szövődmények** (Complications): Megelőzés, Idegrendszer, Vese, Látás, Végtagok, Szív-érrendszer, Társbetegségek
- **Közösségi élet** (Community): Egyesületek, Közösség, Események, Rendezvények
- **Portrék** (Profiles): Gyógyítók, Sorstársak
- **Gyermekvállalás** (Pregnancy): Gesztációs diabétesz, Várandósság cukorbetegséggel

### Navigation Component Logic (`Nav.svelte`)

#### Rendering Behavior

1. **Desktop View**:
   - Nav1 items render first (left side)
   - Nav2 items render second (hidden on desktop, shown on mobile)
   - Search icon link (`#search`)
   - User authentication button

2. **Mobile View**:
   - Hamburger menu toggle
   - Nav1 items render with collapse functionality
   - Nav2 items render below Nav1 (also collapsible)
   - **Full-screen overlay**: When mobile menu is open (`#mobile-nav:checked`), the nav element gets `min-height: 100vh`, creating a full viewport height overlay that covers the entire screen

#### Navigation Item Types

**Simple Links** (`typeof nav1[cat] === 'string'`):
- Direct link to route
- Active state: `class:menu-active={actual == nav1[cat]}`
- Closes mobile menu on click

**Dropdown Menus** (object with subcategories):
- **Desktop**: Hover-activated dropdown (`dropdown-hover`)
- **Mobile**: Radio button-controlled collapse (`collapse-arrow`)
- Submenu items render as nested `<ul>` with links

#### Collapse Logic (Mobile)

- Uses radio button group (`bind:group={collapse}`) to control which menu is open
- **Toggle Behavior**:
  - Clicking same category closes it
  - Clicking different category opens new one, closes previous
  - `handleRadioClick`: Detects if same category clicked
  - `handleRadioChange`: Updates state after radio change
  - `shouldToggleOff`: Flag to handle closing after state update

#### Active State Highlighting

- Compares current route (`actual` prop) with navigation paths
- Applies `menu-active` class to matching items
- Works for both top-level and submenu items

#### Colours (header and Nav2)

- **Header (`Nav.svelte`)** uses its own token pair from `@theme` in `app.css`: `bg-nav` (`--color-nav: #2f6fa8`) with `text-nav-content` (white, 5.3:1). It is the **same dark blue in both colour modes**, deliberately not the daisyUI `secondary` (which is light blue in dark mode and made the white wordmark logo and labels unreadable). One logo icon (`/icon-on-secondary.svg`), no dark variant.
- **Link state = one background class**, chosen by `navItemClass(active, rs)` in `Nav.svelte`: inactive `bg-nav` + `hover:bg-nav-content/10`; active a white pill `bg-nav-content text-nav`. Group toggles that contain the current page use `navGroupClass(active)`: the white pill on desktop (the dropdown opens in its own box), but only a `bg-nav-content/15` tint on mobile, where the open group sits right above the active page's white pill and two stacked pills merged into one block; the mobile submenu also has `max-md:pt-1`. Never put a static `bg-*` on a link next to a conditional one — Tailwind's stylesheet order, not class order, decides which wins (that is how the active item once rendered dark text on the blue bar).
- **RECEPTSAROK** is a plain white label like the other items. When active it gets the brand-orange pill `bg-rs-brand` with dark `text-rs-brand-content` (≈7:1; white on the orange would be 2.9:1). `--color-rs-brand` (#de863e) lives in `@theme`; the old `.color-rs` text colour is gone.
- **Nav2 (`Nav2.svelte`)** is a light tint of the header blue: `bg-nav-soft` = `color-mix(in oklab, var(--color-nav) 18%, var(--color-base-100))`, defined in `@theme inline` so it follows `base-100` per mode (pale blue / dark bluish grey) and stays opaque under the sticky bar. Text `text-base-content`; active group and sub-item use the header colours (`bg-nav text-nav-content`) via `nav2ItemClass()`.

#### Additional Navigation Items

1. **Search**:
   - **Desktop** (`max-md:!hidden`): icon link to the `#search` anchor (the `Search.svelte` band on the page); scrolls there on click and closes all collapses first. `!` is required because `.drop-col` sets `display` in `app.css`.
   - **Mobile** (`md:hidden`): inline `<form action="/keres#lista" method="get">` with a `q` input (`mobileQuery`) and a submit button, disabled below 4 characters like `Search.svelte`. Submitting closes the menu (`_open_nav = false`). The input/button use `!border-0 !rounded-none !p-4` to override the global unlayered form rules in `app.css`. The form is **outlined** (`border-nav-content/60`, solid on focus), not filled: a tinted fill read as a selected menu item.

2. **User Button**:
   - Shows user icon
   - Only the round icon (`size-8 rounded-full`) has a background; on mobile the "Felhasználó" label is plain menu text aligned with the items (a full-width pill read as an input field)
   - **If authenticated**: the icon circle is `bg-primary` (light blue), opens logout modal
   - **If not authenticated**: the icon circle is `bg-base-100`, opens login modal
   - Mobile: Shows "Felhasználó" text label

#### Mobile Menu Behavior

- **Toggle**: Checkbox input (`#mobile-nav`) controls menu visibility
- **CSS-based**: Uses `:has()` selector to show/hide menu
- **Height Animation**: Smooth transition when opening/closing
- **Collapse Arrows**: Visual indicators for collapsible items
- **Accessibility**: Keyboard navigation support (`tabindex`, `onkeydown`)

#### Scroll Behavior

- `_scrollIntoView`: Handles smooth scrolling to anchors
- Closes mobile menu before scrolling
- Adds delay for menu close animation
- Scrolls to element with offset for sticky header
- **Smooth scrolling is in-page only:** there is no global `scroll-behavior: smooth`. `src/routes/+layout.svelte` adds `html.smooth-scroll` (defined in `app.css`) on a click of a link to a `#hash` on the current URL and removes it on `scrollend`/`popstate` (1.5 s fallback); `Nav`/`Nav2` `_scrollIntoView` pass `behavior: 'smooth'` explicitly. Page loads, new tabs, client-side navigations and back/forward scroll instantly.

### Navigation Usage in Routes

- **Nav Component**: Used in root layout (`+layout.svelte`)
- **Nav2 Component**: Used in individual page components for secondary navigation
- **Active Route**: Passed via `actual` prop to highlight current page
- **Global navigation progress bar** (`+layout.svelte`): a fixed 3px top bar (`.nav-progress`) rendered while `navigating.to` (from `$app/state`) is set, giving immediate "loading started" feedback during client-side navigations — notably reaching `/kviz` and quiz subpages, whose server load may hit a cold serverless instance / live Firestore read. Indeterminate sliding animation with a `prefers-reduced-motion` pulse fallback. Note: it cannot cover a hard refresh / direct-URL first load (nothing is mounted yet while the blocking server load runs — the browser's native tab spinner is the only feedback there).
- **Path Matching for Title Generation**: 
  - **Purpose**: Provides fallback page titles when documents don't have a `title` property
  - **How it works**:
    1. Creates a merged navigation structure (`copycats`) combining `nav2` with additional routes (carousel items, nav1 items, plus an `extra` group for collection slugs reachable only from outside nav2 — e.g. `/junior` = "Diabetes Junior", linked from the Hero's "Kezdd itt" chips)
    2. Loops through all navigation categories and subcategories
    3. Matches current document path (`doc.path`) against navigation route values
    4. When a match is found, stores the navigation label (subcategory name) as `matchingSubcat`
    5. Uses fallback logic: `docstitle = doc.title || matchingSubcat`
    6. This title is used in the page `<title>` tag: `{docstitle} • {sitename}`
  - **Example**: Visiting `/receptek` without a document title will use "Receptek" from the navigation structure as the page title
  - **Gotcha**: a collection slug in `collectionQueries` that appears in *none* of the `copycats` groups renders the listing hero with a **blank `<h1>`** (collection pages get `doc = { path }` from `+layout.server.ts`, so `doc.title` is always empty) and a bare-sitename `<title>` — add the slug to `copycats["extra"]` when it isn't in `nav2`
  - **Benefit**: Ensures every page has a meaningful, human-readable title for SEO and user experience, even if the CMS document lacks a title field

### Global typography (homepage redesign 2026)

**Location**: `src/app.css`

- **All headings site-wide** (`h1`–`h6`) use the serif display stack via `--font-display` (Charter → Iowan Old Style → Palatino → Georgia → serif; zero-load system fonts, no webfont). The global rule sets **font-family only** — per-level weights (the `.prose h1/h2/h3` rules of 600/500/400) are preserved. This applies everywhere: article/`.prose` titles, card titles, footer, the redesign components.
- **`.display` utility** (`font-family: var(--font-display); font-weight: 600`) is the single reusable class for the display look with a set weight. The homepage-redesign components (`Hero`, `ExpertSection`, `NewsletterCTA`, `SubscribeCTA`, `TopicGrid`, `/hirlevel`, `/elofizetes`) put `class="display"` on their headings to get the 600 weight (headings already inherit the serif family from the global rule). The per-component `.display { … }` copies that used to live in each `<style>` block were consolidated here.
- **`.band` utility** (`.band::before` — soft radial glow, top-right corner) is the full-bleed section band of the redesign. Used by `Hero`, `NewsletterCTA`, `SubscribeCTA`, `/hirlevel` and `/elofizetes`, always paired with `relative overflow-hidden` + a background utility at the call site. **It must live in `app.css`, not in a component `<style>`**: Svelte scopes component CSS, so while the rule sat in `Hero.svelte` it only ever reached the Hero and the other four bands rendered flat — the class was silently inert for months. The glow colour comes from `--band-glow` (default `var(--color-primary)`); a band whose background is itself primary-toned should override it, since a primary glow on `bg-primary` is invisible (currently the case for `SubscribeCTA`).

### Page shell / left rail (site-wide, 2026)

**Every top-level block on every route** uses the same shell, so all pages share one left rail:

```svelte
<section class="mx-auto w-full max-w-7xl px-4 pt-10 sm:pt-14">
  <h1 class="display text-3xl leading-tight text-balance sm:text-4xl">…</h1>
  <p class="mt-2 max-w-4xl opacity-80">…</p>
</section>
```

- **Headings are left-aligned everywhere.** The legacy `article.prose … text-center` page headers (`/kviz`, `/kviz/tabella`, `/kviz/[...id]`, `/patika`, `/keres`, `/receptsarok` ×3, `/[...path]` listing) were converted to this shell. Centring is now the exception, not the rule — reach for it only inside a self-contained box (pricing cards, empty states, a figure inside a reading column), never for a page header.
- **`w-full` is mandatory, not decoration.** `body` is `flex flex-col`, so a top-level `<main>`/`<header>`/`<section>` is a *flex item*. On a flex item, `mx-auto` (auto cross-axis margins) **overrides `align-self: stretch`** — the block collapses to its content width and centres itself, silently undoing the rail. Text-heavy headers shrink to ~1000px; `ExpertSection`/`TopicGrid` only ever looked right because their grids happen to be wide enough to fill. `w-full` restores the fill. Blocks nested inside a plain `<main>` (e.g. `/elofizetes`) are in a block context and don't need it.
- **Narrow measures go on an inner wrapper, never on the shell.** The shell keeps `max-w-7xl`; constrain the child (`max-w-3xl` for the GYIK accordion / quiz lists / leaderboard, `max-w-sm` for the pharmacy list). Shrinking the shell breaks the rail — that's how `/elofizetes` ended up with three different left edges.
- **Reading columns**: keep `.prose` (its 65ch measure is correct for body copy) but drop `mx-auto`, and put the rail on a wrapper `<div class="mx-auto w-full max-w-7xl px-4">`. Putting `max-w-7xl` on the `.prose` element itself would blow the measure out to 1440px. See `/kviz/[...id]`. Single content pages (article, recipe) use `ReadingLayout` instead — see the next point.
- **Gutter is `px-4`**, everywhere. The old `px-2`, bare-`0` and `px-[clamp(1rem,4vw,2.75rem)]` gutters are gone. `Cards.svelte` was already `px-4` full-bleed — it's the reason the rail lands where it does.
- **Known exception — single content pages**: the magazine article (`/[...path]` article branch) and the Receptsarok recipe (`/receptsarok/[year]/[id]`) share one reading layout and one header:
  - `src/lib/components/ReadingLayout.svelte` — `<main class="reading-layout … md:flex justify-center">` with an `article.prose` column at its **65ch** measure plus an optional `.adrail` of side banners (`banners` prop, ≥ md); below md the first banner follows the column instead, one card-grid cell wide (`mobileBanner`, default on — the recipe page turns it off and places its own after the meal planner). The pair is centred as one composition (a deliberate reading layout, not an align bug); without banners the column is centred alone. The `.adrail` CSS lives in this component's scoped `<style>`. Banner placement rules: [Ad banners](#ad-banners).
  - `src/lib/components/ContentHeader.svelte` — `<header class="content-header not-prose">`: felcím (`kicker` snippet, e.g. the recipe breadcrumb, or `kickerHtml` = MODX `description`) → the page's only `<h1>` → bevezető → byline (authors, linked when they have an `href`, · date/year · category) → badges (tags / servings / „ingyenes”). Styles: `.content-header …` in `src/app.css`; it is `not-prose`, so prose heading rules cannot make the two page types drift apart.
  - **The bevezető is `<div class="introtext lead">`, never a `<p>`**: it is MODX `introtext` HTML, and 8 published leads contain `<p>`/`<ul>`/`<blockquote>`/`<div>` (checked 2026-11-27 against Firestore and MySQL) — a `<p>` wrapper would be closed early by the browser (hydration mismatch). The felcím (`description`) is a `<p>`: no description holds block elements or line breaks. Neither is a heading any more (they were `h2.felcim` before the `h1` and `h4.introtext`, which broke the heading outline).
  - **Lead typography is uniform**: a `<p>` inside the bevezető looks exactly like its bare text (no margin, not even between two `<p>`); `ul`/`ol` get markers + a 1.25em indent and `blockquote` italics + a left border, and both a 0.4em vertical margin (none for a nested list) — no size or colour of their own. No `:first-child`/`:last-child` margin reset: those ignore text nodes, so a quote followed by bare text would lose its gap; at the lead's edges the margin collapses into the lead's / byline's 1rem anyway. Not `@apply prose`: its list/quote rules target descendants and skip everything inside `.not-prose`, so they never reach these elements, while its own declarations shrink the type to 1rem, cap the width at 65ch and inline ~15 KB of CSS per use (tested 2026-11-27).
  - The `h1` and the author link share the full-strength `--color-base-content` (body text is the softer tone); the author link keeps the body links' dashed underline (`text-underline-offset: 4px`).
  - `app.css` keeps `article:has(> .content-header .introtext) > .j_lead { display: none }` for junior bodies synced before the sync stripped their own `.j_lead`.
  - Recipe byline: the matched record's display name linked to `/szerzok/{recipe.authorSlug}`, else the recipe's own `author` linked to `/keres?q=…` (same rule as an article byline); the matched author's `AuthorSignature` box closes the recipe (see [Recipe ↔ author link](#authors-authors-collection-szerzok)). Banners are identical on both page types: the rotating `BannerTop` above the header, the `prominent` side banners in `ReadingLayout`'s rail (≥ md), and below md the first of them — after the reading column on an article (articles had no side banner on phones before), after the meal planner (button, and the planner when open) on a recipe, so it never sits right under the paywall prompt. The recipe passes `mobileBanner={false}` to `ReadingLayout` and renders its own `md:hidden` copy. Subscribers see them on Receptsarok recipes too (editorial decision, 2026-11-27).

**Which pages get the `.band` hero.** The grey band (`section.band.relative.overflow-hidden.bg-base-200` wrapping the shell `div`) marks a **page hero** — the heading that introduces a collection:

| Band | No band |
|---|---|
| `/`, `/hirlevel`, `/elofizetes` | `/receptsarok/[year]/[id]` (recipe) |
| `/kviz`, `/kviz/tabella`, `/patika` | `/kviz/[...id]` (quiz) |
| `/receptsarok`, `/receptsarok/[category]` | `/[...path]` article branch |
| `/keres` (results), `/[...path]` listing branch | related-content rails (`ReceptsarokWidget`, "Kapcsolódó cikkek") |
| | legal pages (`/impresszum`, `/adatkezelesi-tajekoztato`, `/felhasznalasi-feltetelek`) |

Individual content pages go straight into the reading column. Note `/[...path]`'s listing block serves **two** roles from one `{#if}`: a collection hero (`!doc.id` → band) and an article's related-articles rail (`doc.id` → no band, matching `ReceptsarokWidget`).

- **Put the band inside a plain `<main>`** where the route has one (`/kviz`, `/patika`, `/elofizetes`). That keeps the rail in a block context and sidesteps the flex-stretch trap entirely — the band is full-bleed (no `mx-auto`), and the shell `div` nested inside it needs no `w-full`.
- **A bare `section` element selector in a route's scoped `<style>` is a landmine.** `[...path]`'s ad-rail rule was written as `section { min-width: 24ch; width: calc((100% - 65ch) / 2) }` back when the component had one `<section>`; adding the listing band silently pinned it to a 300px stub. It's now `.adrail`-scoped and lives in `ReadingLayout.svelte`. Prefer class selectors in route `<style>` blocks.
- `/keres` renders its band **conditionally inside a permanent `<div id="lista">`**: the id is the Search form's scroll target (`action="/keres#lista"`) and must survive a no-results search. A completed search with zero hits (the `noResults` reactive) shows the query title plus a muted "Nincs találat…" notice, and renders `<TopicGrid />` (the homepage nav2 topic grid) below the `#lista` div as a browse fallback; the band stays empty **only** on the bare `/keres` landing (no query yet), since an unconditional band would paint a grey strip with nothing in it.

---

## Analytics

**Files:**
- `src/app.html` — Simple Analytics script tags
- `src/lib/analytics.ts` — `trackEvent()` helper

Added in the homepage redesign 2026 (F6.1). **Simple Analytics** (cookie-free, no consent banner needed) — loaded via `<script async defer src="https://scripts.simpleanalyticscdn.com/latest.js">` in `app.html`, plus a `<noscript>` pixel fallback. Pageviews are tracked automatically by the script; no code changes needed per-route.

**Custom events** (`trackEvent(name, metadata?)` in `src/lib/analytics.ts`): thin wrapper around the global `window.sa_event()` — no-ops during SSR (`browser` check) and swallows errors (analytics must never throw or block the UI it's attached to). Wired onto the funnel's key interaction points:

| Event | Component | Fires on |
|---|---|---|
| `hero_entry_click` | `Hero.svelte` | "Kezdd itt" audience chip click (`label` metadata) |
| `hero_expert_click` | `Hero.svelte` | Featured expert-pick card click (`path` metadata) |
| `hero_subscribe_click` | `Hero.svelte` | Hero **primary** CTA → `/elofizetes` (`source: 'hero'`) |
| `hero_newsletter_click` | `Hero.svelte` | Hero **secondary** CTA → `/hirlevel` (`source: 'hero'`) |
| `expert_card_click` | `ExpertSection.svelte` | Any "Válogatás szakértőinktől" card click (`path` metadata) |
| `expert_authors_click` | `ExpertSection.svelte` | "Szerzőink →" header link → `/szerzok` (`source: 'home'`) |
| `newsletter_cta_click` | `NewsletterCTA.svelte` | Home newsletter band CTA → `/hirlevel` |
| `subscribe_cta_click` | `SubscribeCTA.svelte` | Home subscribe band CTA → `/elofizetes` |
| `hirlevel_submit` | `hirlevel/+page.svelte` | Successful subscribe/unsubscribe (fired inside the `use:enhance` callback on `result.data?.success`, `muvelet` metadata) |

**Missing pages → `/404/{path}`** (`saPathOverwriter` in `app.html`, wired via `data-path-overwriter` on the script tag). A path with no Firestore doc is redirected to `/keres?q={path}&hianyzo=/{path}` (`[...path]/+layout.server.ts`). Simple Analytics drops every non-UTM query parameter and records only `location.pathname`, so before this all such visits counted as `/keres` and the intended target was lost — they were the top "page", mostly from the MODX load-test iframe that opens every live diabetes.hu path on the production Netlify site. The overwriter reports a `/keres` pageview that carries `hianyzo` as `/404` + that path (capped at 300 chars); every other pageview passes through unchanged. In the dashboard, type `/404` into the Pages search to list the missing targets. A separate `hianyzo` parameter is used instead of allowing `q` (`data-allow-params`) because `q` also holds visitors' own search terms, which must not be sent to analytics. Only the pathname is passed, never the original query string (newsletter links may carry personal data). Visits recorded before this change cannot be recovered.

**Iframe misses skip `/keres` entirely.** When the request carries `Sec-Fetch-Dest: iframe` (the MODX load test; Chrome, Firefox, Safari 16.4+), the missing-doc branch redirects to `/404/{path}` instead (segments `encodeURIComponent`-encoded for the `Location` header). `src/routes/404/[...path]/+server.ts` returns a bare 404 HTML page — a "nem található" line, a `/keres?q=` link, and the Simple Analytics script, which records the URL's own path `/404/{path}` (no overwriter needed). No layout, no Firestore read, and none of the `/keres` costs: `/api/search-meta` and the ~10 MiB search index download from Cloud Storage per iframe. The missing-doc redirect is CDN-cached (`MAGAZINE_CACHE_CONTROL` from `setHeaders` also lands on `redirect()` responses), so that branch sets `Vary: Sec-Fetch-Dest`; existing pages don't, so their cache isn't split. A browser that sends no `Sec-Fetch-Dest` falls back to the `/keres` branch.

**Relative-link artifacts are never recorded** (`isRelativeLinkArtifact`, `src/lib/magazine/relativeLinkArtifact.ts`). The live MODX templates write internal links root-relative without the leading slash (`href="alapitvany/rolunk"`, `href="clicks/banner-…"`) and rely on `<base href="/">`; a crawler that ignores `<base>` appends them to the current folder and keeps appending on each MODX 404 page (`cikkek/diabetes/0803/cikkek/alapitvany/receptsarok/haletelek/…`), whose load-test iframe forwards them here. In the Simple Analytics export of 2026-10-23/24 they were 140 of 142 `/404/…` visits (all from one US crawler) and drowned out the real dead links. Rule: a live root section (`LIVE_ROOT_SECTIONS` — the first segments of real paths plus the root pages the live templates link to) appears below the root, except the two real MODX nestings: `{junior|rendezveny}/{x}/cikkek/…` (not followed by `diabetes`/`hypertonia`) and a `receptsarok` recipe group folder at index 3 (not followed by a legacy recipe category). Checked against all 3257 Firestore doc paths (projection snapshot, 0 flagged) and the export (140/140 flagged). `[...path]/+layout.server.ts` sends such a path to `/404/{path}` before the Firestore read, iframe or not (only crawlers request them; Magazin content has no relative links), and the `/404` endpoint omits the analytics script for it — so the `/404` list in Simple Analytics holds only real missing targets. Add a section to `LIVE_ROOT_SECTIONS` if the live site gets a new root page its templates link to.

**Netlify answers them before the function starts** (`scripts/gen-relative-link-redirects.mts`). Without it, each such path cost two function invocations (the 307 to `/404/{path}`, then the `/404` endpoint), every path unique, so the CDN cache never hit. `npm run build` runs the generator first; it writes `_redirects` at the project root (gitignored, generated), which `@sveltejs/adapter-netlify` copies into `build/` and appends its catch-all `* /.netlify/functions/sveltekit-render 200` after. The rules send a match to the static `static/relative-link-404.html` with status 404. They are built from the exported `LIVE_ROOT_SECTIONS` / `LEGACY_RECIPE_CATEGORIES` / `MAGAZINE_FOLDERS`, so a section added there reaches the rules on the next build. Netlify patterns have no regex (a `:x` placeholder is one segment, `*` only the rest of the path), so there is one rule pair (`/…/{section}` and `/…/{section}/*`) per section and position 1–6 (`MAX_INDEX`); in the MODX access log of 2026-10-31…11-23 every crawler path was caught at position ≤5, and a deeper one still reaches the function and `isRelativeLinkArtifact`. The real nestings: `junior|rendezveny/{x}/cikkek/{diabetes|hypertonia}` is blocked first, then `junior|rendezveny/{x}/cikkek[/*]` is rewritten explicitly to the render function (so the generic "`cikkek` as 3rd segment" rule after it cannot catch them), and `{a}/{b}/{c}/receptsarok` is blocked only when followed by a legacy recipe category. Checked by simulating Netlify's first-match routing over all 329k distinct page paths of that log: identical to `isRelativeLinkArtifact` (317k blocked, 0 false positives, 0 missed). If the adapter's function name changes (`RENDER_FUNCTION`, e.g. with `split: true`), update the generator. **Nested `…/assets/…` file paths** (`assets` is a section, see [MODX `.htaccess`](#modx-htaccess-relative-link-crawler-paths--410)) get the same static 404; before, each was a 307 to `/keres` from the function (two invocations), ≈162k per 30 days once diabetes.hu points here. **The first rules are the MODX file folders** (`modxFolderRules()`, rule 0): `/assets/*`, `/manager/*`, `/favicon/*` → **301 to `PUBLIC_BASE_URL`** + the same path (read from the Netlify build env; `https://diabetes.hu/` before the domain move, `https://old.diabetes.hu/` after it), and `/favicon.ico` → `static/icon.png` (200 rewrite). They come first so the section rules never see the root file folder, whose MODX image cache has subfolders named like the sections (`/assets/cache/images/cikkek/…`). Files in `static/assets/` are still served (the rules are not forced). If `PUBLIC_BASE_URL` has the same host as the site (Netlify's `URL` build variable, `www.` ignored) a redirect would loop, so the folders get the static 404 and the build log warns. **Right after these folder rules `/api/*` and `/404/*` are rewritten to the render function** (`FUNCTION_ROOTS`; `API_ROOT` is also exempt in `isRelativeLinkArtifact`): these routes of the site have section names below the root (`/api/receptsarok/recipe/…`, and `/404/cikkek/…` for a missing page opened in the MODX iframe), which the section rules answered with the static 404 on Netlify only (dev ignores `_redirects`). Without the exemption subscribers could not load gated recipes or the meal planner catalogue, and real dead links never reached the `/404` endpoint, so Simple Analytics did not record them. A new route under another root folder whose path can contain a section name needs to be added to `FUNCTION_ROOTS`. In the MODX log these were ≈653k (`/assets/`) + ≈50k (favicons, manager) requests per 30 days, which after the domain move would otherwise all start the function. **Before the domain move:** the asset URLs baked at sync time (Firestore `docs/*`, `src/lib/data/recipes.json` — 569 `https://diabetes.hu/assets/` URLs on 2026-11-23) must be rewritten to the new `PUBLIC_BASE_URL` (as `scripts/rewrite-www-asset-urls.mjs` did for `www`), otherwise every image costs an extra Netlify request and a redirect.

**CDN cache: `durable`** (`src/lib/magazine/cacheHeaders.ts`). Every SSR route sets `MAGAZINE_CACHE_HEADERS` (search meta: `SEARCH_META_CACHE_HEADERS`): `Cache-Control` for the browser plus `Netlify-CDN-Cache-Control: public, durable, s-maxage=86400, stale-while-revalidate=…`, which Netlify reads instead. Without `durable` each Netlify edge node keeps its own cache, and repeated requests to a deployed page showed `"Netlify Durable"; fwd=bypass` / `"Netlify Edge"; fwd=miss` every time — each one a function run. With it, an edge node without a copy takes the shared durable one. Deploys and purges clear it too: a save-triggered sync purges only the changed pages plus every listing page (cache tags, see [Netlify costs](#netlify-costs-credit-plan)), the nightly sync and the FireCMS / patika syncs the whole site. The cache key is the path plus the full query string (Netlify's default `Netlify-Vary: query`), so tracking parameters (`fbclid`, …) still make new entries. A route that sets cache headers must use these objects (SvelteKit's `setHeaders` throws if two loads set the same header). The MODX side has its own `.htaccess` copy of the rule (see [MODX `.htaccess`](#modx-htaccess-relative-link-crawler-paths--410)).

**Testing note**: `trackEvent`/`sa_event` calls can't be reliably exercised via synthetic `click()`/`requestSubmit()` in the preview sandbox when routed through SvelteKit's `use:enhance` — verify with a real click or `dispatchEvent(new MouseEvent('click', ...))` on the anchor directly (bypassing `use:enhance`), or a native form POST for server-side behavior.

---

## Home Route (`/`)

**Files:**
- `src/routes/+page.svelte`
- `src/routes/+page.server.ts`
- `src/routes/+layout.server.ts`

### Server-Side Logic (`+page.server.ts`)

- **SSR** (not prerendered): one Firestore read of `collections/home`
- **Data Loading**:
  - Returns up to 72 article cards from `collections/home` (sorted by `publishedon` descending, `id` descending as tie-break — see `homeDocs`). **Homepage redesign 2026:** the grid is no longer "latest of everything" — `homeDocs` keeps only docs matching `isExpertDoc` (Dr.-authored + expert-tagged) or `isNewsDoc` (`hírek`/`hirek` tag), merged and date-sorted.
  - Also returns `expertCards` — up to 24 Dr.-authored, expert-tagged picks precomputed onto the same `collections/home` doc (see `expertDocs` below), so the home route stays a single Firestore read
  - `Cache-Control`: CDN-cached (`s-maxage=86400`)

### Expert picks (`expertCards`)

**Location**: `expertDocs()`, `isExpertDoc()`, `EXPERT_TAGS` in `src/lib/modx/collections.ts`

- **Purpose**: surfaces physician-authored content on the home page ("Válogatás szakértőinktől" section) ahead of the general latest-articles grid.
- **Filter** (`isExpertDoc`): a listed doc qualifies when **both** hold:
  1. At least one `tv.szerzo[].name` carries a standalone "Dr." token — prefix (`Dr. Kovács János`) or Hungarian postfix (`Kovács János dr.`), including `Prof. dr. …`. Tokenized on whitespace with trailing dots stripped, **not** a `\b`-based regex — JS `\b` only recognizes ASCII word characters, so it would false-positive inside accented names (e.g. "Drágffy") right after the "r".
  2. `tv.tags` intersects `EXPERT_TAGS` = `['edukáció','jog','kezelés','lexikon','neuropátia','piac','retinopátia','szakellátás','szövődmények','társbetegségek','vese','önellenőrzés','táplálkozás']`.
- **Selection** (`expertDocs`): top 24 (`EXPERT_LIMIT`) matching docs, sorted `publishedon` desc, `id` desc tie-break — mirrors `homeDocs`.
- **Computed at sync time**: `writeCollections()` in `scripts/sync-modx-to-firestore.mjs` calls `expertDocs(collectionDocs)` and writes the thin-card result as `expertCards` on the `collections/home` Firestore doc, alongside the existing `cards` field. No extra read at request time.
- Live corpus check (2026-07): ~373 listed docs qualify out of ~2300 (137 distinct Dr. authors) — comfortably above the 24-item selection.

### Client-Side Logic (`+page.svelte`)

- **Components**:
  - `Hero` - Home hero (homepage redesign 2026): left column = welcome copy (value proposition H1 + lead) → **primary/secondary CTA pair** (`btn-secondary` "Előfizetek a magazinra" → `/elofizetes`, `btn-outline` "Ingyenes hírlevél" → `/hirlevel`; events `hero_subscribe_click`/`hero_newsletter_click`) → "Kezdd itt" audience entry-point chips (distilled from the old hardcoded Carousel cards); search (`<Search inline />`) between the CTAs and the chips; right column = the newest expert pick **that has an image** (`heroCard` in `+page.svelte`: the first `expertCards` entry with `img.src`; falls back to `expertCards[0]` only when none has one, so an image-less pick never leaves the right column empty), LCP image `fetchpriority=high` + `<link rel=preload>` in the page head. Closes with a restrained **social-proof strip** (`props: articles`, `recipes` — the `+layout.server.ts` counts wired through `+page.svelte`): heritage "1989 óta" (years computed live), real article/recipe counts rounded down to a clean `+` figure via `proof()` (each hidden when its count is missing/below the rounding step), and the publisher authority line linking `/alapitvany` — **no invented ratings**. Stat dividers only render on `md+` so a wrapped mobile layout never dangles a divider at a line start. Renders welcome + chips even when `expertCards` is empty (e.g. before the first sync). **Responsive grid** (three grid items: the welcome `<header>` = kicker/H1/lead, a tools `div` = CTA pair + search + chips, the expert card): below `sm` everything stacks; `sm`–`lg` (640–1024 px) the welcome header spans both columns and the CTA pair + search + chips sit beside the expert card; `lg+` the welcome header and tools stack in column 1 (`self-end`/`self-start` keep them together) and the expert card spans both rows of column 2. Without an expert card the tools `div` spans both columns at `sm`–`lg`. Decorative glucose-curve SVG motif. Replaced the legacy `Carousel` on `/`. The old `Carousel.svelte` + `CarItem.svelte` were **deleted** in the F3.6 pass (they were only rendered here and in a dead `doc.path == '/'` branch of `[...path]/+page.svelte`, which the root route never hits — the gyökér `/` is served by `src/routes/+page.svelte`). The `copycats['carousel']` key in `[...path]/+page.svelte` is unrelated (fallback page-title lookup) and stays.
  - **Order (visual-hierarchy fix, 2026-10):** `Hero` → `ExpertSection` → `NewsletterCTA` → `TopicGrid` → `Cards` → `SubscribeCTA`. The hero is followed directly by content: the three strips that used to sit between them are gone from `/` — `Search` moved **into the Hero** (`<Search inline />`, left column between the CTA pair and the "Kezdd itt" chips; it keeps `id="search"`, so the header's search icon still scrolls to it), `BannerTop` moved **into `ExpertSection`** after its first row, and `Nav2` is **not rendered on `/`** (the "Kezdd itt" chips and `TopicGrid` cover the same topics). Every other route still renders `BannerTop` + `Nav2` + `Search` as before.
  - `BannerTop` - Top banners (`conf.top_banners`); on `/` rendered by `ExpertSection` between its first 4 cards (one `lg` row) and the rest. Fallback: if `ExpertSection` has no cards (e.g. before the first sync), `+page.svelte` renders it directly below the Hero
  - `Search` - Search component with document count; the `inline` prop (used by `Hero`) drops the band padding/centering and makes the field and button 44 px tall
  - `ExpertSection` - "Válogatás szakértőinktől" rail (homepage redesign 2026): grid of `restExpertCards` (every `expertCards` entry except the `Hero`'s `heroCard`, newest first, so nothing is duplicated), each card with image, title, author name; a card **without an image** shows the `ellipsis` lead in the image's place instead (clamped to 7 lines, about the image height, so rows stay even). Its header carries the only homepage entry point to the author index (`Szerzőink →` → `/szerzok`, event `expert_authors_click`) — the section is where bylines are the subject, so the link sits next to the `<h2>`; it disappears with the whole section when `expertCards` is empty
  - `NewsletterCTA` - Home newsletter promo band (homepage redesign 2026): micro-conversion link to `/hirlevel`, same glucose-curve motif language as `Hero`
  - `TopicGrid` - "Böngéssz témák szerint" section (homepage redesign 2026): one card per `nav2.js` top-level category, sub-categories rendered as link chips
  - `Cards` - Displays article cards. On the home page it receives `docs` **deduplicated against `expertCards`** (`+page.svelte` filters out the top-24 picks already shown in `Hero` + `ExpertSection`) so no card repeats between the curated sections and the "latest" grid.
  - **Shared card (`CardV`, 2026-10):** every article card on the site is `src/lib/components/CardV.svelte` — `Cards` renders it in the default `variant="excerpt"` (kicker from `description` as small italic text, title `h2`, lead clamped to **3 lines** unless it contains a `<table>` — recipe cards' nutrition table is never cut — author line from `tv.szerzo`, at most **2** tags left-aligned, legacy `card.buttons`), `ExpertSection` in `variant="compact"` (image, title `h3`, author; an image-less card shows the lead clamped to 7 lines instead of the image). Same surface everywhere: `bg-base-100` + `shadow-md`, `rounded-sm`, `p-4` body; the card owns the surface, `Cards`' masonry `<aside>` is only the grid item. The root is a `<div>`, **not `<article>`**: `app.css` styles article-body tables and figures through `article …` selectors (e.g. `article tr > :not(:first-child) { text-align: center }`), which would restyle the recipe nutrition table in the lead. That table's own alignment lives in `app.css` next to the `.ellipsis tbody` grid: caption row (`thead th`) centred, labels (`tbody th`) left, values (`tbody td`) centred. `CardBody` is now used only by `CardH` (the `full=false` list layout).
  - `SubscribeCTA` - Home subscribe promo band (homepage redesign 2026): macro-conversion link to `/elofizetes`, placed after the article grid

- **Title Logic**:
  - Matches document path against navigation structure (`nav2`)
  - Uses matching subcategory name as title if document title is missing
  - Falls back to document title or empty string

- **SEO Meta Tags**:
  - Dynamic title, description, keywords, author
  - Open Graph tags for social sharing
  - Image preloading for document images

- **Content Display**:
  - Shows the `Hero` (expert pick + audience chips) on the home page
  - Displays article cards if documents exist
  - Shows "Kapcsolódó cikkek" (Similar articles) if viewing a specific document

---

## Quiz Routes (`/kviz`)

**Files:**
- `src/routes/kviz/+page.svelte`
- `src/routes/kviz/+page.ts`
- `src/routes/kviz/+layout.server.ts`
- `src/routes/kviz/form/+page.svelte`
- `src/routes/kviz/form/+page.server.ts`
- `src/routes/kviz/[...id]/+page.svelte`
- `src/routes/kviz/[...id]/+page.server.ts`

### Quiz List Route (`/kviz`)

#### Layout Server (`+layout.server.ts`)

- Loads all quizzes via `getKviz()` **inside `load()`** (per-request), not at module top-level — so the list reflects current Firestore data on every navigation
- Returns quizzes array and document metadata

#### Data Freshness (`getKviz()` in `src/lib/siteConf.ts`)

- **Build/dev**: reads Firestore live and writes the snapshot to `src/lib/data/kviz.json` (committed; also the production fallback).
- **Production runtime**: reads Firestore live via `fetchKvizFromFirestore()`, cached in-memory with a **60s TTL** (`KVIZ_TTL_MS`) per serverless instance, with concurrent refreshes coalesced (`kvizInflight`). On a Firestore error it serves stale cache, then the bundled `kviz.json` snapshot (`readKvizSnapshot()`).
- **Consequence**: FireCMS edits appear in production within ~60s **without a redeploy**. (Previously prod served only the build-time `kviz.json` snapshot, so edits required a rebuild.)
- Requires `FIREBASE_ADMIN_KEY` at runtime (already used by auth), read lazily in `$lib/firebase-admin`.

#### Max Score Calculation (`getKviz()` in `src/lib/siteConf.ts`)

- **Location**: Calculated in `fetchKvizFromFirestore()` when loading quizzes from Firestore
- **Algorithm**:
  1. Iterates through all questions in the quiz
  2. For each question, iterates through all answer options
  3. Sums all positive scores (`option.score > 0`) from all options across all questions
  4. Result stored as `max_score` property on each quiz object
- **Formula**: `max_score = sum of all positive option scores across all questions`
- **Purpose**: Represents the maximum possible score a user can achieve if they select all the highest-scoring options

#### Page Load (`+page.ts`)

- **SSR**: Disabled (`ssr = false`) - client-side only
- **Authentication Check**:
  - If user is logged out: clears `kvizScores` store and returns empty
  - If user is logged in: fetches scores from Firestore for all quizzes
- **Score Loading**:
  - Queries Firestore: `kviz/{quizId}/scores/{uid}`
  - Updates `kvizScores` store with fetched scores
  - Handles missing or invalid scores gracefully

#### Page Component (`+page.svelte`)

- **Display Logic**:
  - Quizzes split into `activeKvizzes` / `expiredKvizzes` (expiry = `expires_on + 24h < now`; no `expires_on` ⇒ active).
  - **Active** quizzes are grouped by deadline (`activeGroups`, soonest first; dateless ones last), each group under a DaisyUI `divider` reading **`Határidő: <date>`** (`fmtDeadline()` → `2027. jan. 1.`, month abbreviated via `toLocaleDateString('hu-HU', { month: 'short' })`).
  - **Expired** quizzes render under a muted **`Korábbi kvízek`** divider.
  - A single `{#snippet quizRow(kviz)}` renders each row as a 2-column grid (description | action). The old first column (status badge + per-row date) was removed — the deadline now lives in the group divider, and expired rows show no date. Status is still color-coded via the `border-l-4` accent stripe (accent/primary/warning) and the action button.
  - Displays user's score if available

- **Quiz Status Indicators** (color-coded per quiz — status badge + left accent stripe `border-l-4` + colored date/action, keyed to three states):
  - **Expired** (at end of expiration day): Warning color, "Lejárt" badge, eye "Megtekintés" (View) button, shows score if exists
    - Retaking expired quizzes does NOT submit or record new scores
  - **Completed** (score exists): Primary color, "Kitöltve" badge, "Kitöltés újra" (Retake) button, shows score if exists
    - Retaking completed quizzes does NOT submit or record new scores (only first submission is recorded)
  - **Available**: Accent color, "Kitölthető" badge, "Kitöltés" (play) button
  - Layout kept as the original 3-column row (title `col-span-3`, then date | description | action) — no images/card grid. Action buttons use `border-2` outline; date is `font-medium tabular-nums`. Each `{#each}` is keyed by `kviz.id`.

- **Reactive Updates**:
  - Subscribes to `uid` store changes
  - Invalidates all data on login/logout to refresh scores

### Quiz Form Route (`/kviz/form`)

#### Server Action (`+page.server.ts`)

- **Prerendering**: Enabled
- **Purpose**: Hidden form endpoint for Netlify Forms integration

### Individual Quiz Route (`/kviz/[...id]`)

#### Server Load (`+page.server.ts`)

- **Actions**:
  - `default`: Handles quiz submission
    - Extracts form data (subject, title, uid, name, email, score, date)
    - Posts to Netlify Forms endpoint (`/kviz/form`)
    - Writes score to Firestore at `kviz/{id}/scores/{uid}` (subcollection under each quiz document)
    - Stores: `name`, `email`, `score`, `date`
    - Returns success status

- **Load Function**:
  - Extracts quiz ID from URL params
  - Finds matching quiz from parent's quizzes array
  - Returns quiz data and ID
  - **Cache-Control**: sets `MAGAZINE_CACHE_HEADERS` (CDN-cached, `s-maxage=86400` + SWR, `durable`) via `setHeaders`, so a cold serverless instance rarely renders a quiz live. Set here **per-page, not on `kviz/+layout.server.ts`**, because `/kviz/tabella` is a live leaderboard that must stay uncached and a given header can only be set once across the load chain (SvelteKit throws on a second `setHeaders`). (`/kviz` list is `ssr=false` → CSR shell; `/kviz/form` is prerendered — neither needs this.)

#### Page Component (`+page.svelte`)

- **Quiz Display**:
  - Shows quiz title, description (markdown), image, and optional video (YouTube embed)
  - Displays related article link if available

- **Authentication Requirements**:
  - If quiz not expired and user not authenticated: Shows login prompt
  - Requires `displayName` to submit quiz

- **Question Logic**:
  - **Single Choice**: Radio buttons, score added on selection
  - **Multiple Choice**: Checkboxes, score accumulated, "Tovább" (Next) button required
  - **Score Calculation**: Numeric values add to or substract from total score
  - Questions hidden until previous is answered (CSS-based)

- **⚠️ CSS-only progressive reveal (do not disturb)**: the one-question-at-a-time flow, the answer selection/feedback coloring, and the read-only state after answering are driven entirely by CSS in the `<style>` block — `fieldset:not(:valid) ~ fieldset { visibility: hidden }` (reveal), `input[type=radio|checkbox]` visually hidden (1px, `opacity: 0` — **not** `display:none`, so Tab/Space/arrows still reach the answers; `input:focus-visible + label` draws a `--color-secondary` outline) + `input:checked + label` (selection, text in the matching `*-content` colour; `:has(.good/.bad)` → success/error bg), and `fieldset:has(input:required:valid)` (locks the answered fieldset + shows the `aside` score feedback). This relies on fieldset order, the `required` inputs, and the `answer-{i}-{j}` id scheme. Purely visual tweaks are safe; do NOT key the question/option `{#each}` blocks, reorder fieldsets, or change the `:valid`/`:has()` selectors. Option labels use `border-2 rounded`; a hover cue is scoped to the active (`:not(:has(input:required:valid))`) fieldset's non-checked labels only.

- **Submission Logic**:
  - Auto-submits when last question answered (if not expired and no previous score)
  - **Retake Behavior**: 
    - If quiz is expired OR already completed (has existing score): Auto-submission is prevented
    - Form can still be filled out for viewing purposes, but scores are not saved
  - Shows comparison message if score already exists:
    - Better than previous: Shows improvement
    - Worse than previous: Shows decrease
    - Same as previous: Shows match
  - Updates `kvizScores` store locally (line 59: `$kvizScores[kviz.id] = score`) for immediate UI feedback
  - Form data is sent to server action (`+page.server.ts`) which handles Firebase writing server-side
  - Server-side Firebase write only occurs for first-time submissions when not expired

- **Expiration Handling**:
  - Quizzes expire at the end of the expiration day
  - If expired: Shows message that score won't be recorded
  - Form still functional for viewing/retaking, but submission and score recording are disabled
  - Retaking expired quizzes does NOT submit or record new scores

- **Sticky Footer**:
  - Displays current score: `{score} / {max_score} pont`
  - Stays visible at bottom of viewport

### Leaderboard Route (`/kviz/tabella`)

**Files:**
- `src/routes/kviz/tabella/+page.server.ts` (SSR, `prerender = false`)
- `src/routes/kviz/tabella/+page.svelte`

- Server `load()` calls `getScores()` in `src/lib/siteConf.ts`.
- `getScores()` sums each participant's `score` across the `kviz/{id}/scores` subcollections and returns a name→total leaderboard sorted descending.
- **Only still-current quizzes count**: `getScores()` keeps only quizzes that have an `expires_on` which hasn't passed (`expires_on + 24h grace >= now`, matching the `/kviz` list's expiry rule) before aggregating — matching the page's "Csak a jelenleg is aktuális kvízek pontszámai" note. Expired quizzes **and quizzes without an `expires_on`** are excluded from totals.
- **UI**: DaisyUI zebra table with circular rank chips (gold/silver/bronze medal accent for ranks 1–3, neutral below via `rankClass()`), a "Vissza a kvízekhez" back button, and a friendly empty state. The signed-in user's own row (`item.name === $authUser.displayName`, from `$lib/authStore`) is highlighted with a `tr.me td` background and a "Te" badge.

---

## Search Route (`/keres`)

**Files:**
- `src/routes/keres/+page.svelte`
- `src/routes/keres/+layout.server.ts`
- `src/routes/api/search-meta/+server.ts`

### Layout Server (`+layout.server.ts`)

- **SSR** (not prerendered): **zero Firestore reads** — recipe hits are enriched from the `recipeTeaser` stored on every recipe doc inside the MiniSearch index the client downloads (identical fields to the old SSR teasers)
- Returns `{ doc: { path: 'keres', title: 'Keresés' } }`
- **Cache-Control**: CDN-cached (`s-maxage=86400`)
- `collections/rs-teasers-{year}` + `rs-teasers-index` are still written by `sync:rs-collections` purely as a rollback path; `getReceptsarokTeasers()` in `receptsarokFirestore.ts` is deprecated and unused at runtime

### Search index (client-side)

- On mount, fetches `/api/search-meta` (fallback: `/search-meta.json`)
- Downloads gzipped MiniSearch index from Firebase Storage (`meta/search.indexUrl`)
- **Production fetches GCS directly** (the ~10 MiB index exceeds the Netlify function response limit; `/api/search-index` proxy is used only on localhost), so **every deployed origin must be in the bucket CORS allowlist** — `scripts/storage-cors.json`. A new Netlify project/custom domain missing there shows the "keresési index még nem érhető el" message. Apply the file with the `FIREBASE_ADMIN_KEY` service account (`bucket.setCorsConfiguration(...)` via `firebase-admin/storage`); the personal gcloud account lacks `storage.buckets.update`
- All queries run locally in the browser (`MiniSearch.loadJSON`, fuzzy 0.2, `ellipsis` boost 2)
- If index unavailable: friendly error message; nav/search box still render

### Page Component (`+page.svelte`)

- **Display**:
  - Shows search query in title: `Keresés: "{query}"`
  - The `hianyzo` URL parameter (set by the missing-page redirect in `[...path]/+layout.server.ts`) is not read by the page — only by the analytics path overwriter (see [Analytics](#analytics))
  - Displays results using `Cards` component (includes Receptsarok hits with lock state)
  - A completed search with zero hits (`noResults` reactive) shows the query title plus a muted "Nincs találat…" notice inside the band, followed by `<TopicGrid />` (same nav2 topic grid as the homepage) below `#lista` as a browse fallback; `Cards` renders only when there are results

---

## Pharmacy Route (`/patika`)

**Files:**
- `src/routes/patika/+page.svelte`
- `src/routes/patika/+layout.server.ts`
- `src/lib/patikaFirestore.ts`
- `src/lib/patikaKey.ts`

### Layout Server (`+layout.server.ts`)

- **SSR** (not prerendered): one Firestore read of `collections/patika`
- Returns pharmacies array and document metadata (`patikas`, `doc` with `path`, `title`, `patikas`)
- **Cache-Control**: CDN-cached (`s-maxage=86400`)
- `collections/patika` is precomputed by `npm run sync:patika:apply` from `tables/elofizetok/patika` subcollection; if missing, the helper falls back to the legacy `getPatika()` JSON pipeline

### Entry Keys (`src/lib/patikaKey.ts`)

Pharmacy names are **not unique** — chains such as "KORONA PATIKA" have a branch in
several towns. Keying anything on `patika` breaks: it previously made the page's
MiniSearch `addAll` throw `duplicate ID KORONA PATIKA`, taking `/patika` down.

`withPatikaKeys()` gives every entry an `id` that is unique within the list:

1. the source Firestore document id, when the entry carries one;
2. otherwise a slug of `patika` + `irsz` + `varos` + `cim` (accent-folded, so `ő`/`ű` survive);
3. otherwise a positional fallback — with a `-2`, `-3` … suffix breaking any remaining tie.

`getPatikaCollection()` applies it to **both** branches (stored doc and JSON
fallback), so it is the single place the uniqueness guarantee is established —
consumers can index and key on `id` without re-checking. Document ids are
preserved by `scripts/sync-patika-collection.mjs` (into `collections/patika`) and
by `getPatika()` in `src/lib/siteConf.ts` (into the bundled `patika.json`
snapshot); entries written before that survive on the derived key. Note a derived
key changes if the branch's name or address is corrected upstream, which is why a
real document id is preferred when present.

### Page Component (`+page.svelte`)

- **Client-Side Search**:
  - Initializes MiniSearch for pharmacies
  - Id: `id` (MiniSearch's default `idField`; see Entry Keys above — never `patika`)
  - Fields: `irsz`, `varos`, `cegnev`, `cim`, `patika`
  - Stores: `patika`, `irsz`, `varos`, `cim`, `email`
  - Fuzzy search threshold: 0.25

- **Search Functionality**:
  - Real-time search as user types
  - Searches by pharmacy name, address, city, or postal code
  - Shows all pharmacies when query is empty
  - The form has `onsubmit={(e) => e.preventDefault()}`: there is no server search, so Enter must not submit (it used to reload the page and drop the query). The hint text is a real `<label for="patika-kereso">`.
  - A non-empty query with zero hits shows a "Nincs találat…" line instead of an empty list

- **Display**:
  - Lists pharmacies with name, postal code, city, and address
  - Each pharmacy links to Google Maps
  - Fly-in animation for results; the `{#each}` block is keyed on `id`, so the
    transition follows the right row as the query narrows the list

---

## Subscription Route (`/elofizetes`)

**Files:**
- `src/routes/elofizetes/+page.svelte`

### Page Component (`+page.svelte`)

- **Shopify Integration**:
  - Loads the Shopify Buy Button SDK dynamically **in `onMount`** (not top-level `if (browser)` — guarantees the target node exists and avoids a null node on warm SPA nav)
  - Initializes the Shopify client with store domain and access token
  - Creates a `collection` component for subscription products (Collection ID `395347394795`), rendered into `#collection-component-1719931041752`
  - **Loading/error UX**: a reactive `embedState: "loading" | "ready" | "error"` (`$state`) drives a DaisyUI **skeleton grid** (4 cards) while the SDK loads and a warning **alert with a reload button** on failure. Readiness is detected with a **`MutationObserver`** on the target node (flips to `ready` when the SDK inserts its `<iframe>`) plus an 8s safety timeout — the SDK's `createComponent` return value is *not* a reliable done-signal across versions.

- **Styling** (the Buy Button renders inside an **iframe**, so the site's DaisyUI CSS variables and the page's `:global()` CSS do **not** reach it):
  - All embed styling lives in the SDK's `options.*.styles` config. Colours are **hardcoded DaisyUI theme values** (light `--color-primary` `oklch(80.25% 0.0589 246.91)`, dark `oklch(60.51% 0.1178 246.91)`; base-content light `oklch(21% …)` / dark `oklch(97.807% …)`) — the buttons match the site's `btn-primary`, and product cards get the site card look (bg-base-100, subtle border/shadow, `--radius-box` corners).
  - **Dark mode is reactive without JS**: every themed value is scoped under **both** `@media (prefers-color-scheme: light)` **and** `@media (prefers-color-scheme: dark)` (never a bare base value). Media queries evaluate live inside the iframe, so it re-themes with the OS/browser setting. Both are media-scoped because the SDK compiler emits the `dark` block *before* the base rule → an unscoped light value would win at equal specificity even in dark mode (`light` also matches the no-preference default, so exactly one block always applies). This replaced the old load-time `matchMedia` colour whose change-listener was commented out (dark toggle never recoloured).
  - `iframe: false` was tried and rejected: it drops the embed into the host DOM where `@tailwindcss/forms`' base reset strips the button backgrounds and the SDK's own defaults leak.
  - **`:hover`/`:focus` must be a single top-level rule, not scheme-specific.** The SDK compiler drops the `@media` context both when it wraps a pseudo and when nested inside one, so a per-scheme hover can't be expressed — it's one mid brand-blue (`oklch(55% 0.13 246.91)`) for both. This also matters because the store's Shopify theme default hover is **green (#5f9d3e)**; our flat `:hover`/`:focus` rule must out-order it (equal specificity, later wins) or the buttons flash green on hover.
  - The **`moneyFormat`** is URL-encoded and carries the currency suffix: `{{amount_no_decimals_with_comma_separator}} Ft` → prices render as e.g. `7.380 Ft` on cards, in the modal, and in the cart.
  - Responsive product grid (4 columns ≥600px) is set via the `product`/`productSet` config media blocks.
  - **Equal-height cards**: `productSet.styles.products` is a flex row (`display: flex; flex-wrap: wrap`), so cards in a row stretch to the tallest (flex default `align-items: stretch`); each `product` is a flex column (`width: 100%`) with the `title` set to `flex-grow: 1` so the price + button bottom-align across cards. Heights equalize per row (a wrap grid equalizes each row to its own tallest, not globally).
  - **Centering**: Shopify's default negative-margin gutter is removed (`products` `margin-inline: 0`) and each `product` uses `margin-inline: auto`; `@media (min-width: 600px)` caps cards with `max-width: calc(25% - 20px)`. The auto side-margins then distribute the free space — full rows get even ≈20px gutters, an incomplete last row (and the single mobile column) **centers** — replacing the old fixed-gutter hack entirely.

- **Content** (restructured in the homepage redesign 2026, F5):
  - **Value-proposition hero** above the Shopify embed — same visual language as the home `Hero` (serif display, glucose-curve motif, `bg-base-200` band): kicker + H1 ("A nyomtatott Diabetes magazin — házhoz szállítva", matching the home `SubscribeCTA` heading), empathetic lead, three benefit cards (szakértő szerzők / évente hat lapszám / Hypertonia+különszámok féláron), CTA "Előfizetek" → `#megrendeles` anchor (app.css `*[id]` scroll-margin handles the sticky header)
  - **`#megrendeles` section** wraps the Shopify collection embed with a "Válaszd ki lapszámaidat" heading + the half-price / max-3 note
  - **Receptsarok Prémium** pricing cards. Was a legacy `article.prose mt-16 mb-8` island between the redesign sections (centred heading, no `.display` → `prose h2`'s weight 500 instead of the siblings' 600); converted to the standard section shell so it matches them.
  - **Shared left rail**: every top-level block (hero inner, `#megrendeles`, `#receptsarok-sub`, GYIK) is `mx-auto max-w-7xl px-4` with a left-aligned `.display` heading, mirroring the home page where all sections are `max-w-7xl`. This matters *because* the headings are left-aligned: the hero used to be `max-w-4xl` and the GYIK `max-w-2xl`, which centring hid — left-aligned they gave three different left edges. Where a block needs a narrow measure, constrain the **inner** wrapper (the GYIK accordion is `max-w-3xl`), never the section, or the rail breaks again.
  - **GYIK** — five native `<details>` FAQ items (no JS), answers grounded in the actual offer only: lapszám-tartalom, évente 6 postai megjelenés + szállítási költség az árban, féláras kedvezmény menete, nyomtatott vs. digitális (ingyenes cikkek + Receptsarok Prémium cross-sell), kosár "Üzenet a Kiadónak" mező
  - **All homepage-redesign surfaces use informal (tegező) tone** — Hero, the CTAs, `/hirlevel`, and `/elofizetes` (incl. meta/og descriptions) address the reader with "te", not "Ön"
  - Hungarian language interface

---

## Newsletter Route (`/hirlevel`)

**Files:**
- `src/routes/hirlevel/+page.svelte` — visible subscribe/unsubscribe form
- `src/routes/hirlevel/+page.server.ts` — form action (validation + Netlify relay + Firestore `tables/elofizetok/hirlevel` write/delete)
- `src/routes/hirlevel/form/+page.svelte` — hidden static form for Netlify bot-detection
- `src/routes/hirlevel/form/+page.server.ts` — `prerender = true`
- `scripts/import-modx-newsletter-subscribers.mjs` — MODX subscriber list → `tables/elofizetok/hirlevel`
- Newsletter documents + export: `scripts/lib/newsletters.mjs` (MODX save → `hirlevelek/*`), `../firecms/src/collections/hirlevelek.tsx`, `../firecms/src/newsletter/`

Added in the homepage redesign 2026 (F4), replacing the old two-line placeholder. It's the micro-conversion target of the home `NewsletterCTA`, plus a Footer link ("Magazin" nav).

### Netlify Forms wiring (same indirection as `/kviz`)

- A native form POST to this SSR route would hit SvelteKit, not Netlify's form processor. So the **server action relays** the submission (`application/x-www-form-urlencoded`, `form-name=hirlevel`) to the **prerendered `/hirlevel/form`** page, which carries the `data-netlify` form Netlify's build-time bot detects. Fields declared on the hidden form must match what the action relays: `email`, `nev`, `muvelet`, `consent`.
- **Relay target comes from `.env`, tied to `PHASE`** (`src/lib/server/formRelay.ts`, shared with `/kviz/[...id]`): `PHASE=dev` uses `FORMS_RELAY_ORIGIN_DEV` (`https://diabeteshu.netlify.app`, the dev Netlify project); an empty or unset `PHASE` uses `FORMS_RELAY_ORIGIN` (`https://www.diabetes.hu`, valid after launch). There is no fallback between the two. If the selected variable is empty, a deployed site relays to itself (`url.origin`, as before); a local request (`localhost` / `192.168.x`) throws, the action returns `postFail` and nothing is posted. A real subscribe through a configured origin creates a real Netlify form submission on that site — don't exercise the success path locally unless that is intended.

### Server action (`+page.server.ts`)

- `muvelet`: `feliratkozas` | `leiratkozas` — drives copy and validation.
- **Validation** (before the Netlify relay, so it never wastes a POST): email regex; consent **required for subscribe only** (GDPR); honeypot `bot-field` filled ⇒ silently returns `success` without relaying (bots don't reach Netlify).
- **Firestore subscriber list** (after a successful Netlify relay, same order as the `/kviz/[...id]` score write; admin SDK `db` from `$lib/firebase-admin`, so security rules don't apply): collection **`tables/elofizetok/hirlevel`** (Rowy table „Hírlevél”, section „Előfizetők”: registered in `_rowy_/settings` `tables` + `tablesSettings.pc.hirlevel`, columns in `_rowy_/settings/schema/hirlevel` — `email` EMAIL (fixed), `nev` SIMPLE_TEXT, `consent` CHECK_BOX, `date` DATE_TIME; keep these in sync with the fields the action writes), **doc id = lowercased email** (the email regex rejects `/` for this reason). `feliratkozas` → `set({ email, nev, consent: true, date: serverTimestamp }, { merge: true })`; `leiratkozas` → `delete()` (a no-op for unknown addresses, so the response never reveals list membership). Netlify Forms keeps the full subscribe/unsubscribe history; Firestore holds only the current list. A Firestore error returns `postFail` (the Netlify submission has already been recorded by then). The bot honeypot returns before both writes.
- Returns `{ success, muvelet }` on success, or `fail(4xx, { emailError | consentError | postFail, email, muvelet })`.
- Sign-ups also write `source: 'site'`, so the MODX subscriber import never deletes them (see below).

### Unsubscribe link prefill (`load`)

- The newsletter's unsubscribe link is `/hirlevel?leiratkozas&email=…`. `load` returns `muvelet: 'leiratkozas'` when the bare `leiratkozas` parameter is present (else `feliratkozas`) and the trimmed `email`; the page seeds `muvelet` / `email` from `form?.…` → `data.…` → default, so the unsubscribe tab opens with the address filled in, also without JS (SSR). Nothing is unsubscribed until the reader presses the button. The sender inserts the address unencoded, so a `+` arrives as a space — `load` turns spaces back into `+`.
- **No key is checked** — the form already unsubscribes any address without verification (and never reveals list membership), so the link carries only the address.
- **Legacy MODX links** `adatmodositas&service=unsubscribe&key=…&email=…` (MODX put the parameters in the path with `&`, no `?`; the `?` form is read too) are redirected in `[...path]/+layout.server.ts` before the Firestore read: `service=unsubscribe` → 307 `/hirlevel?leiratkozas&email=…`, anything else → 308 `/hirlevel`.

### Subscriber list import (MODX → Firestore)

- `npm run import:hirlevel` (dry run) / `import:hirlevel:apply` — `scripts/import-modx-newsletter-subscribers.mjs`. Source: MODX `web_user_attributes` with `blocked = '0'` (the list the old `SendNewsV` snippet exported; ~18.3k unique addresses), filtered with the action's e-mail regex, deduplicated by lowercased address.
- Re-runnable before launch, **diff-only**: one read of the whole Firestore list (~18k reads), writes only the differences. Missing address → created `{ email, nev, consent: true, date: createdon, source: 'modx' }`; a `source: 'modx'` doc with a changed name → updated; a `source: 'modx'` doc no longer active in MODX → deleted; any other doc (signed up on the new site) → left alone. The MODX `internalKey` is not copied (no key is used any more). Prints counts only, never addresses.
- The Rowy table has no `source` column; the field is still stored.

### Newsletter documents and export

- **MODX → `hirlevelek/{modxId}`**: a document saved under the MODX „Hírlevelek” folder (id 2, template `magazine_hirlev`) is written by the save sync — see [Magazine Content Sync](#magazine-content-sync-modx--firestore). Older MODX newsletters are **not** imported (deliberately: only what is saved from now on comes over).
- **FireCMS** collection „Hírlevelek” (`../firecms/src/collections/hirlevelek.tsx`) edits/creates them; the „Export (JSON)” action next to Save (enabled only on a saved, unchanged form) downloads `sendnews.json` in the old MODX `SendNewsV` format: `recipient_data` (every doc of `tables/elofizetok/hirlevel`, value `{ key: "" }` to keep the shape), `sender` `"diabetes.hu" <diabetes@tudomany-kiado.hu>`, `subject` (CMS field, default `diabetes.hu hírlevél`), `html_body` (modernized e-mail frame `../firecms/src/newsletter/emailTemplate.ts`), `plaintext_body`, `sending_frequency: 14`. Unsubscribe placeholder: `<?replace {} ?>` in both the HTML and the plain-text body (the old MODX plain template's `{ {} }` form is not used). The link's origin follows the CMS `VITE_PHASE` (dev site before launch).
- The site does not render newsletters, so there is no sync target for them.

### Page component (`+page.svelte`)

- **Progressive enhancement**: works without JS (native POST → action re-renders with `form` prop) and with JS (`use:enhance` swaps in the confirmation without reload). Same visual language as the home (serif display, glucose-curve motif, primary/secondary theme).
- **Subscribe/unsubscribe toggle = daisyUI radio `tabs tabs-box`**: two `<input type="radio" name="muvelet" class="tab">` (values `feliratkozas`/`leiratkozas`, `bind:group={muvelet}`) each followed by a `.tab-content` panel. The **checked radio both reveals its panel (daisyUI CSS) and carries `muvelet` on submit** — so no separate hidden `muvelet` input, and the toggle works without JS. Each panel is the **complete form for its mode** (subscribe: name + email + consent + button; unsubscribe: note + email + button), so the email lives **inside** the box. Because both panels carry a `name="email"` input, the **inactive panel's email + consent are `disabled`** (`disabled={muvelet !== '…'}`): only the active mode's email/consent submit, and a hidden `required` email can't block submission (disabled skips validation). Both email inputs `bind:value={email}` so they stay in sync and prefill either one. The **`nev` input is intentionally NOT disabled** — it's a single, non-`required` field, so leaving it enabled lets the (prefilled) name submit on **unsubscribe too** (matching the pre-tabs behavior). daisyUI's `.tab` is excluded from the global `input {border…}` FORMS rule in `app.css` (`input:not(.tab)`) so `tabs-box` styles correctly. No-JS caveat: the SSR default is `feliratkozas`, so no-JS subscribe works but switching to the (SSR-disabled) unsubscribe panel needs JS — same limitation as the old button toggle. CSS-hidden honeypot (`.hp`, off-screen); success state shows a thank-you/goodbye confirmation.
- **Auth prefill**: name + email are two-way bound (`bind:value`) to local `nev`/`email`. `email` seeds from the failed-submit echo (`form.email`) so input survives a validation error; a one-shot reactive (`prefilled` guard) fills still-empty fields from `$authUser.displayName`/`$authUser.email` once client-side Firebase auth resolves — never clobbering typed input or the echo, and it also fires if the user logs in while on the page. Fields stay editable.
- **GDPR consent text** is the wording proposed in `docs/jogi/README.md` („Űrlapszövegek”), still awaiting legal approval with the documents: it names the Tudomány Kiadó Kft., says the newsletter may contain advertising (Grt. 6. §), how to withdraw, and links `/adatkezelesi-tajekoztato#hirlevel` in a new tab (the filled-in form is kept). See [Legal pages](#legal-pages-impresszum-adatkezelesi-tajekoztato-felhasznalasi-feltetelek-and-footer). The consent error reads „A feliratkozáshoz be kell jelölnöd a hozzájárulást.”
- **Both `form?.success` branches are left-aligned**, mirroring each other class-for-class (`display text-3xl leading-tight sm:text-4xl` heading, `max-w-4xl` lead, `self-start` button — not `text-center` + `mx-auto`). The confirmation used to be centred while the form branch was left, so the H1 jumped sideways within the same band on submit. Note this is the one branch that **cannot be checked locally** — per the Netlify Forms wiring above, a dev submit relays to production.

---

## Legal pages (`/impresszum`, `/adatkezelesi-tajekoztato`, `/felhasznalasi-feltetelek`) and footer

**Files:**
- `docs/jogi/impresszum-es-jogi-nyilatkozat.md`, `docs/jogi/adatkezelesi-tajekoztato.md`, `docs/jogi/felhasznalasi-feltetelek.md` — **the texts** (drafts awaiting the publisher's and a lawyer's approval; `docs/jogi/README.md` is the compliance review and the list of open items)
- `src/lib/legal/pages.ts` — `LEGAL_PAGES` (slug, footer label, meta description) + the `LegalDoc` type; client-safe, used by the footer
- `src/lib/server/legalDocs.ts` — `getLegalDoc(slug)`: imports the three files with `?raw` and renders them with `marked` (own `Marked` instance, not the global `$lib/marked` config)
- `src/lib/components/LegalDocument.svelte` — the page: shell header, draft notice, table of contents, `article.legal-doc.prose`
- `src/routes/{impresszum,adatkezelesi-tajekoztato,felhasznalasi-feltetelek}/+page.server.ts` + `+page.svelte` — two-line routes (`setHeaders(MAGAZINE_CACHE_HEADERS)`, `getLegalDoc('…')`)
- `src/lib/components/Footer.svelte` — site footer

### Rendering (`legalDocs.ts`)

- **The Markdown files are the single source**: Vite inlines them into the server bundle at build time (`?raw`; ~33 KB `legalDocs.js` chunk, nothing in the client bundle), so an edit in `docs/jogi/` reaches the site with the next deploy. **The three `.md` files must be committed**, or the Netlify build fails on the import. Rendered once per server instance (module-level cache); the load reads no Firestore.
- **Header split** before parsing: the `# Title – diabetes.hu` line becomes the page `<h1>` (suffix dropped); a `>` blockquote containing `**Tervezet.**` (the drafters' note — „Javasolt webcím”, „lásd README”) is **never shown**; the `**Hatályos:** …` line is shown under the title.
- **Placeholders** `[KITÖLTENDŐ…]` / `[ELLENŐRIZENDŐ…]` (inline `marked` extension `legalTodo`) render as `<mark class="legal-todo">` with the bracket text, so reviewers see them in place. While the reviewer note or any placeholder remains (`draft: true`), the page shows a „Tervezet” notice with the placeholder count and sets `<meta name="robots" content="noindex">`. **Publishing = removing the note and every placeholder from the `.md` file**; the notice and `noindex` disappear by themselves.
- **Heading ids**: accents folded, leading section number dropped (`### 3.4. Felhasználói fiók…` → `#felhasznaloi-fiok-es-belepes`), so anchors survive renumbering. `/adatkezelesi-tajekoztato#a-fiok-es-az-adatok-torlese` is the data-deletion URL to give the Facebook app (README item 11) — keep that heading's wording or update the app setting.
- **Tables**: the key–value tables are written with an empty header row (`| | |`); it is dropped and the table gets `class="kv"` (bold key column). Every table is wrapped in `.table-wrap` (horizontal scroll on phones). `LegalDocument.svelte` left-aligns all cells — the magazine's global `article table` rule (`app.css`) centres every column but the first.
- A code span `diabetes.hu/…` becomes a link to that path.
- Table of contents (H2s) only from 4 headings (the impresszum has 2): a `<details>` below `lg`, a sticky right-hand column from `lg`.
- No band (individual content page, see [Page shell](#page-shell--left-rail-site-wide-2026)).

### Footer (`Footer.svelte`)

- Shell: full-bleed `bg-base-200`, content on the `max-w-7xl px-4` rail. Columns: brand („Az Alapítvány a Cukorbetegekért lapja – 1989 óta”, referenced by `Hero.svelte`), **Kiadja** (Tudomány Kiadó Kft., address, phones, `tudomany@`), **Szerkesztőség** (Alapítvány a Cukorbetegekért → `/alapitvany`, Veszprém address, `diabetes@`), Magazin links, **Jogi információk** (from `LEGAL_PAGES`). 2 / 3 columns at `sm` / `md`; one row of five only from `xl` — at `lg` (1024 px) the e-mail addresses broke inside the address columns.
- Below a divider: the health warning, the medicine-advertising warning („A kockázatokról és a mellékhatásokról…”, bold — required next to medicine ads, it was on the old diabetes.hu footer), „© {year} Tudomány Kiadó Kft. Minden jog fenntartva.” and the Simple Analytics badge.
- The publisher / editorial-office data duplicates the impresszum table in `docs/jogi/impresszum-es-jogi-nyilatkozat.md`: change both together.

---

## Dynamic Content Routes (`/[...path]`)

**Files:**
- `src/routes/[...path]/+page.svelte`
- `src/routes/[...path]/+page.server.ts`
- `src/routes/[...path]/+layout.server.ts`

### Layout Server (`+layout.server.ts`)

- **SSR** (not prerendered): one Firestore read per request (`collections/{slug}` or `docs/{encodedPath}`)
- **Collection slugs**: precomputed `collections/{slug}` (top 72 cards)
- **Article paths**: `docs/{encodedPath}`; similar articles from `doc.relatedCards` or fallback collection read
- **Cache-Control**: CDN-cached (`s-maxage=86400`)
- Tag-collection definitions and ranking live in `src/lib/modx/collections.ts` (same logic as sync worker)
- **Body HTML fixup**: `doc.content` passes through `wrapArticleTables()` (`src/lib/magazine/articleHtml.ts`) before it is returned — see below

#### Article body HTML fixups (`src/lib/magazine/articleHtml.ts`)

`wrapArticleTables(html)` wraps every outermost body `<table>` in a horizontally
scrollable box, mirroring the wrapper/table pair `NutritionTable.svelte` renders on recipe
pages. Applied **at request time**, not at sync time, so it covers every existing Firestore
document without a re-sync and lands in the SSR HTML (no hydration reflow, works with JS off).

- Emits `<div class="table-scroll[ left|right]" role="region" aria-label="…" tabindex="0">`;
  styling lives in `src/app.css` (`.table-scroll`, plus the
  `article :is(.overflow-x-auto, .table-scroll) > table` rule that strips the inner table's
  border and vertical margin).
- **Float moves, it is not copied**: a `left`/`boxleft`/`right`/`boxright` token is removed
  from the table's class and added to the wrapper as plain `left`/`right`. `boxleft`/`boxright`
  must never land on a `div` — `article :not(table).boxright` in `app.css` renders it as a blue
  daisyUI primary card.
- Regex with a depth counter, not an HTML parser: MODX bodies contain malformed markup
  (e.g. `<td><th>…</th></td>`) that a parse5/linkedom round-trip would silently "repair".
  Only outermost tables are wrapped; unbalanced tags degrade to "no wrap". Idempotent.
- **Not** done in `transform.ts`/`alapjav` on purpose: `alapjav` runs before `ellipsis`, whose
  extraction regex excludes `div`, so wrapping at sync time would change `doc.ellipsis` and the
  `doc.table` flag — i.e. rewrite the card previews.

#### Collection slugs (precomputed at sync time)

- `s-o-s`: ['diabpont', 'edukáció', '-covid-19']
- `junior`: ['+junior', '-covid-19']
- `varandossag`: ['+várandósság', '+személyes']
- `gyermekvallalas`: ['+várandósság', 'edukáció']
- `inzulinok`: ['+inzulin', 'piac', 'kezelés', '-önellenőrzés']
- `gyogyszerek`: ['+gyógyszer', 'piac', 'kezelés', '-önellenőrzés']
- `technikai-eszkozok`: ['+készülék', 'piac', 'kezelés', '-önellenőrzés', '-megelőzés']
- `receptek`: ['recept', '-táplálkozás']
- `taplalkozas`: ['+táplálkozás', '+edukáció', '-recept', '-covid-19']
- `orvos-beteg`: ['+orvosok', '+személyes', 'psziché', 'kezelés', 'edukáció', 'önellenőrzés', 'társbetegségek', 'szövődmények', '-elismerés', '-covid-19']
- `onmenedzseles`: ['önellenőrzés', '-covid-19']
- `testmozgas`: ['testmozgás', '-covid-19']
- `psziche`: ['psziché', '-covid-19']
- `muveszet`: ['művészet', '-covid-19']
- `jogi-utmutatok`: ['jog', '-covid-19']
- `idegrendszer`: ['+neuropátia', 'szövődmények', 'edukáció', '-covid-19']
- `vese`: ['vese']
- `latas`: ['retinopátia']
- `vegtagok`: ['neuropátia', 'megelőzés']
- `sziv-errendszer`: ['hypertonia', '-covid-19']
- `tarsbetegsegek`: ['társbetegségek', '-covid-19']
- `megelozes`: ['+megelőzés', '+szövődmények', '-covid-19']
- `kozosseg`: ['+közösség', '+személyes', '-egyesület', '-rendezvény', '-covid-19']
- `egyesulet`: ['+egyesület', '-covid-19']
- `esemenyek`: ['beszámoló', 'közösség', 'egyesület', '-személyes', '-rendezvény', '-covid-19']
- `rendezvenyek`: ['+rendezvény', '-covid-19']
- `gyogyitok`: ['+személyes', '#orvosok', 'szakellátás', 'elismerés', '-kezelés', '-covid-19']
- `sorstarsak`: ['+személyes', 'elismerés', '-szakellátás', '-orvosok', '-önellenőrzés', '-kezelés', '-várandósság', '-közösség', '-edukáció', '-egyesület', '-covid-19']
- `hirek`: ['hírek', 'hirek'] — the news bucket. `parent==1` rows (the `modxSiteHirek` set) are auto-tagged `hírek` by the transform; editors also hand-tag other docs and frequently omit the accent, so both spellings are accepted
- `diaeuro`: ['+diaeuro']
- `all`: [] (all documents)

**Tag Query Syntax**:
- `+tag`: Required tag (high priority)
- `#tag`: Important tag (medium priority)
- `tag`: Optional tag (low priority)
- `-tag`: Excluded tag

**Ranking Algorithm** (`rankDocByTags`): each of a document's tags that matches the query scores:
1. Required (`+tag`): 11 points (1 base + 10 bonus)
2. Important (`#tag`): 3 points (1 base + 2 bonus)
3. Optional (`tag`): 1 point (base only)
4. Excluded (`-tag`): if the document carries any excluded tag, its **base** points are zeroed — but `+`/`#` **bonus** points still apply (legacy quirk). A document is dropped only when its total rank is 0
5. Sorts by rank (descending), then `publishedon` (descending, newest first) as a tie-break
   - This is what orders all-optional-tag collections like `hirek` (`['hírek', 'hirek']`), where every match ties at rank 1
6. Returns top 72 documents (18 × 4)
   - Folders (`isfolder`) are skipped by default; **collection building** passes `includeFolders: true`, so a content-tagged folder appears in every collection one of its tags matches — **except** folders whose post-`alapjav` `content` is blank (pure containers), which the sync drops up-front via `emptyContentFolderPaths` (`scripts/lib/empty-folders.mjs`). **Card rule (overrides everything else): only `isListedDoc` docs — real tags, no redirect — are ever shown as a card**, on every surface: collections/home, related cards, the search index and `/szerzok/{slug}` (`getArticlesByAuthor` applies `isListedDoc` too, since its Firestore query can't). An untagged folder or page appears nowhere. On top of that, **an empty folder is never a card anywhere**, recipe-group folders included (a *tagged* one, e.g. `cikkek/diabetes/2206/unnepi-fogasok`, renders but is not listed): the search index skips it (`isEmptyContentFolder` in `addArticlesInBatches`, `scripts/lib/search-index.mjs`; an incremental patch also removes a stale entry), and so does `/szerzok/{slug}` (`getArticlesByAuthor` reads just the folders' `content`). Folders *with* content are articles and stay listed. The related-cards tag fallback keeps the default (no folders).

#### Individual document routes

- **Legacy section redirects first** — `LEGACY_SECTION_REDIRECTS` in `+layout.server.ts` sends the old MODX section folders (no body, no child listing) to a live page with a 308, before any Firestore read: `cikkek`, `cikkek/{diabetes,hypertonia,elet,mod,szemle}` → `/`, `cikkek/orvos` → `/orvos-beteg`, `cikkek/kereso` → `/keres` (the live MODX search form submits `cikkek/kereso?s={term}`; a non-empty `s` is passed on as `/keres?q={term}`, so the load-test iframe runs the same search and old search links keep working), `cikkek/recept` → `/receptsarok`, and the removed page `alapitvany/rolunk` → `/alapitvany` (the live MODX templates still link it; there is no such `docs/` doc, so without the entry it fell through to the search fallback). They live in code, not in `doc.redirect`, because `sync:modx` rewrites `doc.redirect` (`setReceptsarokRedirect` deletes it when no recipe target resolves) on every re-save.
- **Relative-link artifacts next, also before any Firestore read** — `isRelativeLinkArtifact(path)` (a crawler's concatenated URL such as `cikkek/diabetes/0803/cikkek/alapitvany/…`) → 307 to `/404/{path}`, which serves the bare 404 page without analytics (see [Analytics](#analytics))
- Loads `docs/{encodeDocPathId(path)}` from Firestore
- If not found: `redirect(307, '/keres?q={path}&hianyzo=/{path}')` (`+layout.server.ts`); `hianyzo` is read only by Simple Analytics' `saPathOverwriter`. An iframe request (`Sec-Fetch-Dest: iframe`) gets `redirect(307, '/404/{path}')` to the bare `src/routes/404/[...path]/+server.ts` page instead; the branch sets `Vary: Sec-Fetch-Dest` (see [Analytics](#analytics))
- **Empty `cikkek/…` doc → 307, not rendered.** "Empty" = `hasArticleBody(doc.content)` (`$lib/magazine/articleHtml` — no visible text and no img/iframe/video/table) is false **and** no recipe group (`doc.related` / `linkedModxIds`). Target: an association series folder (last segment contains `egyesulet`, e.g. `cikkek/diabetes/2002/pest-megyei-diabeteszegyesuletek`) → its first child (`getFirstChildUrl` — lowest MODX id, standing in for the unsynced `menuindex`); everything else → `/`. Hits the ~90 bare issue folders (`cikkek/diabetes/0801`) and ~20 non-recipe group folders. Not the search fallback: a path query there lists irrelevant hits. 307 so a page returns once an editor gives it a body.
- **Empty recipe-group doc (any root): the tag decides.** No body but a recipe group (`doc.related` / `linkedModxIds`) → **tagged** (`isListedDoc`): renders introtext + its recipe list via `ReceptsarokWidget` (e.g. `cikkek/diabetes/2206/unnepi-fogasok`); **untagged**: 307 to its first page (`getFirstChildUrl`), straight to the recipe when that page is a recipe article (`cikkek/diabetes/2003/receptsarok` → `/receptsarok/2021/minestrone-vagyis-olasz-zoldsegleves`), else the article (issue folders like `cikkek/diabetes/1306` → the issue's first article). Editors switch a group between the two by adding/removing its MODX tag. The old `receptsarok/{category}` MODX folders never reach this route — `/receptsarok/[category]` serves those URLs.
- **Never unpublish a MODX folder that still has published children** (e.g. to hide an empty issue page). The plugin ships every ancestor with a saved doc, but `classifyPayload` classifies ancestors too: an unpublished folder lands in `removedRows`, and removed rows are kept out of `workingById` (`sync-modx-to-firestore.mjs`, the ancestor loop). `findPath` then can't resolve the child's parent → the child has no path → `skip write: … has no path after transform`. Every later save of any article below that folder is silently dropped, including its `doc.related` / redirect refresh. The `folder` tag doesn't help here: `findPath` only appends it to the parent **in memory** (never stored in Firestore). Corpus exclusion comes from `isListedDoc`: a tagless folder is already unlisted, while a folder with real tags (e.g. `cikkek/diabetes/2004/miert-jo-taborozni`) *is* listed.
- If found and `doc.redirect` is set: `redirect(308, doc.redirect)` — magazine recipe articles point at `/receptsarok/{year}/{id}` (see [Magazine → Receptsarok redirects](#magazine--receptsarok-redirects-storage--processing))
- Otherwise: returns document; similar articles from `doc.relatedCards` (precomputed at sync) or collection fallback
- Redirected docs are excluded from collection card lists (`isListedDoc`) and the MiniSearch article index; so are empty-content folders (see above)

#### Related articles

- **Recipe link groups override everything.** When a doc's related list is a set of Receptsarok recipes (a multi-recipe "gyűjtőcikk" whose own body became several recipes, e.g. `cikkek/diabetes/1503/recept-sarok`; an editorial hub whose body lists its sibling recipes, e.g. `cikkek/hypertonia/1601/nyari-gyumolcsok`; or any article ending with a "További receptek" list), the sync writes the group's recipe keys (`{year}-{id}`) to **`doc.related`** (`scripts/lib/related-recipe-cards.mjs`, `updateDocRelatedRecipes`). `[...path]/+page.server.ts` resolves them into the `ReceptsarokWidget` ("Kapcsolódó receptek a Receptsarokban"); the tag-based "Kapcsolódó cikkek" grid is suppressed whenever a curated/derived recipe group is shown (`!rsWidgetLinked` in `+page.svelte`, plus `[...path]/+layout.server.ts` returns empty `docs` when `doc.related` is stored). Recipe siblings can't appear in the tag-based list anyway — they `redirect`, so `isListedDoc` excludes them. Detection order (`docRelatedKeys`, mirrored at runtime in `+page.server.ts`): **0. the article's own split-out dishes** (`recipe.sourceModxId == doc.id`) → 1. own `linkedModxIds` → 2. folder children → 3. a leaf's `recept` siblings, on **either** of two signals — **structural**, the two share a group folder below the issue, or **editorial**, the doc's body links that sibling's path (a round-up that never got its own folder, e.g. `cikkek/diabetes/1804/mexiko`). **Bare issue co-location is not a relationship**, so one of the two signals is required (`groupFolderOf` / `issueContainerDepth`, duplicated in `related-recipe-cards.mjs` and `magazine/firestore.ts` — keep in sync). The issue container is `cikkek/{magazin}/{lapszam}`; on the other roots the issue is one level up (`junior/{ev}`, `{ev}` may be `2021-2`), plus an optional literal `cikkek` folder — **Junior 2011–2019** files articles under `junior/{ev}/cikkek/…` (group folders one deeper, e.g. `junior/2015/cikkek/receptsarok`), **Junior from 2020** drops it, so group folders sit directly under the year (`junior/2021/nyari-taborok-2021`). Same shape on `rendezveny/{esemeny}[/cikkek]`. An article with no recipe group falls back to the tag-based related list (`relatedCards`). Uniform with recipe `relatedCards` (see [Cross-linking with Magazine](#cross-linking-with-magazine)).
- Otherwise the primary source is `doc.relatedCards` on the Firestore document (tag/path similar — patched by the sync worker — `scripts/lib/related-cards.mjs`)
- For folder-structured content, structural relations (derived by path) override tag similarity:
  1. A folder → its direct children (newest first)
  2. A leaf under a matching folder → that parent + all direct siblings
  3. Otherwise → top tag-matched cards from the doc's best-matching collection
  - Rule 1 wins for a folder that is itself a child (e.g. a year sub-folder). An empty-content folder (blank `content` after `alapjav`) is never shown as a related card — it is replaced by its children, recursively (`emptyContentFolderPaths`)
  - Only **listed** docs get or give `relatedCards`. An untagged folder (e.g. an issue folder's editorial, `cikkek/hypertonia/2202`) gets none — by design, see the card rule below.
  - The write is an `update` (NOT_FOUND skipped), never a merge `set`: a merge `set` on a doc deleted or moved earlier in the run re-created it as a path-less stub holding only `relatedCards` (23 such stubs, e.g. `docs/hirek~ceosz`, were deleted on 2026-09-27), which then rendered as a blank page. The route treats a doc without `path` as missing (→ search).
- Fallback: read matching `collections/{slug}` when relatedCards empty

### Page Component (`+page.svelte`)

- **Document Display**:
  - Shows document title, intro text, content (HTML)
  - Displays author(s), publication date, edit date (if different)
  - Shows category and tags
  - Displays featured image with caption
  - Renders author signatures/bios

- **Layout**:
  - **Article View**: `ReadingLayout` (65ch `.prose` column + `prominent` side banners) with `ContentHeader` on top — shared with the recipe page, see [Page shell](#page-shell--left-rail-site-wide-2026)
  - **Collection View**: Card grid layout
  - Side banners: `prominent` ones in the rail (≥ md); below md the first one after the article (`ReadingLayout`)

- **SEO**:
  - Dynamic meta tags based on document
  - Open Graph tags for social sharing
  - Image preloading

- **Components**:
  - `Carousel`: Only on home page (`doc.path == '/'`)
  - `BannerTop`: once per page — above the header on an article, above Nav2 on a listing (it used to render twice on articles)
  - `ArchiveNotice` (`src/lib/components/ArchiveNotice.svelte`): replaces `BannerTop` on an **archived article** — `isArchivedDoc()` in `src/lib/archiveNotice.ts`: not `isListedDoc` (no real tags), path under `cikkek/` / `junior/` / `rendezveny/`, `publishedon` more than `ARCHIVE_AGE_YEARS` (2) years ago. Such a page still renders at its URL but is listed nowhere. The notice („Archív cikk” — content may be outdated, ask your doctor) links to `/keres?q={title}` („Friss cikkek a témában”). Recent untagged pages and non-article roots (`feliratkozas`, `diaeuro-futsal/…`) keep the top banner. Decided 2026-12-06.
  - `Search`: Always shown
  - `Nav2`: Secondary navigation
  - `Cards`: For collections and related articles
  - `BannerSide`: Prominent sidebar ads on article pages

---

## Ad banners

**Files:**
- `scripts/sync-site-conf.mjs` (`npm run sync:site-conf` dry run / `sync:site-conf:apply`) — resolves `config/site` + its banner references and writes the result to `meta/stats.siteConf`; run by the FireCMS sync button (target `site-conf`)
- `src/lib/siteConfShape.js` — the stored shape (`toBanner`, `normalizeSiteConf`), shared by that script and the site; plain JS so Node scripts can import it
- `src/lib/siteConf.ts` — `getSiteConf()`: takes `siteConf` from the `meta/stats` read (`getSiteStats`), falls back to `src/lib/data/conf.json`
- `src/lib/components/BannerTop.svelte` — full-width top banner, rotates every 14 s (`{#key count}`); the index is clamped reactively because the list can change while mounted (client navigation between two pages the CDN cached before and after a sync)
- `src/lib/components/BannerSide.svelte` — 300×260 banner: the reading-layout ad rail of articles **and Receptsarok recipes** (`prominent` side banners, `.adrail max-md:hidden` in `ReadingLayout.svelte`; below md the first one, `md:hidden` — after the column on articles, after the meal planner on recipes) and the related-card grids. Rules (2026-11-27, `src/lib/bannerSlots.js`):
  - **Slots**: cards at CSS `order` 0, 1, 2…; banner k at `order` k·`ads_distance` + 1 (`bannerSlotOrder`) — equal orders keep DOM order, so banners land after the 2nd card, then every `ads_distance` cards; `bannerSlotCount(cards, distance)` slots, never past the last card.
  - **Phones (< md), `prominent` banners**: the 1st one after the column / meal planner, sized by the `gridCellWidth` action to one track of the card grids (`repeat(auto-fill, minmax(24ch, 1fr))`) and centred; banners 2…n each **once**, in page order — first the „Kapcsolódó receptek” slots (`ReceptsarokWidget` `banners` prop, every visitor), the rest in the article's „Kapcsolódó cikkek” slots for **logged-in** visitors (`Cards` `memberBanners`, client-only like the auth state). **Every one is shown**: the last banner grid of the page puts those without a slot after its last card (`placeEachOnce`; the recipe page's widget and an article without a „Kapcsolódó cikkek” grid pass `appendRest`, `memberBanners` always does).
  - **„Kapcsolódó cikkek” / listing `Cards` grid, logged-out visitors, all widths**: every side banner (not only prominent) in rotation, one per slot, repeating to the end of the shown cards (`Cards` `banners`). On an article, **on phones only**, the rotation starts (`rotationStart`) at the banner after the last one a phone has already shown above it (after the article / in „Kapcsolódó receptek” — both phone-only), so no banner appears twice in a row; ≥ md (and on listings) it starts at the first banner. With an offset `Cards` renders two copies (`max-md:hidden` from the first, `md:hidden` from the offset); `lazyVideo` loads only the visible one. It used to start with a copy of all banners, so a one-card related list got all six stacked after it.
- `src/lib/lazyVideo.js` — visibility-gated autoplay action for banner videos
- `scripts/set-banner-cache-control.mjs` — one-off `cacheControl` backfill on the Storage objects

**Data path.** FireCMS (`../firecms/src/collections/siteconfig.tsx`) stores the banners as docs in `config/site/banners/{id}` (`name`, `link`, `video` | `image`, `prominent`, `height`); the `config/site` doc lists them as references in `side_banners` and `top_banners`. `video`/`image` are full Firebase Storage download URLs (`https://firebasestorage.googleapis.com/v0/b/diabetes-hu.firebasestorage.app/o/banners%2F{rand}_{name}?alt=media&token=…`).

**How an edit goes live (no redeploy, no extra runtime read).** Same pattern as `patika` — see [FireCMS sync button](#firecms-sync-button-cms--github-actions):

1. The editor saves in FireCMS, then presses **„Bannerek és oldalbeállítások frissítése”** (on the Configuration collection and on its Banner subcollection; collection ids `config` and `banners` → target `site-conf`).
2. `cms-sync.yml` runs `sync:site-conf:apply`: 1 + n reads (`config/site` + the distinct referenced banners), then one write of `meta/stats.siteConf` (+ `siteConfGeneratedAt`) with `mergeFields`, so `siteConf` is replaced whole and the count fields other scripts merge into `meta/stats` stay. Banners are normalised by `toBanner()` (only rendered fields, `videoext`/`imageext` added; references to deleted banner docs are skipped).
3. The workflow waits 65 s (the site's 60 s per-instance caches), then purges the whole CDN; pages re-render with the new set on their next request. Typically live 2–4 minutes after the button press.

**Runtime reads: none extra.** The root `+layout.server.ts` already reads `meta/stats` for the counts (`getSiteStats`: one read, 60 s per-instance cache, inflight-coalesced); `getSiteConf()` takes `siteConf` from that same read. Do **not** resolve the banner references at request time (1 + n reads per refresh) or add a browser-side banner fetch (one extra Netlify request per page view) — both were tried and replaced because they cost continuously instead of per edit. Fallback: the `conf.json` snapshot (committed; read once per instance) when `siteConf` is missing (before the first sync) or `meta/stats` cannot be read. Build and dev rewrite that snapshot from `siteConf`.

`starts_on` / `expires_on` exist in FireCMS but are **not applied** (they never were; `toBanner` drops them).

**The browser loads banners straight from Firebase Storage, never from Netlify.** `getSiteConf()` used to copy every banner into `static/banners/{i}.{ext}`; with the MODX load-test iframe embedding every page, those videos (1.1 MB + 4.1 MB side banners) made one page view ≈ 5 MB of Netlify bandwidth and exhausted the production project's credits (`testdiabeteshu`, team `diabetes-hu`, credit-based: 20 credits/GB bandwidth, 2 credits/10k requests, 15 credits per production deploy → `503 usage_exceeded`, which also blocks its builds). The dev project `diabeteshu` (account `vhollo`) is on the legacy Starter plan with fixed limits. Both build `main` on every push. Do not reintroduce a copy into `static/`. The traffic now bills as Cloud Storage egress (bucket region `EUROPE-CENTRAL2`, no free egress tier).

**Caching.** Every object under `banners/` carries `cacheControl: public, max-age=31536000`. Safe because FireCMS uploads each file under a new random-prefixed name with its own token, so a URL's content never changes. New uploads get it from the `metadata.cacheControl` of the banner `video`/`image` fields in `siteconfig.tsx`; objects uploaded before that was set are fixed with `node scripts/set-banner-cache-control.mjs` (dry run) / `--apply` (patches only `cacheControl`; content and download token stay, so the Firestore URLs remain valid).

**Video playback (`use:lazyVideo`).** Banner videos start by themselves (muted, no user gesture) but only once on screen, and pause when scrolled out. The action sets `src` on first intersection (`IntersectionObserver`), forces `muted = true` (Svelte renders `muted` as a property, not an attribute) and calls `play()`. A video that is never visible — the `max-md:hidden` ad rail on narrow screens, the `Cards` grid below the fold, a hidden or 0×0 iframe — is never downloaded. **Never put the `autoplay` attribute back**: per the HTML spec it overrides `preload="none"`, so the browser fetched every banner video on page load, hidden ones included. Testing note: in a hidden browser tab/pane Chrome suspends rendering, so `IntersectionObserver` callbacks don't fire and `play()` rejects with "video-only background media was paused to save power" — verify in a visible tab (or force a frame with a screenshot).

---

## Authentication Logic

**Location**: `src/lib/components/Nav.svelte`

### Authentication Methods

1. **Google Sign-In**:
   - Uses Firebase `signInWithPopup` with `GoogleAuthProvider`
   - Updates `authUser` store on success

2. **Facebook Sign-In** (`facebook_login` → `signInWithFacebook`):
   - Firebase `signInWithPopup` with `FacebookAuthProvider` (scope `email`); `authUser` is set by `onAuthStateChanged`
   - Needs the Facebook provider enabled in the Firebase console (Facebook App ID + secret) and `https://<authDomain>/__/auth/handler` added as a valid OAuth redirect URI in the Facebook app
   - Popup closed/cancelled by the user is ignored; other errors reopen `mod_login` with the generic error
   - `auth/account-exists-with-different-credential` (the email already has a Google / email-code account — Firebase allows one account per email): the Facebook credential and email are kept **in memory** (`pendingFacebookCred`/`pendingFacebookEmail`), `mod_login` reopens with a `success === 'facebook-exists'` notice (with a "Belépés Google fiókkal és összekapcsolás" button → `google_login`), and after the next sign-in with the **same email** — Google popup *or* email code, both keep the page — `linkPendingFacebook` (called from `onAuthStateChanged`) runs `linkWithCredential`. A page reload drops the pending credential (by design — nothing is persisted to storage)
   - **Facebook first, then Google (Firebase behavior, not a bug):** Google is a *trusted* provider for `@gmail.com` addresses, Facebook is not. Signing in with Google to an account created with Facebook (same gmail address) makes Firebase silently **replace** the Facebook provider with Google — no error, so the client cannot link at that point. The next Facebook sign-in then hits `account-exists-with-different-credential` and goes through the linking flow above

3. **Email code sign-in (6-digit code, replaced the Firebase email link 2026-11)** — the Firebase client SDK has no email-code sign-in, so the server does it:
   - **Modal** (`Nav.svelte`, `send_code` / `verify_code` / `change_email`): email field → "Kód küldése" → code field (`inputmode="numeric"`, `autocomplete="one-time-code"`, `pattern={'[0-9]{6}'}` — write the pattern as an expression: a literal `{6}` in a Svelte attribute is evaluated and becomes `[0-9]6`) → "Belépés" → `signInWithCustomToken`. Errors show in `codeMessage` (wrong code with remaining attempts, expired, locked, rate-limited with wait time). Without a `displayName` the modal stays open and asks for the name, as before.
   - **`POST /api/auth/email-code`** `{ email }` → `sendLoginCode` (`src/lib/server/emailLoginCode.ts`): random 6-digit code; Firestore **`authCodes/{lowercased email}`** (admin SDK; covered by the owner-only `/{document=**}` rule, so clients can't read it) stores an **HMAC** of the code (keyed with `FIREBASE_ADMIN_KEY`), `expiresAt` (10 min), `attempts`, and the rate-limit counters (`lastSentAt`, `windowStart`, `sends`: **1 code / 60 s, 5 codes / hour per email** → `429 { error: 'rate_limited', retryAfter }`). Mail goes out via **nodemailer → SMTP (Amazon SES, eu-west-1)**; a send failure resets `lastSentAt`, takes back the `sends` count and answers `502`.
   - **`POST /api/auth/email-code/verify`** `{ email, code }` → `verifyLoginCode`: transaction; missing/expired → `410 expired`, ≥5 wrong attempts → `429 locked`, wrong → `400 { error: 'invalid', remaining }`. On success the code is deleted (counters kept), the user is found by email or **created with `emailVerified: true`**, and `createCustomToken(uid)` is returned. An existing user with `emailVerified: false` (e.g. created by Facebook, which does not verify addresses) is marked verified and its federated providers are **unlinked** — same protection as Firebase's own email-link sign-in against someone who registered the address elsewhere; Facebook can be linked again via the account-exists flow above. A disabled user → `403`.
   - Cost: 1 transaction (read+write) per code request and per verify — only on sign-in, never per page view.
   - **Env** (Netlify, both sites; local `.env`): `SMTP_HOST`, `SMTP_PORT` (2587 = STARTTLS; 465/2465 = implicit TLS), `SMTP_USER`, `SMTP_PASS` (the plain 44-character SES SMTP password; the MODX `smtp_pass` setting stores it base64-encoded with a `%…` suffix, so decode the part before `%`), `SMTP_FROM` (an SES-verified sender: `diabetes.hu <diabetes@tudomany-kiado.hu>`, the MODX `emailsender` address). Missing values → `500 server_error`. Netlify passes a changed env var to the function only from the next deploy on, so redeploy after editing one.
   - **Legacy links:** the `isSignInWithEmailLink` / `signInWithEmailLink` handler is kept only to complete links emailed before the switch; nothing sends links any more.

**Legal notice in the modal**: below the sign-in options (all steps before sign-in, not the name step) a small line links the [legal pages](#legal-pages-impresszum-adatkezelesi-tajekoztato-felhasznalasi-feltetelek-and-footer): „A belépéssel elfogadod a Felhasználási feltételeket. Hogyan kezeljük az adataidat: Adatkezelési tájékoztató.” (wording from `docs/jogi/README.md`, „Űrlapszövegek”). The links open a new tab, so a half-finished code sign-in stays in the modal. **Name step** (`{:else}` branch, shown only to a signed-in user without `displayName`, i.e. after an e-mail-code sign-in): below the `#name` input a hint `#name-hint` (linked via `aria-describedby`) says „Ez a név megjelenik a DiabKVÍZ ranglistáján. Becenevet is választhatsz.”, because this `displayName` is what the quiz submits and `/kviz/tabella` shows publicly. Google/Facebook users get their `displayName` from the provider and never see this step; the quiz page (`src/routes/kviz/[...id]/+page.svelte`) only displays the name read-only and has no hint yet.

### Authentication State

- **Auth State Listener**: `onAuthStateChanged` updates `authUser` store
- **User Store**: Contains `uid`, `email`, `displayName`
- **Email Store**: Separate store for email input

### Protected Features

- **Quiz Submission**: Requires authenticated user with `displayName`
- **Score Storage**: Scores stored per user ID in Firestore at `kviz/{quizId}/scores/{uid}` (subcollection under each quiz document in the actual quiz/scores table)
- **Score Display**: Shows user's scores on quiz list page

### Logout

- Signs out via `signOut(firebaseAuth)`
- Clears `authUser` store
- Quiz scores cleared on logout (via `+page.ts`)

---

## Receptsarok Routes (`/receptsarok`)

**Files:**
- `src/routes/receptsarok/+layout.server.ts`
- `src/routes/receptsarok/+page.svelte`
- `src/params/year.ts`, `src/params/category.ts` (disambiguate first segment)
- `src/routes/receptsarok/[category=category]/+page.svelte`
- `src/routes/receptsarok/[category=category]/+page.server.ts`
- `src/routes/receptsarok/[year=year]/[id]/+page.svelte`
- `src/routes/receptsarok/[year=year]/[id]/+page.server.ts`
- `src/routes/api/receptsarok/recipe/[year]/[id]/+server.ts` (subscriber-only full recipe JSON)

### Data Source

**SSR pattern**: each route reads ONE precomputed Firestore doc per request (mirrors `collections/{slug}` for magazine articles). Helpers in `src/lib/receptsarokFirestore.ts`:

| Route | Firestore doc | Shape |
|---|---|---|
| root layout (all pages) | `meta/stats` (1 read, **60s TTL-cached** in `getSiteStats`) | `{ articleCount, recipeCount, freeCount }` + `conf` (from the `siteConf` field written by `sync:site-conf`, see [Ad banners](#ad-banners)) — `articleCount` merged by the search-index builder, `recipeCount`/`freeCount` merged by `sync:rs-collections`; falls back to `collections/rs-home` while the recipe fields are missing. `getSiteStats` mirrors `getKviz`'s cache (per-instance, inflight-coalesced, serves stale on error) so uncached renders (e.g. `/kviz/tabella`) and cold instances don't re-read on every hit. **Cold-render streaming is prepared but off:** the count resolution is isolated in `resolveSiteCounts()` in `+layout.server.ts`; these counts are non-critical (only `<Search>` placeholder + `PaywallCTA` copy, ~11 consumers), so the flip is to return `counts: resolveSiteCounts()` unawaited and read it with `{#await data.counts}` — see the STREAMING note in that file. Caveat: `conf` now rides on the same `meta/stats` read, so streaming only the counts no longer takes that read off the shell's critical path. |
| `/receptsarok` layout | `collections/rs-home` (via `getReceptsarokHome`, **60s TTL-cached**) | `{ categories: Category[], totalRecipes, totalFree, freeCountsByCategory }`. Cache mirrors `getKviz`/`getSiteStats` (per-instance, inflight-coalesced, serves stale on error); shared with the root layout's count fallback. Safe to cache because both callers render pages already CDN-cached for 24h. |
| `/receptsarok/[category]` | `collections/rs-{categoryId}` | `{ cards: RecipeLayoutEntry[], count }` |
| `/receptsarok/[year]/[id]` | `recipes/{year}-{id}` (direct doc lookup) | full `Recipe`; non-free recipes go through `stripRecipeGatedFields` before serialization. **Related/similar recipes are STREAMED:** the load returns them as an unawaited `similar` promise (`{ similarRecipes, similarIsLinked }`), consumed in `+page.svelte` with `{#await data.similar}` + a card-grid skeleton, so a cold render paints the recipe (the critical, awaited part) immediately and the recommendations — the slowest part, incl. the title-similarity search — fill in afterwards. On resolve failure the `{:catch}` shows nothing (recommendations are non-critical). |
| `/keres` layout | — | zero reads; teasers come from the search index `recipeTeaser` stored field (deprecated `rs-teasers-*` shards still written as rollback) |
| `/api/receptsarok/recipe/[year]/[id]` | `recipes/{year}-{id}` (1 read, subscriber-auth) | full recipe — fresh after every sync without redeploy; bundled `recipes.json` only as fallback |
| `/api/receptsarok/recipes` | Storage `receptsarok/catalog.json.gz` (subscriber-auth) | slim `RecipeLayoutEntry[]` catalog (~190 KB gz vs the old ~4 MB full dump); built by `sync:rs-collections`; bundled-JSON slim fallback. The endpoint **`gunzipSync`s the object and returns plain JSON** — it must NOT forward the raw gzip bytes with a manual `Content-Encoding: gzip` header (see below) |

Source data — Firestore `recipes/{year}-{id}` (one doc per recipe, keyed by `recipeSlug()` from `receptsarok.ts`) + `categories/{id}` collection — is **uploaded by `npm run sync:recipes:apply`** from `src/lib/data/recipes.json`. The aggregate UI docs above are then computed and written by `npm run sync:rs-collections:apply`.

**Unpublished recipe → 404, or 308 with `redirectTo`.** `getReceptsarokRecipe` returns `{ ok: false }` for `published: false`, and the detail route answers 404. When the unpublished recipe also carries **`redirectTo: "{year}-{id}"`** (the key of the recipe that replaces it), the result is `{ ok: false, redirect }` and `/receptsarok/[year]/[id]/+page.server.ts` answers **308** to that recipe — no extra read, the field rides on the doc the route already loads. Use it when a duplicate is unpublished after its URL was live (first case 2026-12-18: `2026-voroskaposzta-kremleves`, created by the sync from MODX doc 4569, a copy of doc 4349 → `2025-voroskaposzta-kremleves`). Set it in `recipes.json` and on `recipes/{key}` (merge write). Dedupe (`recipes:dedupe:internal:apply-local`) does not set it.

Fallbacks: if any aggregate doc is missing, the helpers fall back to `getRecipes()` / `getPatika()` (which themselves read JSON in production, Firestore in dev/build) so the site keeps working during transition.

Types and constants defined in `src/lib/receptsarok.ts`.

**Image schema (consolidated 2026-06)**: recipes carry ONE image field — `img: { src, pos, ext, alt?, caption? }` — the same card shape as MODX article `doc.img`, extended with optional hero metadata (`alt` only when it differs from the title; `caption` from booklet „Fotó: …” lines). The legacy `image` hero field is gone from `recipes.json`, Firestore, teasers, and `SubRecipe` (sub-recipes use `img` too). `recipeCardImg()` in `receptsarok.ts` is the canonical accessor (still folds legacy `image` from un-migrated data); the one-time migration lives in `scripts/migrate-recipe-image-to-img.mjs`. `recipeImageAlt(img, title)` (same file) builds every recipe `<img alt>`: dish name (`img.alt` when it differs from the title, else the title) + the credit line in parentheses — `Gyümölcsös, kókuszos muffin (Kép: AI)` — so the credit shown in the `<figcaption>` also reaches screen readers and image search; a caption that only repeats the title is not appended. Used by the detail page hero and sub-recipe figures and by `RecipeCard.svelte`; `CardV`/`CardH` keep `alt=""` (decorative, the card title carries the text).

**recipes.json format**: written by `stringifyRecipesJson()` (`src/lib/recipesJsonFormat.js`) — one minified recipe per line (~35% smaller than pretty-printed, still line-diffable). Every script that writes `recipes.json` must use this helper.

**Ingredient punctuation**: booklet lists end each item with `,` (last with `.`), and the detail page appends its own separator — so a stray trailing comma renders as `…,,`. Both parsers (`src/lib/modxToRsParser.js`, `scripts/lib/modx-to-rs-parser.mjs`) strip it at parse time, but the **create-only** pipeline (see below) never re-parses existing recipes, so older imports kept the comma. `scripts/lib/normalize-ingredient-punctuation.mjs` is the shared funnel that cleans `ingredientNames` + `ingredientGroups[].items[].text`/`.name` (incl. sub-recipes); `sync:recipes(:apply)` runs it on every upload (rewriting `recipes.json` when it changes) so Firestore never receives trailing list punctuation.

**Parenthesized ingredient lists**: an ingredient paragraph is split into items on `, ` only **outside parentheses** (`splitIngredientListByComma` in `src/lib/ingredientNameParts.js`, shared by both parsers), so `300 g savanyú gyümölcs (pl. eper, áfonya, málna)` stays one display item in `ingredientGroups`. `ingredientNames` is derived through `ingredientSearchNames` (same module; also used by `receptsarokDedupePipeline.js`): a `(pl. a, b vagy c)` / `(például …)` example list becomes the base name plus each example (`savanyú gyümölcs`, `eper`, `áfonya`, `málna`); any other parenthesis is kept in the name as is. Recipes imported before this fix held items split inside parentheses (`… (pl. eper` / `áfonya` / `málna)`); all 44 such recipes in `recipes.json` were merged back and written to Firestore on 2026-12-08.

**Dev startup reads**: `getRecipes()` in dev/build first checks `meta/recipesUpload.revision` against the local `src/lib/data/.recipes-rev.json` sidecar (gitignored) — when they match and the gitignored `src/lib/data/.recipes-cache.json` exists, that cache is used (1 read instead of ~1 per recipe). Otherwise it scans the full `recipes` collection and writes the result to **`.recipes-cache.json` + the sidecar — never to the tracked `recipes.json`** (dev-server rewrites of `recipes.json` used to get committed alongside code and conflict with the sync bot's `recipes.json` commits). Only the **Netlify build** (`building && process.env.NETLIFY === 'true'`) writes the scan into `recipes.json`, so the SSR lambda bundles fresh data; that checkout is never committed back. Consequence: a local `recipes.json` edit is **not** visible in dev until `sync:recipes:apply` pushes it (new revision → rescan). Deleting `.recipes-cache.json` only forces a fresh Firestore scan; it does not load `recipes.json`.

**Who bumps the revision**: `sync:recipes:apply` (from its upload hashes) and, since 2026-11-28, `sync:modx*` whenever it wrote any recipe — created, re-derived from a re-saved source doc (e.g. a new pageimage), `free`, `relatedCards`, `authorSlug` (`bumpRecipesRevision` in `scripts/lib/recipes-revision.mjs`; only `revision`/`revisedAt`/`revisedBy` change, the upload `hashes` stay). Before that, those merge-writes left it alone, so a dev server kept its old `.recipes-cache.json` (2026-11-03) and showed e.g. a deleted image URL on a „Kapcsolódó receptek” card. A **running** dev server still memoizes the list per process: restart it after a sync. To force a rescan by hand, delete the two gitignored files `src/lib/data/.recipes-cache.json` and `.recipes-rev.json`.

**Pipeline artifacts** (dedupe audits, category patterns, review files, MODX dump `data.json`) live in `scripts/data/` — NOT `src/lib/data/`, which is bundled into the SSR lambda and holds runtime data only (`recipes.json`, `categories.json`, `conf.json`, `kviz.json`, `patika.json`, `receptsarok-redirects.json`).

### Recipe data pipeline (`recipes.json`) — create-only

`src/lib/data/recipes.json` is the source of truth for Receptsarok recipes (uploaded to Firestore by `sync:recipes:apply`). It is built by the dedupe pipeline (`npm run recipes:dedupe:manual*` → `src/lib/receptsarokDedupePipeline.js`), which reads MODX docs from **`scripts/data/data.json`** (a curated raw-content dump — a *subset*, not the full corpus) and calls `buildRecipesFromModxDoc()` (`src/lib/modxToRsParser.js`). ⚠️ This is no longer the *only* writer: `sync:modx*` also creates single-recipe entries live (see [No existing match → sync-create](#no-existing-match--sync-create-new-recipe)) and appends them straight to `recipes.json` — the create-only pipeline never deletes existing recipes, so the two coexist, but sync-created recipes are **not** in `scripts/data/data.json`. That splitter turns a single multi-recipe **collection** article ("gyűjtőcikk", several `<h2>` dishes) into one recipe per dish, attaching the image that sits just before each dish's heading — MODX `[[nagyito]]` snippets are rendered to `<img>` by `modx/transform.ts` _before_ parsing, the dish whose heading follows an image gets it, and the first dish inherits the doc's page image. An `<h2>` *article section* holding ≥2 complete dishes under their own `<h3>`/`<h4>` headings (table + ingredients + steps each) is split per dish, and the section's lead text stays out of them (`parseNestedDishes` in `deriveSubRecipes`, mirrored in `scripts/lib/modx-to-rs-parser.mjs`); e.g. `cikkek/diabetes/1603/nyari-husitok` → 3 ice creams + 5 drinks, which before 2026-11 became two recipes named after the `<h2>` sections. On the 529-doc `data.json` corpus only that doc changes.

**Candidate selection:** the pipeline processes docs with **exactly one tag `recept`** (`hasReceptTag`), **plus** *recipe-collection articles* — multi-tag docs that carry `recept` and whose body splits into ≥2 standalone recipes (e.g. `kozeleg-az-eperszezon`, `enni-jo`). Collection articles skip title-redirect matching and go straight to the create/split path. To bring corpus articles that are not in the dump into scope, fetch them with **`node scripts/import-collection-articles-to-dump.mjs`** (reads raw rows + TVs from MODX MySQL, canonical path from Firestore, appends `data.json` entries), then run `recipes:dedupe:manual:create-local`.

**Author** per dish comes from `deriveAuthor` (`modxToRsParser.js`), in priority order (`src/lib/modxAuthor.js`): `szerzo` TV → a **per-recipe `<h3>X receptje</h3>` byline** (`extractReceptjeAuthor` — the recipe's own author, e.g. `barackos-buborek` where the `alairas` "Béki János" is the *journalist* and each recipe says "Horváth Ferenc receptje") → the `<p class="alairas">Név<span>URL</span></p>` footer byline (`extractAlairasAuthor` — name before the `<span>`, trailing "Fotó: …" photo credit and a trailing „receptje” stripped; 2018 single-recipe articles sign `<p class="alairas">X receptje</p>`, which used to become the author verbatim) → description. A `(N darab/szelet/adag)` count in a dish heading is moved to `servings` (`extractTitleServings`), not kept in the title. A non-step line some imports leak into a dish's instruction flow — a nutrition summary, shorthand (`E.: N kcal Sz.: … Fehérje: … Zsír: …`, 2008 `enni-jo`) or prose (`Energia- és tápanyagtartalom 1 szeletben: energia: 122 kcal (510 kJ), …`, 2014 junior `otletek-zsurokra-bulikra`); a per-piece disclaimer (`A feltüntetett értékek … vonatkoznak.`); or a leaked ingredients header (`Hozzávalók N …hoz:`, whose items already live in `ingredientGroups`) — is dropped from derived `instructions` (`isNonStepLine` in `deriveInstructions`), not kept as a step — the values belong in the nutrition fields, which are set manually for those sets (carbs are the usual mis-parse; `kJ` is not stored — only `kcal`). The `nutritionTables` label defaults to `DEFAULT_NUTRITION_LABEL` (`1 adag energia- és tápanyagtartalma:`, accented); per-dish it is rewritten to the real basis (`1 darab`/`1 szelet`/`1 adag`). Backfill (`recipes:backfill-content`) rewrites only `img`+`instructions`, never `author`/nutrition/`servings`, so those manual fixes survive a re-parse. A photographer credit in the `alairas` (`<br>Fotó: …`) becomes the recipe image's `img.caption` (`extractPhotoCredit` → `applyPhotoCredit`); it only resolves once the image exists, so it flows in via `recipes:backfill-content` (which renders `[[nagyito]]` before parsing), not the raw-content `create-local` pass. On collection dishes the description fallback is **skipped** (`allowDescription:false`) since it holds an intro/quote, not the author. Unresolvable predicted categories go to `scripts/data/receptsarok-uncategorized-review.json`; add manual overrides to **`scripts/data/magazin-recipe-category-review.json`** (`{entries:[{year,id,category}]}`). Recurring/republished collections (same dishes across years/publications) are excluded from the import to avoid near-duplicates.

**Create-only caveat (important):** the pipeline parses a doc **only if its `{year}-{id}` key is not already in `recipes.json`** (`if (!recipeByKey.has(key))`) — existing recipes are kept verbatim and never re-parsed. The MODX→Firestore sync (`sync:modx`) also does **not** rebuild recipe content; it only updates `free` flags + redirects and reads `recipes.json` read-only. **So re-saving a MODX recipe doc, or changing the parser, does not update recipes that already exist** — they need a one-time backfill.

**Dedupe winner tie-break** (`chooseWinner`/`compareRecipeCandidates` in `src/lib/receptsarokDedupeShared.js`; used by the pipeline, `scripts/dedupe-receptsarok-internal.mjs`, and sync redirect matching): 1) **real author** — author ≠ the generic "Receptsarok" placeholder (`hasRealAuthor()`; RS booklet copies name the actual author, MODX imports don't) → 2) has video → 3) more nutrition values → 4) more recent year → 5) lexical `{year}-{id}`. `dedupe-receptsarok-internal.mjs --apply-local` unpublishes losers and sets `free: true` on the winner when it unpublishes a free loser, so dedupe never paywalls a previously free recipe. Related year rule: MODX paths never contain four-digit calendar years — a segment like `/2001/` is issue code YYMM (year 2020, issue 1; `parseIssueCodeYear` in both parser copies).

| Command | Script | When to use |
|---|---|---|
| `npm run recipes:dedupe:manual*` | `scripts/manual-receptsarok-dedupe.js` | Build/extend `recipes.json` from MODX docs (create-only; `--create-local` / `--apply-local` variants). |
| `npm run recipes:dedupe:internal` | `scripts/dedupe-receptsarok-internal.mjs` | **Dry run** — cluster published recipes by normalized title, pick a winner per cluster (`chooseWinner`), write audit to `scripts/data/receptsarok-internal-dedupe-audit.json`. |
| `npm run recipes:dedupe:internal:apply-local` | `… --apply-local` | Set `published: false` on losers in `recipes.json`; winner inherits `free: true` when a free loser is unpublished. Then `sync:recipes:apply` + `sync:rs-collections:apply`. |
| `npm run recipes:dedupe:validate` | `scripts/validate-recipe-dedupe-v2.mjs` | Regression asserts for tie-break order (author/video/nutrition/year), YYMM path-year parsing, parser entity handling. Run after touching parser or dedupe logic. |
| `npm run recipes:backfill-content` | `scripts/backfill-collection-recipe-content.mjs` | **Dry run** — re-derive `image`/`img` + `instructions` for every recipe whose source doc was split into multiple recipes, from live MODX + the same `nagyito` transform the sync uses; plus (all source docs) re-derive `linkedModxIds` from "További receptek" link lists and trim instruction lines leaked from those blocks. Prints what would change. |
| `npm run recipes:backfill-content:apply` | `… --apply` | Write changes to `recipes.json`; then run `npm run sync:recipes:apply` to push to Firestore. Curated fields (id, year, category, free) are left untouched. |
| `npm run recipes:backfill-related` | `scripts/backfill-recipe-related-cards.mjs` | **Dry run** — recompute every recipe's `relatedCards` (curated link-group keys `{year}-{id}`) from its own `linkedModxIds` (`scripts/lib/related-recipe-cards.mjs`). Prints what would change. |
| `npm run recipes:backfill-related:apply` | `… --apply` | Write `relatedCards` to `recipes.json` (local-only); then `npm run sync:recipes:apply` to push. Also recomputed automatically every `sync:modx*`. |
| `npm run recipes:backfill-author-slugs` | `scripts/backfill-recipe-author-slugs.mjs` | **Dry run** — recompute every recipe's `authorSlug` from its `author` against `collections/authors` (1 read; fallback `scripts/data/authors.json`). See [Recipe ↔ author link](#authors-authors-collection-szerzok). |
| `npm run recipes:backfill-author-slugs:apply` | `… --apply` | Write `authorSlug` to `recipes.json` (local-only); then `npm run sync:recipes:apply`. Also recomputed automatically every `sync:modx*`. |

### Dedupe & sync process (recipes)

The end-to-end order when recipe data changes (parser fix, new MODX docs, manual edits):

1. **Edit/regenerate `recipes.json`** — `recipes:dedupe:manual*` for new docs, `recipes:backfill-content:apply` after parser fixes, or targeted manual edits. `recipes.json` is canonical; never edit Firestore `recipes/*` directly.
2. **`recipes:dedupe:internal` (dry run), then `:apply-local`** if duplicates appeared — unpublishes same-title losers, propagates `free` to winners. Losers stay in `recipes.json`/Firestore with `published: false` (doc ids are stable; nothing is deleted), they just drop out of the UI and search index. Same title is not always the same dish: a cluster is same normalized title **and** same dish — within a title group recipes are joined (connected components) only when they share ≥ half of their ingredient names (`isSameDish` in `scripts/lib/recipe-ingredient-overlap.mjs`, shared with the update sync's same-dish guard; an empty ingredient list never separates). The log line reports `sameTitleDifferentDish` groups kept apart (2026-12-07: Joghurttorta, Töltött paprika, Kakaóscsiga). Before that the title alone decided; on 2026-12-07 the 47 recipes it had hidden although they differ from every same-titled published recipe were republished (mostly old Nagy Margit / Kilián Imréné / Tajti Éva recipes, plus `2025-toltott-paprika`, the target of doc 4307), and the new rule then unpublished the two real same-author duplicates among them (2015-sult-hal-zoldsegesen, 2009-toltott-cukkini). **⚠ Dedupe can introduce/promote winner entries that lack backfilled fields** (e.g. `linkedModxIds` set on the loser key only) — so re-run `recipes:backfill-content` (dry) after dedupe and apply if it reports changes, *before* syncing.
3. **`npm run sync:recipes:apply`** — **diff-based**: compares per-recipe content hashes against `meta/recipesUpload` and writes only new/changed docs; orphans (vanished `{year}-{id}` keys) are derived from the hash map without a collection scan. A no-change run costs 1 read + 0 writes. Stamps a `revision` the dev server uses to skip its startup scan. Rebuilds the projection snapshot + search index (`--reindex` is in the npm script). **`--force`** rewrites everything and re-scans for orphans — needed after manual Firestore `recipes/*` edits, which the hash map cannot see.
4. **`npm run sync:rs-collections:apply`** — reads `recipes.json` + `categories.json` **locally** (pass `--from-firestore` to read the collections instead), rebuilds `collections/rs-home`, `rs-{category}`, `rs-teasers-*`, merges `{ recipeCount, freeCount }` into `meta/stats` (root layout counts), and uploads the slim meal-planner catalog to Storage `receptsarok/catalog.json.gz`. Unchanged docs are skipped via hashes in `meta/rsCollections` (no-op run = 1 read). Required after any `free`/`published`/category change.
5. **Restart the dev server** — `getRecipes()` is memoized per process with a stable cache key; a running dev server keeps serving the pre-change recipe list indefinitely.

### Magazine → Receptsarok redirects (storage & processing)

Old magazine recipe articles (`recept` tag, or legacy MODX paths `receptsarok/{category}/{slug}`) redirect to canonical Receptsarok recipe pages instead of rendering duplicate magazine content.

#### Where redirects are stored

| Layer | Location | Role |
|---|---|---|
| **Manifest (git)** | `src/lib/data/receptsarok-redirects.json` | Version-controlled source of truth for static mappings. Shape: `{ generatedAt, sourceDocs, sourceRecipes, entries: [{ modxContentId, path, year, id }] }`. Each entry resolves to `/receptsarok/{year}/{id}`. |
| **Firestore (runtime)** | `docs/{encodeDocPathId(path)}` → field `redirect` | What the live site reads — full path string, e.g. `/receptsarok/2013/makos-es-dios-bejgli`. Written by `npm run sync:modx*`. |
| **In-memory (sync only)** | `ReceptsarokRedirectMaps` in `src/lib/modx/transform.ts` | `byContentId` + `byPath` maps built from the manifest at the start of each sync run; dynamic matches are registered in-memory and appended to the manifest before the run ends. |

There is no Netlify `_redirects` or `netlify.toml` rule for these — SvelteKit SSR performs the redirect. (The generated `_redirects` holds only the relative-link crawler rules, see [Analytics](#analytics).)

**Firestore `docs` gotcha**: the site reads `docs/{encodedPath}` (`~`-separated path). Some legacy docs also exist keyed by numeric MODX id — updating those does nothing for the live site.

#### Sync-time processing

**Files:**
- `scripts/sync-modx-to-firestore.mjs` — orchestration
- `scripts/lib/receptsarok-redirects-manifest.mjs` — `loadRedirectsManifest`, `mergeRedirectEntries`, `appendRedirectsManifest`, `registerRedirectEntries`
- `scripts/lib/receptsarok-redirect-match.mjs` — `resolveReceptsarokRedirect` (manifest → sticky Firestore fallback → `matchReceptsarokRedirectTarget`). Author gate (`isDocAuthorCompatible`): the article's credit — first `szerzo` TV, else a description of the form „X receptje” (other descriptions are section labels) — must contain or be contained in `recipe.author`; an empty side never blocks. The title-score match applies it on top of the older raw-description check (`isDescriptionAuthorCompatible`, which also narrows section-labelled articles like „Receptsarok – Indiából” to recipes credited the same way); the slug-only fallbacks (`alias-id`, `alias-year`) apply it alone — before 2026-12-07 they had no author gate, so `joghurttorta` / `toltott-paprika` articles landed on other authors' recipes. Checked against all 528 redirecting docs: 520 unchanged; the rest either now match their live target or get no match instead of another author's recipe (static manifest entries keep existing docs as they are).
- `scripts/lib/receptsarok-modx-free-sync.mjs` — `applyModxLinkedRecipeFreeFlags` sets `free: true` on redirect targets and `sourceModxId` **only on an unclaimed recipe**; an existing claim is kept (logged when another doc also links it), because overwriting it let a fuzzy redirect take over another article's recipe.
- `scripts/lib/receptsarok-redirect-match.mjs` — `matchReceptsarokRedirectTarget`, `resolveReceptsarokRedirect`
- `src/lib/modx/transform.ts` — `loadReceptsarokRedirectMaps`, `setReceptsarokRedirect`

**Per changed MODX row** (during `sync:modx` / `sync:modx:payload` / `sync:modx:full`):

1. Load manifest → `redirectMaps` (`byContentId`, `byPath`).
2. Batch-read existing `doc.redirect` from Firestore for changed rows that lack a cached redirect (`loadExistingRedirectsForChanged`).
3. **`resolveReceptsarokRedirect`** picks the target in this order (first hit wins):
   - Static manifest entry by `modxContentId`
   - Static manifest entry by normalized article `path`
   - Existing Firestore / in-run cached redirect (fallback)
   - **Dynamic match** against published recipes in `recipes.json` — only when none of the above apply

   > **The Firestore fallback is sticky — a wrong redirect never self-heals.** It is part of `staticTarget` (`receptsarok-redirect-match.mjs`), so it beats the dynamic match on *every* later run. The classic way to get one: **duplicating a recipe article in MODX** — the copy is synced while it still carries the source's title/alias, gets the source's redirect written to its own `docs/{encodedPath}`, and keeps it after you retitle and re-slug it. Re-saving in MODX cannot fix this. Fix = add the correct **manifest** entry (`byContentId` wins over the fallback) + `npm run sync:modx:refresh-redirects:apply`, then set the target recipe free (`applyModxLinkedRecipeFreeFlags`) and re-run `sync:rs-collections:apply`.

4. **`setReceptsarokRedirect`** sets or clears `doc.redirect` on the processed document.
5. Upsert processed doc to `docs/{encodeDocPathId(path)}`.
6. New dynamic matches → **`appendRedirectsManifest`** (merged by `modxContentId`; GitHub Actions may commit the updated file).
7. Any resolved redirect (static or dynamic) → target recipe **`free: true`** in `recipes.json` + Firestore (`applyModxLinkedRecipeFreeFlags`); when any recipe updated, **`sync:rs-collections:apply`** runs (unless `--skip-rs-collections`).

#### Dynamic matching

Eligible docs (`isMagazineRecipeDoc` in `receptsarok-redirect-match.mjs`):

- Exactly one tag: `recept`, **or**
- Legacy MODX path `receptsarok/{category}/{slug}` (no year segment)

**Match order** (`matchReceptsarokRedirectTarget` — same rules as `recipes:dedupe:manual`):

1. Legacy path alias — slug under `receptsarok/…` matched to recipe `id` (`chooseWinner` / `pickRedirectTarget`)
2. Title scoring (min 60) + author compatibility + alias-id bonus; winner picked with dedupe tie-break. `titleMatchScore` (`receptsarokDedupeShared.js`) is **word-boundary aware**: a title containing another scores 80 only when the shorter is a run of *whole words* (`containsWordRun`) — so „Sült csirke“ does **not** match „Sült csirkemellcsíkok…“ (`csirke` ≠ the word `csirkemellcsíkok`), which would otherwise redirect a distinct dish to the wrong recipe (and block its sync-create).
3. Alias-only match on recipe `id`
4. Exact `{year from path YYMM}/{alias}` key in catalogue

**Dedupe tie-break** (shared with recipe dedupe): real author → video → nutrition count → more recent year → lexical `{year}-{id}`.

#### No existing match → sync-create (new recipe)

When an eligible doc has **no** match in `recipes.json`, `sync:modx*` builds a **new** Receptsarok recipe from it (`scripts/lib/receptsarok-modx-create-sync.mjs`, wired into `processRow`) — the sync is no longer create-blind for single recipes:

- **Intro**: the doc's MODX `introtext` (the article lead) is copied to `recipe.introtext` (trimmed; omitted when empty or when it is only a one-sentence byline such as „Kard Éva receptje”, as on the `1906/receptsarok` articles — the author line already shows it) and rendered under the title on `/receptsarok/[year]/[id]` (not paywall-gated). Single-recipe docs only — collection splits don't get it (the lead introduces the whole set). Existing recipes pick it up on their next MODX re-save via the update path below.
- **Body** via `buildRecipeFromModxDoc`; **author** via `deriveSyncRecipeAuthor` (`szerzo` TV → `<p class="alairas">` name → description *only when it says "receptje"* → `''`) — intentionally simpler than the pipeline's `deriveAuthor` (no `<h3>X receptje</h3>` step).
- **Category-gated.** Resolved (`magazin-recipe-category-review.json` override wins over `predictRecipeCategory`) → write `recipes/{year}-{id}` + append `recipes.json` + set `doc.redirect` = `/receptsarok/{year}/{id}` (same dynamic-entry → manifest path as a match) + rebuild `collections/rs-*` (the shared `sync:rs-collections:apply` spawn, also used by free-flag changes) + purge `/receptsarok`, `/keres`, the detail URL.
  - **Predictor** = `src/lib/receptsarokCategoryPredictor.js` (the only copy; `scripts/lib/receptsarok-category-predictor.mjs` re-exports it for `recipes:category:patterns|eval` and `recipes:dedupe:validate`). Order: source-path proof → `töltött` rule → title proof (`TITLE_CATEGORY_PROOF`: `leves`, `rakott`, dessert-only nouns such as `fagyi`/`sütemény`/`keksz` — not `torta`/`muffin`/`piskóta`/`puding`, which also name savoury dishes) → meat/fish/greens ingredient proof → log-odds model from `scripts/data/receptsarok-category-patterns.json` plus keyword boosts (sweeteners/vanília/kakaó in ingredients boost the sweets category). Check a change with `npm run recipes:category:eval` and `recipes:dedupe:validate`. Rebuilding the patterns file from today's `recipes.json` lowered accuracy (1383 → 1345 correct, 2026-10-31), so it was not regenerated.
- **Unresolved category** → the doc is queued into `magazin-recipe-category-review.json` (`{year,id,title,category:""}`), which the GitHub Action commits + pushes; **no recipe/redirect yet**. Fill in `category`, re-save the article in MODX → the manual override resolves on the next sync and the recipe is created.
- **Scope: single `recept` docs only.** Multi-recipe collection "gyűjtőcikkek" (≥2 dishes) stay with the offline create-only pipeline.
- **Self-heal.** Create normally short-circuits when a redirect already exists, but it still fires when the redirect points at the **doc's own slug** and that recipe is **missing from `recipes.json`** — i.e. the recipe reached Firestore but its `recipes.json` commit was lost to a concurrent-sync push race. Re-saving then re-creates it so the source of truth converges. (The concurrency-safe push prevents new losses; this recovers already-orphaned recipes.)

#### Existing-recipe update on re-save

When an eligible doc **matches an existing** recipe (redirect already resolves to `/receptsarok/{year}/{id}`), `sync:modx*` now re-derives the recipe from the doc and **patches the changed MODX-authoritative fields** into `recipes/{year}-{id}` + `recipes.json` (`scripts/lib/receptsarok-modx-update-sync.mjs`, wired into `processRow` as the `else` of sync-create). This closes the old create-only gap: adding a **pageimage** (or editing any body field) in MODX now flows to the live recipe on the next incremental/payload sync — no manual `recipes:backfill-content` needed for single recipes. Motivating case: `receptsarok/2015/citromos-barackos-turotorta` (doc 4438) had `img: null`; saving a pageImage in MODX now sets `recipe.img`.

- **Authoritative fields** (`MODX_AUTHORITATIVE_RECIPE_FIELDS`): `title`, `introtext`, `author`, `servings`, the flat macros (`energy`/`protein`/`fat`/`saturatedFat`/`carbs`/`fiber`), `nutritionTables`, `ingredientGroups`, `ingredientNames`, `searchTerms`, `instructions`, `img`, `subRecipes`, `hasSubRecipes`, `video`, `linkedModxIds`. Only fields that actually differ are written (order-independent deep compare; `null`≡absent so there's no null↔missing churn); a MODX-cleared field is deleted via `FieldValue.delete()`. `updatedAt` is refreshed only alongside a real content change.
- **Preserved (never overwritten)**: the key (`id`/`year`), `category` (predicted/curated + fixed via the review map, not a MODX field), `free`/`published` (set by free-sync / dedupe), `createdAt`, `sourceModxId`. Author follows `deriveSyncRecipeAuthor` (same as create) so a re-derive can't drift.
- **Guards.** Skipped for freshly-created recipes (handled by sync-create above), **collection-split source docs** (>1 recipe from one doc — left to the manual [`recipes:backfill-content`](#magazine-content-sync-modx--firestore) flow), and recipes **another** MODX doc authored (`sourceModxId` set to a different id — a fuzzy title-match redirect must not clobber someone else's recipe; an unset `sourceModxId` is adoptable by the matching doc). **Same-dish guard** (`sharedIngredientRatio` / `MIN_SHARED_INGREDIENT_RATIO` = 0.5, `scripts/lib/recipe-ingredient-overlap.mjs`, also used by `recipes:dedupe:internal`): the patch is skipped with a `receptsarok update skipped: … probably a different recipe` warning when the re-derived and the stored recipe share under half of their ingredient names (relative to the shorter list; an empty list never blocks) — a redirect to a same-named recipe of another author otherwise overwrote its instructions and image (2024-joghurttorta ← doc 4156, 2009-toltott-paprika ← doc 2447, fixed 2026-12-07). The warning means the article's redirect is wrong: give it its own recipe + manifest entry. Idempotent: re-running with identical content produces no write.
- A patch rebuilds `collections/rs-*` too (its card/teaser fields — title, img, macros — can change), via the same `sync:rs-collections:apply` spawn used by free/create.

#### Runtime request handling

- **`src/routes/[...path]/+layout.server.ts`**: `doc.redirect` → HTTP 308 to Receptsarok URL; missing doc → 307 to `/keres?q={path}&hianyzo=/{path}` (iframe requests: 307 to `/404/{path}`)
- **`src/routes/[...path]/+page.server.ts`**: skips `ReceptsarokWidget` when `doc.redirect` is set
- **Excluded from listings**: `isListedDoc()` (`src/lib/modx/collections.ts`) and article MiniSearch indexing (`scripts/lib/search-index.mjs`) skip docs with `redirect`
- **Untagged but still rendered** (not `isListedDoc`, no redirect): article pages older than two years show `ArchiveNotice` instead of the top banner — see `isArchivedDoc()` in `src/lib/archiveNotice.ts`

#### Pitfalls & maintenance

- Manifest `year` differing from the article path's YYMM issue year is **normal** — the redirect targets the canonical/booklet copy.
- **Broken redirect**: manifest `{year}-{id}` missing from `recipes.json` → user lands on a 404; fix the manifest entry or restore the recipe, then re-sync.
- **After changing a recipe's `year`**: update `recipes.json`, check `receptsarok-redirects.json`, re-run `sync:recipes:apply`, then `sync:modx` so `doc.redirect` on the path-encoded Firestore doc is refreshed.
- **Static manifest entries always win** over dynamic re-matching — edit the manifest to override a bad automatic match.
- **`scripts/fix-modx-recipe-years.mjs`** can batch-update manifest `year` fields when issue-code years were misinterpreted.

### Paywall / Freemium Model

- **Free recipes**: Firestore `recipes` documents with **`free: true`** are free (full content visible); the app uses `isRecipeFree()` in `src/lib/receptsarok.ts` (`recipe.free === true` only). Sample-year recipes must set this flag in data (e.g. all 2025 booklet recipes ship with `free: true` in `recipes.json` / Firestore).
- **Other years**: Nutrition teaser visible to all, ingredients + instructions gated
- **Subscription status**: Stored in Firestore `users/{uid}.subscription.receptsarok`
- **Client-side gating**: `hasReceptsarokAccess` derived store in `authStore.ts`
- **Dev mode** (`vite dev`): any signed-in user is treated as a subscriber for UI and for `requireReceptsarokSubscriber` (after valid ID token); production behavior unchanged
- **Free trial period**: when the env var **`PUBLIC_RECEPTSAROK_TRIAL`** is `'true'`/`'1'` (set in Netlify), any signed-in user gets full access in production too — same code path as dev mode. Helper: `isReceptsarokTrialActive()` in `src/lib/receptsarokAccess.ts`, honored by `hasReceptsarokAccess` (client) and `requireReceptsarokSubscriber` (server). `PaywallCTA.svelte` (all three contexts: recipe page, `RecipeFilters`, `MealPlanner`) then shows "Ingyenes tesztidőszak" messaging with a login button (opens `#mod_login`) instead of the `/elofizetes` subscription CTA, and `/receptsarok` home swaps the free-count copy for trial messaging; category cards always show the real `freeCountsByCategory` numbers (trial does not inflate them). Card lock icons (RecipeCard via `$hasReceptsarokAccess` in category list, `/keres`, `ReceptsarokWidget`) clear automatically once the user signs in. Unset/false ⇒ normal paywall. Note: SSR still strips gated fields (`stripRecipeGatedFields`); trial users load full recipes client-side via `/api/receptsarok/recipe/...` like subscribers.
- Free magazine recipes (`recept`-tagged articles in MODX) remain free, unaffected

### Route Structure

- `/receptsarok` — Category grid (7 categories with cover images and counts), meal planner toggle
- `/receptsarok/[category]` — Recipe list filtered by category, with nutrition filters (premium) and sorting
- `/receptsarok/[year]/[id]` — Individual recipe page (`id` = recipe slug field, not Firestore doc id); shows full content if free or subscribed, paywall CTA otherwise. Uses the article's `ReadingLayout` + `ContentHeader` (breadcrumb as felcím, `recipe.introtext` as bevezető, author · year as byline, servings / „ingyenes” as badges) — see [Page shell](#page-shell--left-rail-site-wide-2026). The byline links to `/szerzok/{recipe.authorSlug}` (else `/keres?q=…`) and the matched author's `AuthorSignature` closes the recipe (`+page.server.ts` returns `authors` via `getAuthorsBySlugs`; see [Recipe ↔ author link](#authors-authors-collection-szerzok)). Banners as on an article — `BannerTop`, the `prominent` rail, on phones the 1st after the meal planner and the rest in „Kapcsolódó receptek” — shown to subscribers too ([Ad banners](#ad-banners)). Also renders the meal planner toggle + `MealPlanner` at the bottom (same one as the `/receptsarok` home), passing the current recipe as the `currentRecipe` prop so the planner shows a hollow quick-add card for it under the active day

### Components

- `RecipeCard.svelte` — Card with title, image, author, compact nutrition, lock icon for gated recipes
- `NutritionTable.svelte` — Full or compact nutrition table display
- `RecipeFilters.svelte` — Combined filter form: 3 nutrition preset **toggle chips** (kalória ≤ / szénhidrát ≤ / fehérje ≥) + collapsible panel with range sliders, ingredient search and sort. The ingredient field takes several comma- or semicolon-separated ingredients; the category page keeps a recipe only if, for every term, one of its `ingredientNames` contains all of that term's words in any order (AND across terms; `kiőrlésű liszt` matches `teljes kiőrlésű búzaliszt`; case- and accent-insensitive via `foldHungarian` in `$lib/receptsarok`, the same helper `MealPlanner.svelte` uses). Chips and sliders read/write the same bound `filters` state (chip label live-updates from slider value; toggling never resets other dimensions). Chip activation auto-sets sort for its dimension only until the user picks a sort manually (`sortTouched`). Premium-gated via the `hasAccess` prop (`$hasReceptsarokAccess` on the category page): chips are disabled with lock icons and the panel shows `PaywallCTA` without access
- `PaywallCTA.svelte` — Subscription prompt with context-specific messaging
- `ReceptsarokWidget.svelte` — "Kapcsolódó receptek" grid: on magazine articles, on the recipe page and (paged, `pageSize`/`moreLabel`) on author profiles. `banners` / `adsDistance` / `appendRest` place prominent banners among the cards on phones ([Ad banners](#ad-banners))
- `MealPlanner.svelte` — Weekly meal planner with per-day recipe list, aggregated nutrition, and shopping list (premium-gated). Loads the **slim catalog** from `/api/receptsarok/recipes` (layout entries, no ingredients/instructions); the shopping list fetches each planned recipe's `ingredientGroups` individually via `/api/receptsarok/recipe/[year]/[id]` and caches them client-side. Search input strips one kcal (energy) and one gram (carbs) nutrition filter before AND-matching the remaining words: exact (`350 kcal`, `20 g`), closed range (`100-200 kcal`), or strict `<`/`>` comparison (`<350 kcal`, `>20 g`); kcal also matches `kalória`/`kaloria` spellings, grams also `gr`/`gramm`. Its open/closed state lives in the persisted `plannerOpen` store (`mealPlannerStore.ts`, `localStorage` key `receptsarok.mealPlan.open.v1`) shared by the home page and every recipe page, so navigating between recipes doesn't collapse it

### Cross-linking with Magazine

The `[...path]/+page.svelte` shows a `ReceptsarokWidget` with matching Receptsarok recipes whenever the page server returns any (`{#if rsMatches.length}` — no longer gated on the `recept` tag, so editorial hubs render it too). Sources, in priority order:

0. **Precomputed recipe link group** (`doc.related`, keys `{year}-{id}`): set at sync (see [Related articles](#related-articles)) for hubs/articles whose related list is a set of recipes. `[...path]/+page.server.ts` resolves it first via `relatedRecipesByKey()`. The tag-based "Kapcsolódó cikkek" grid is suppressed whenever the widget shows a curated/derived group (`!rsWidgetLinked`). Falls through to the runtime detection below when unset (e.g. not yet synced).
0b. **Multi-recipe collection article** ("gyűjtőcikk"): an article whose own body was split into several Receptsarok recipes (e.g. `cikkek/diabetes/1503/recept-sarok` → 5 dishes, `cikkek/diabetes/1703/nagy-margit-gyumolcsos-receptjei` → 22). These have **no `linkedModxIds`** and the recipes are **not** path-siblings — the link is the `sourceModxId` back-reference. `recipesBySourceModxId(doc.id)` (`src/lib/server/similarRecipes.ts`) resolves them; this is also `docRelatedKeys` tier 0. Without it these fell through to title similarity (which guesses for a descriptive title, finds nothing for a generic one like "Recept-sarok"). The split happens in the dedupe pipeline (`buildRecipesFromModxDoc`); the article itself does not `redirect` (single-recipe articles do). **Its split-out dishes leave its body**: when ≥2 published recipes have `sourceModxId` == the doc id, `[...path]/+layout.server.ts` runs `stripSplitRecipeBlocks` (`src/lib/magazine/articleHtml.ts`) before the empty-body check — each block whose heading matches a recipe title (a `(N darab)` yield suffix allowed) is removed from the heading, plus the image just before it, to the next same-or-higher heading that is not a „Hozzávalók”/„Elkészítés” sub-heading; section lead text, a closing image and the `<p class="alairas">` signature stay. Render-time like `wrapArticleTables`, so a newly split article needs no re-sync; the Firestore `docs/*` body and the search index keep the full text. A heading whose recipe was renamed (or deduped away) stays in the body. In production the titles come from the bundled `recipes.json`, so new splits show after the next deploy. **It also loses the `recept` tag** on the site (MODX keeps it — the offline splitter selects collection articles by it): `dropReceptTagFromSplitArticle` (`scripts/lib/split-article-recept-tag.mjs`) runs in `processRow` of `sync-modx-to-firestore.mjs` *before* the redirect match and sync-create, which would otherwise treat a split article tagged only `recept` as one recipe; a manifest redirect does not depend on tags. After the splitter creates recipes for articles nobody re-saves, run `node scripts/drop-split-article-recept-tags.mjs [--apply]` and then `npm run sync:modx:finish`. **Detection needs the tag:** the splitter (`receptsarokDedupePipeline.js`) only considers `scripts/data/data.json` docs that carry `recept` — an untagged article with recipes is never split.
1. **Curated "További receptek" links** (`linkedModxIds`): many MODX recipe articles end with a `<p|h2|h3>További … receptek</…>` + `<ul>` of `[~id~]` links to related recipes (same magazine issue/series). The shared extractor `src/lib/modxLinkedRecipes.js` reads them — in the parser onto `recipe.linkedModxIds` (recipes.json/Firestore) and in `modx/transform.ts` onto the magazine doc (at the start of `alapjav`, **before** `[~id~]` → path rewriting destroys the ids). When present, `linkedRecipesFor()` resolves them via recipes' `sourceModxId` + the redirect manifest (`receptsarok-redirects.json` — covers dedupe-variant docs), and the widget shows **all of them** (not 4), heading "Kapcsolódó receptek a Receptsarokban". The same extractor strips these blocks out of derived `instructions`. Existing data needs `recipes:backfill-content:apply` (recipes) / `sync:modx:full` (magazine docs) after extractor changes.
   - **Recipe folders** (`isfolder` + `recept` tag) with no own `linkedModxIds` fall back to their **direct child recipes** — `[...path]/+page.server.ts` resolves the children's MODX ids via `getChildModxIds()` (a `parent ==` query) and feeds them to `linkedRecipesFor()`, so e.g. `cikkek/diabetes/2201/husveti-receptek` lists its 5 own recipes (heading "További receptek a Receptsarokban") instead of a title-similarity guess.
2. **Similarity fallback** — `similarRecipesFor()` in `src/lib/server/similarRecipes.ts`: a recipes-only MiniSearch index (title/searchTerms/ingredientNames; same fuzzy+prefix options as `/keres`) built in-process and memoized against the `getRecipes()` result (~100 ms once per lambda instance, sub-ms per query). When a title matches nothing (compound words like „Csicsókaleves”), it retries with the recipe's rarest own terms by corpus document frequency. Top 4, heading "Kapcsolódó receptek a Receptsarokban".

The recipe detail page uses the same priority, preferring the recipe's own precomputed **`recipe.relatedCards`** (keys `{year}-{id}`, resolved via `relatedRecipesByKey()`) over the runtime `linkedModxIds` resolution → **co-derived siblings** (`recipesBySourceModxId(recipe.sourceModxId)` minus self) → similarity. `recipe.relatedCards` (`scripts/lib/related-recipe-cards.mjs`, `recipeRelatedKeys`, published-only/minus-self) is the union of (1) `linkedModxIds` and (2) **same-`sourceModxId` siblings** — so the dishes split out of one collection article (e.g. `recept-sarok`'s 5, `nagy-margit-…`'s 22) mutually relate even with no link list. Unpublished recipes (dedupe losers) never get `relatedCards`. Backfill with `npm run recipes:backfill-related:apply` (→ `recipes.json`, then `sync:recipes:apply`); refreshed every `sync:modx*` run. Uniform with a magazine doc's `related`. Returned as slim `RecipeLayoutEntry[]`; the root layout does not ship full recipes.

---

## Authors (`authors` collection, `/szerzok`)

Article authors are structured Firestore records, **not** MODX HTML. Until 2026-08 the `szerzo` TV (18) named a `modx_site_htmlsnippets` chunk in the `Cikk_szerzők` category (24) whose raw HTML was pasted at the end of the article; that chunk corpus was extracted once and retired.

**Data model** — `authors/{slug}`, the single source of truth, edited in FireCMS (`../firecms/src/collections/authors.tsx`):

- `slug` (doc id, **titulus nélkül**: `kovats-boglarka`) · `name` · `prefix` · `displayName`
- `title` (one-line titulus) · `affiliations[]` · `cv[]` (one entry per paragraph) · `quote`
- `photo` — path **relative** to the MODX site root; `authorPhotoUrl()` (`src/lib/authors.ts`) prefixes `PUBLIC_BASE_URL`, `alt` is always the display name, width/height belong to the component
- `PUBLIC_BASE_URL` goes in front of **assets only**, never page links. In the MODX transform, `assetUrl()` (`src/lib/modx/transform.ts`) builds every asset URL (nagyito `path`/`url`, page image TV 4, `ogi` TV 25, backfill script): a full diabetes.hu URL has its domain stripped and the base URL put in front; any other absolute URL is external and left untouched.
- **Base URL host is non-www** (`https://diabetes.hu/`): the MODX server 301-redirects `www.diabetes.hu` → `diabetes.hu`, so a `www` base costs every image one extra round trip. The default is `https://diabetes.hu/` in `authors.ts`, `sync-modx-to-firestore.mjs` and `backfill-collection-recipe-content.mjs`; the real value comes from `PUBLIC_BASE_URL` (local `.env` for the sync scripts, **Netlify env of each project** for the runtime `authorPhotoUrl()`). Absolute asset URLs are **baked at sync time** into Firestore `docs/*` (`img.src`, `tv.ogi`, rendered `content`/nagyito `<img>`), the projection snapshot / search index, and `src/lib/data/recipes.json` (recipe `img.src`, `video.src/poster`, sub-recipe `img.src` — hand-curated, not built from the base). Old `www` URLs keep working through the 301; articles migrate as MODX re-syncs them. `node scripts/rewrite-www-asset-urls.mjs [--apply]` rewrites the `recipes.json` URLs locally (no Firestore); push with `npm run sync:recipes:apply`.
- `links[]`, `email`, `support` (foundation donation box: `lines[]`, `links[]`, `email`, `logo`). Also holds other promo content shown under the byline, e.g. `szalka-brigitta`'s video list with a DiabPONT banner as `logo`. In a chunk, the extractor puts a block into `support` when it has an account/tax number or donation wording (`SUPPORT_LINE`), or when it is marked `<p class="tamogatas">`; any `<img>` whose path matches `logo|diabpont` is the support `logo`, the first other `<img>` is the `photo`. Rendering: without a portrait the logo sits in the portrait column beside the text; with a portrait the whole box is in the text column, logo above text.
- `role`, `published`, `articleCount`, `legacyTokens[]` (pre-migration TV values), `source`, `updatedon`

Text fields hold plain text **with HTML entities intact** (`&#173;` soft hyphens included) and no markup — `decodeHtmlEntities` resolves them at render time, so nothing goes through `{@html}`. Multi-line values are arrays because a `<br>` in the source chunks always separated list items (institution / department / city), never a prose line break.

**Read path**: `collections/authors` — one aggregate document (~90 KB) holding every record, rebuilt from `authors/*`. The same doc also carries `articleCounts: {slug: n}`, written (merge) by `writeCollections` (`scripts/lib/magazine-collections.mjs`, so every `sync:modx*` / `sync:modx:finish`) from the listed, non-empty-folder projection docs' `authorSlugs` — the profile's card rule. `authorsCache.ts` replaces each record's `articleCount` with it (the extracted `articleCount` was a MODX chunk-usage count that also counted docs later converted into redirecting recipes); `sync:authors:collection` writes with `merge` so it keeps the counts. The `/szerzok` cards show `N cikk · M recept`: the recipe count comes from `recipeCountsByAuthor` (`$lib/server/similarRecipes.ts`, same `authorSlug` match as `recipesByAuthor`, in-process, no read); each part is hidden when zero, and the article part until the first sync has written `articleCounts`. `src/lib/magazine/authorsCache.ts` caches it per serverless instance for 60 s, so article pages and `/szerzok` cost **zero extra reads**.

**Article ↔ author link**: the `szerzo` TV is being migrated from name tokens to the **slug** (`npm run authors:retag`, 867 of 1250 TV rows), so earning a "Dr." never breaks the link. Either spelling works — the resolution below accepts both, which is what makes a partial migration safe. `transform.ts` resolves each token with `createAuthorResolver` (`src/lib/authorMatch.js`): a slug, a legacy token (`Dr._Kováts_Boglárka`), a typed-in name, or the name with a different prefix (`Prof. dr. Farsang Csaba` → the `Dr. Farsang Csaba` record, via `authorBareNameKey`). The TV is split on spaces, so a name typed with a space instead of `_` (`Dr._Simonyi Gábor`) becomes several tokens; runs of up to 4 adjacent tokens are tried as one name, longest first. It writes `doc.tv.szerzo[] = { slug, name }` plus a flat `doc.authorSlugs[]` (Firestore cannot `array-contains` an array of maps).

**Every byline gets a record (2026-12).** `sync:modx*` runs the transform with `createMissingAuthors: true`: a token that resolves to nothing becomes a minimal `authors/{slug}` record — slug from the prefix-less name (`authorSlug`), `name`/`prefix`/`displayName`, `published: true`, `source: 'szerzo-tv'`, the raw token in `legacyTokens` — so the author has a profile and a card on `/szerzok` from the first article. The record is written create-only right after the doc that names it (`createAuthorRecords`, `scripts/lib/authors-firestore.mjs`), the aggregate is rebuilt once per run, and `/szerzok` + the new profile pages are purged. A one-word token (a stray first name) never creates a record and stays a plain-name byline. Same slug with different accents (`Hegedüs`/`Hegedűs`) links to the existing record. The editor fills in titulus, CV and photo in FireCMS afterwards. The bylines synced before this change were backfilled with `npm run authors:create-missing` (51 records, 354 docs; e.g. `herth-viktoria`, title „Főszerkesztő” set by hand). Other `createModxTransform` callers (`backfill-collection-recipe-content.mjs`) leave the option off.

**Commands**

| Command | What it does |
|---|---|
| `npm run authors:extract` | Re-runs the one-off extraction from the MODX chunks → `scripts/data/authors.json` + `authors-review.json` + `authors-duplicate-bylines.md`. Only needed if the chunk corpus is revisited |
| `npm run sync:authors` / `:apply` | `authors.json` → `authors/{slug}`, **create-only** (the CMS owns existing records; `--force` overrides), then rebuilds the aggregate |
| `npm run sync:authors:collection` | Rebuilds `collections/authors` from `authors/*` — **run after every CMS edit** |
| `npm run authors:create-missing [-- --apply]` | Backfill: re-resolves every `docs/*` byline that has no slug, links prefix/split-token variants to existing records, creates `authors/{slug}` for the rest, patches `tv.szerzo` + `authorSlugs`, rebuilds the aggregate. Follow with `npm run sync:modx:finish` (article counts) and a CDN purge |
| `npm run authors:retag [-- --apply]` | Rewrites MODX TV 18 from name tokens to slugs (dry run by default; take a `mysqldump` of `modx_site_tmplvar_contentvalues` first) |

**Rendering**: `src/lib/components/AuthorSignature.svelte` (footer of an article and of a Receptsarok recipe) and `src/routes/szerzok/**` (index + profile). The profile lists the author's articles ("Cikkei", `getArticlesByAuthor` — card rule applies) and, below them, their Receptsarok recipes ("Receptjei a Receptsarokban", `recipesByAuthor` in `$lib/server/similarRecipes.ts`: recipes whose **`authorSlug`** is this profile's slug, newest year first, from the in-process recipe index — no Firestore read). Rendered with `ReceptsarokWidget`'s `pageSize` / `moreLabel` props (18 per "További receptjei" step; local state, not the URL hash `Cards` uses). Recipes are the only way an author of converted recipe articles (e.g. Bíró Sára: 46 redirecting docs, 112 recipes) shows any work — those docs redirect, so they are never article cards. A mis-parsed byline (`author: "Bíró Sára receptje"`, `2018/cukkinis-palacsinta`) doesn't match — fix the recipe's `author`.

**Recipe ↔ author link** (`recipe.authorSlug`) — the recipe-side twin of a doc's `tv.szerzo[].slug`, resolved at **sync time**, never per page view:

- `src/lib/authorMatch.js` holds the shared name key (`authorNameKey`, also used by `transform.ts` for article bylines) and `recipeAuthorSlug()`: the recipe's `author` normalised the same way (plus a trailing parenthetical note ignored, „Kovács Bence (videóval)”) and matched against **published** records' slug / `displayName` / `name` / `legacyTokens` — an unpublished record has no profile, so it is never linked.
- `scripts/lib/recipe-author-slugs.mjs` → `syncRecipeAuthorSlugs()` runs on every `sync:modx*` after the `relatedCards` pass: recomputes every recipe, writes only the changed ones to `recipes.json` + Firestore `recipes/*` (merge; a lost match deletes the field). So a new recipe, an edited `author` or a **new author record** lands on the next sync. An empty author list is treated as unknown and changes nothing. One-off / local: `npm run recipes:backfill-author-slugs[:apply]` (writes `recipes.json` only; push with `sync:recipes:apply`).
- **Merge-only writes**: both the sync pass and the first fill (2026-11-27) write only `{ authorSlug }` with `merge`, never the whole doc — `sync:recipes:apply` `set()`s whole docs, which would overwrite FireCMS/sync edits whose hash `meta/recipesUpload` does not know about (5 such docs at the time). A merge does not bump `meta/recipesUpload.revision`, so a **local dev server keeps serving its gitignored `.recipes-cache.json`** (no `authorSlug` → profiles list no recipes locally) until the revision changes or the cache files are deleted; Netlify builds have no cache files and always scan `recipes/*`.
- 2026-11-27: 405 of 1952 recipes matched (1363 have an author name without a profile — they get the `/keres` link, no record is created for them; 184 have no author). Per author the recipe set is identical to the previous runtime name match.
- **Where the page reads it**: the recipe page gets `authorSlug` from its Firestore `recipes/*` doc; the profile's list and the `/szerzok` counts read it from the recipe index built from `getRecipes()`, which in production is the bundled `recipes.json` **regenerated from Firestore at each Netlify build**. So the field must be in Firestore before a deploy, or profiles show no recipes until the next one.
- The recipe page's signature box reads the record via `getAuthorsBySlugs([authorSlug])` — the same cached `collections/authors` read as article pages (60 s per instance, shared); a recipe without a slug costs no read. `authorSlug` is only on the in-process index entries, not in `toLayoutRecipe`, so the `rs-*` collections and the planner catalog are unchanged. The index is reached from the homepage via the `ExpertSection` header link ("Szerzőink →"); article and recipe bylines link straight to the profiles. The markup keeps `id="szerzo"`/`.nev`/`.cv` so the grid in `src/app.css` — and the `*:has(#szerzo) > .alairas { display: none }` rule that hides a byline hard-coded into an article body — keep working; every box past the first gets `.szerzo` instead of the id, and the style selectors are `:is(#szerzo, .szerzo)` so docs still carrying pre-migration chunk HTML render identically until the next full sync.

**Known data debt**: `scripts/data/authors-duplicate-bylines.md` lists the 28 articles whose body repeats the author's own byline (to be deleted in MODX); 9 orphan chunks (MODX `Duplicate` leftovers) were skipped by the extractor and can be deleted there too.

---

## Magazine Content Sync (MODX → Firestore)

Magazine articles are **not** bundled in the Netlify build. MODX MySQL is read only by the sync worker (`scripts/sync-modx-to-firestore.mjs`), which writes to Firestore and Firebase Storage. The live app reads `docs/{path}`, `collections/{slug}`, and `meta/search` at SSR/browse time.

**GitHub Actions sync**: Workflow `.github/workflows/sync-modx-to-firestore.yml` — **manual** (`workflow_dispatch`), triggered from MODX on save (`scripts/modx/modx-firestore-sync-plugin.php`), or **daily at 01:00 Budapest time** (`schedule`, `sync:modx:schedule` — see [Scheduled publish / unpublish](#scheduled-publish--unpublish-pub_date--unpub_date)). Supports **full backfill** via workflow input.

**Receptsarok redirects + free flags**: See [Magazine → Receptsarok redirects](#magazine--receptsarok-redirects-storage--processing). Summary: `sync:modx*` loads `receptsarok-redirects.json`, resolves `doc.redirect`, appends new dynamic matches to the manifest, **creates new recipes from unmatched single-`recept` docs when their category resolves** (else queues them in `magazin-recipe-category-review.json`), **patches existing matched recipes when their source doc is re-saved** (see [Existing-recipe update on re-save](#existing-recipe-update-on-re-save)), sets linked recipes `free: true`, and may run `sync:rs-collections:apply`. GitHub Actions commits manifest + `recipes.json` + `magazin-recipe-category-review.json` when changed. **Concurrency-safe push**: two `modx-doc-save` runs can each append a different new recipe; the commit step retries on a rejected push, re-merging its data files with the advanced remote **by key** (union/dedup via `scripts/merge-sync-data-files.mjs` — recipes by `{year}-{id}`, manifest by `modxContentId`, review by `{year}-{id}` with a filled category winning) instead of a git text merge (which would conflict on the appended JSON lines), so neither run's recipe is lost.

### Commands

Run from repo root (`magazin/`). Requires `.env` with `MODXDB_*`, `FIREBASE_ADMIN_KEY`; Storage uploads also need `FIREBASE_STORAGE_BUCKET` (or project id in service account → `{project}.firebasestorage.app`).

**Save-triggered path (MySQL-free)**: The MODX plugin now dispatches a `repository_dispatch` event (`modx-doc-save`) instead of a `workflow_dispatch`. The payload carries the full article row + ancestors + filtered TVs (ids 3,4,18,23,25,28,29,30,31), gzip+base64-encoded — **no author chunks any more** (bylines come from Firestore; a payload that still carries a `szerzok` field is accepted and ignored). The workflow runs `sync:modx:payload` which needs **no MySQL or cPanel**. `meta/sync.lastEdit` is **not** advanced on payload runs; the periodic manual incremental sync acts as backstop. The PAT (`magazin_github_token`) requires **Contents: write** in addition to Actions read/write.

**Newsletters (MODX parent 2) → `hirlevelek/{modxId}`, save path only.** The plugin's candidate check also accepts `type = document, parent = 2` (the „Hírlevelek” folder); `classifyPayload` puts those rows in `newsletterRows` (`isNewsletterRow` in `scripts/lib/magazine-scope.mjs`), never in the magazine pipeline. `writeNewsletters()` ([`scripts/lib/newsletters.mjs`](scripts/lib/newsletters.mjs)) merge-writes `title`, `content` (relative `assets/` links made absolute with `PUBLIC_BASE_URL`), `published`, `date` (`pub_date` → `publishedon` → `createdon`), `modxId`, `source: 'modx'`, `editedon` — not `subject`, which FireCMS owns. A trashed newsletter row and every payload `removedIds` entry delete `hirlevelek/{id}`. Unpublished newsletters are kept (`published: false`): the old MODX export could send them too. A newsletter-only payload exits after `commitSchedule()` (log `newsletter-only save: magazine sync skipped`) — no search index, redirect refresh or purge. The MySQL paths (`sync:modx`, `:full`) do **not** touch newsletters, and older MODX newsletters are not imported.

**Removal is save-triggered too** ([Unpublish / delete propagation](#unpublish--delete-propagation)). The plugin listens on **`OnDocFormSave`, `OnDocFormDelete`, `OnDocFormUndelete`, `OnDocPublished`, `OnDocUnPublished`, `OnBeforeEmptyTrash`, `OnEmptyTrash`** — all seven must be checked on the plugin in the MODX manager. The payload gained an optional third key, `removedIds: number[]`, for MODX ids whose Firestore doc must go without a row to classify.

| Command | Script | When to use |
|---------|--------|-------------|
| `npm run sync:modx` | `scripts/sync-modx-to-firestore.mjs` | **Incremental sync** — upsert changed rows; patch `meta/projections` Storage snapshot + collections/search incrementally (**~few Firestore reads**, not full `docs` scan). Also **patches existing matched receptsarok recipes** when their source `recept` doc is re-saved ([Existing-recipe update on re-save](#existing-recipe-update-on-re-save)). Rebuilds `collections/rs-home` (`freeCountsByCategory`) when recipe `free` flags change, a recipe is created, **or an existing recipe's card fields are patched** (`--skip-rs-collections` to opt out). |
| `npm run sync:modx:full` | `… --full` | **One-time / full backfill** — all published magazine rows → Firestore; also removes orphan `docs/*` whose MODX id is no longer published **and stale `docs/*` left by alias changes** (id still published but doc-id no longer matches the synced path). Also backfills `doc.tv.egyesulet` (TV 31) onto all existing docs. |
| `npm run sync:modx:payload` | `… --from-payload` | **MySQL-free save path** — reads rows from `MODX_SYNC_PAYLOAD` env var (gzip+base64 JSON); used by the `repository_dispatch` GitHub Actions trigger. Does not advance `meta/sync.lastEdit`. |
| `npm run sync:modx:schedule` | `… --schedule-only` | **Daily scheduled run (MySQL-free)** — carries out only the due entries of `meta/publishSchedule` (date-driven publish/unpublish); exits after 1 Firestore read when nothing is due. Used by the workflow's `schedule` trigger. Does not advance `meta/sync.lastEdit`. |
| `npm run sync:modx:finish` | `scripts/finish-modx-sync.mjs` | **Rebuild-from-Firestore pass (no MODX/MySQL)** — projection snapshot, `collections/{slug}` + `collections/home`, search index, `relatedCards`, `meta/sync`, all derived from the `docs` collection alone. Use as the repair pass after a failed sync, **and after editing a `docs/*` doc in FireCMS** (that is the `magazine` target of the [sync button](#firecms-sync-button-cms--github-actions)). The `collections/*` writer is shared with `sync:modx*` via [`scripts/lib/magazine-collections.mjs`](scripts/lib/magazine-collections.mjs). |
| `npm run sync:rs-collections:apply` | `scripts/sync-receptsarok-collections.mjs` | **Receptsarok UI docs** — rebuild `collections/rs-home`, `rs-{category}`, `rs-teasers-*` from local `recipes.json` + `categories.json` (`--from-firestore` to override); merges counts into `meta/stats`; uploads the slim planner catalog to Storage; skips unchanged docs via `meta/rsCollections` hashes. Run after `sync:recipes:apply` or MODX `free` flag changes. Pass without `:apply` for dry run + index-entry warnings. |
| `npm run sync:rs-collections:apply:firestore` | `… --apply --from-firestore` | Same rebuild, but reads `recipes` + `categories` from **Firestore** instead of the repo's `recipes.json`/`categories.json`. This is what the FireCMS sync button runs, so a recipe/category edited in the CMS is honoured rather than overwritten from the repo copy. |
| `npm run sync:patika:apply` | `scripts/sync-patika-collection.mjs` | **Patika UI doc** — rebuild `collections/patika` from `tables/elofizetok/patika` subcollection. Pass without `:apply` for dry run. |
| `npm run verify:firestore-magazine` | `scripts/verify-firestore-magazine.mjs` | **Spot-check** — counts `docs/*`, `collections/*`, `meta/search`, sample routes, index URL reachability. |
| `npm run storage:prune` / `:apply` | `scripts/prune-storage-versions.mjs` | **Storage retention** — delete superseded `search/index-<ms>.json.gz` + `projections/slim-<ms>.json.gz` versions (see [Storage artifacts & retention](#storage-artifacts--retention)). Dry run by default; `--max-age-days=N`, `--keep=N` override the defaults. Also reports bucket totals and warns if object versioning is on. Each sync prunes on its own — run this only for a backlog or after changing the policy. |
| `node scripts/backfill-junior-magazine-fields.mjs` (dry run) | `… + src/lib/modx/juniorFields.js` | **Superseded junior field backfill — no longer chained onto `sync:modx*`; do not `--apply` it.** Junior-template (MODX template 9) articles keep their header fields in *content*, not the (unreliable) `site_content` columns; **the sync now extracts them itself** — see „Lead fields” below. The script reads raw SQL content, so its values lack the link rewriting and snippet cleanup the sync applies; `--apply` would overwrite the cleaned values. Kept only as a dry-run diff tool. |

**Internal links (`[~id~]`) in incremental / payload runs** — `transform.ts` rewrites a MODX link to the target's path from `getEveryDocs()` (the run's working set). A full sync loads every published row, but an incremental, forced (`MODX_FORCE_DOC_ID`) or payload (MODX save) run loads only the changed rows and their ancestors, so until 2026-11-27 every link to another article in a re-saved doc was stored as **`href=""`** (a link to the page itself) until the next full sync. Now the sync collects the `[~id~]` targets of the rows it writes (`content`, `introtext`, `description`; `modxLinkTargetIds` in `scripts/lib/modx-link-targets.mjs`) — skipping links inside what `alapjav` drops anyway: HTML comments and MODX tag calls such as a `[!ChunkTimer? &chunk=`…[~id~]…`!]` dated box (4079) — looks up those outside the working set in Firestore `docs/*` (`loadLinkTargetPaths`: one read per target, counted as `linkTargets` in the run's `firestoreReads`; none in a full sync) and hands them to the transform as `linkTargetPath`, which `pathById` uses when the target is not loaded. An unpublished target has no doc and still resolves to '' — as in a full sync. Docs written before the fix keep their empty links until re-synced (`sync:modx:full`, or `MODX_FORCE_DOC_ID=<id> npm run sync:modx` per doc).

**Lead fields (`introtext`, `description`) and junior articles** — [`src/lib/modx/transform.ts`](src/lib/modx/transform.ts):

- `alapjav` cleans both fields like the body: HTML comments and MODX tags (`[[…]]`, `[!…!]`, `{{…}}`, `[+…+]`) are removed, `\r\n` → `\n`, trimmed. A newline is **not** turned into `<br>`: editors mark real breaks with `<br>`/`<p>`; the bare newlines left in the column are soft wraps inside sentences and render as a space (checked 2026-11-27: of 2081 leads, only 2 had a lost paragraph break — fixed in MODX). Before this, a PHx snippet showed as literal text (`0805/kozos-ut`; its lead now starts „éves a Monori…” because the snippet computed the age — fix the text in MODX).
- `juniorFields` (template 9 only; called by `processRow` after the Receptsarok recipe create/update, skipped for standalone recipe articles = exactly one published recipe with this `sourceModxId`) takes the header from the **cleaned** body via `src/lib/modx/juniorFields.js`: `title` ← `<h1>` (else `longtitle`; stored as `doc.juniorTitle`, used by `docFields`), `description` ← `.felcim`, `introtext` ← `.j_lead` — each only when its element exists; the column introtext is cleared only when it merely repeats the felcím (id 1040). The extracted elements are stripped from `content` (matched by text, idempotent) and the card `ellipsis` is recomputed. Because it runs inside the sync, the MySQL-free save path (`sync:modx:payload`) is covered too, and MODX links / snippets in a junior lead are resolved (previously raw `[~1568~]` links in e.g. `junior/2017/cikkek/sportosan`). Existing docs pick it up on their next sync or a `sync:modx:full`.

**Sync data commits and Netlify builds.** After a successful run the workflow commits `src/lib/data/receptsarok-redirects.json`, `src/lib/data/recipes.json` and `scripts/data/magazin-recipe-category-review.json` to `main` ("chore(sync): …"; 11 of 21 pushes in Sept–Oct 2026). Two Netlify projects build `main` on every push: `diabeteshu` (dev, legacy Starter plan) and `testdiabeteshu` (production, team `diabetes-hu`, credit-based — 15 credits per production deploy). `netlify.toml` `[build] ignore` runs [`scripts/netlify-ignore-build.sh`](scripts/netlify-ignore-build.sh): **production skips a push whose changes since its last build are only those three files**; dev and any other project keep Netlify's default (skip only when nothing changed). Production is identified by `SITE_NAME` (`testdiabeteshu`) only — the site ID is deliberately not hardcoded, because Netlify's secrets scanner flags the value of `NETLIFY_SITE_ID` in committed files; missing git metadata always means "build", and the decision is printed in the deploy log. Trade-off: the production bundle's `recipes.json` (`getRecipes`, "Kapcsolódó receptek") and redirect manifest refresh only with the next code deploy — the Firestore data the pages render is unaffected. To ship them sooner, trigger a build hook (Netlify does not apply `ignore` to build hooks). Add any new file the sync workflow commits to `SYNC_DATA_FILES` in the script.

**Optional env** (sync worker): `NETLIFY_SITE_ID`, `NETLIFY_ACCESS_TOKEN` — purge the CDN cache after sync (non-fatal if unset). **Which pair is read depends on `PHASE`** (local `.env`): `PHASE=dev` reads `NETLIFY_SITE_ID_DEV` / `NETLIFY_ACCESS_TOKEN_DEV` (dev project `diabeteshu`); an empty or unset `PHASE` reads the unsuffixed pair (production project `testdiabeteshu`). There is no fallback from one pair to the other. GitHub Actions leaves `PHASE` unset, so the workflows use the unsuffixed repository secrets — those must hold the production site and token. Until the diabetes.hu domain is pointed at `testdiabeteshu`, keep `PHASE=dev` in the local `.env`; at launch set it to empty. Netlify's purge API (`POST /api/v1/purge`, [`scripts/lib/netlify-purge.mjs`](scripts/lib/netlify-purge.mjs)) purges by cache tag or whole-site — there is no purge-by-path. Every cached response carries its path's tag (`path:/…`), listing pages also `nav` (see [Netlify costs](#netlify-costs-credit-plan)). `purgeNetlifyPaths(paths)` purges the changed paths' tags plus `nav`; with `{ wholeSite: true }` (full backfill, the nightly `--schedule-only` run, also when it has nothing due) or more than 400 tags it purges the whole site. **Every page the run rewrote must be in the path list**, or it stays cached until the nightly purge: changed docs, deleted paths, docs whose `doc.related` recipe group was rewritten (`updateDocRelatedRecipes({ writtenPaths })` — siblings of a changed doc), every recipe in `writtenRecipeKeys` (content, `relatedCards`, author slug, free flag, new recipe; keys are `{year}-{id}`, URL `/receptsarok/{year}/{id}`), and redirect-refresh paths. **Second purge after 65 s:** the main sync path always rewrites `meta/stats` (search-index counts) and, after recipe changes, `collections/rs-home` — docs the site keeps in a 60 s per-instance cache (`getSiteStats`, `getReceptsarokHome`). The first purge runs right away so the edited article shows at once; `repurgeAfterSiteCaches()` then waits `SITE_CACHE_TTL_WAIT_MS` (65 s) at the end of the run and purges the same scope (the same tags, or the whole site) again, evicting pages that an instance rendered in between from its old cached copy (otherwise they would stay in the CDN for 24 h). The redirect-only and references-only paths write only `docs/*` (read uncached), so they purge once. Each content run takes ~65 s longer (median ~71 s before); GitHub Actions minutes are free for this public repo. Set `SYNC_DEBUG_PATHS=1` to re-enable the per-pass `parentDoc not found <id>` path-resolution warnings (silenced by default — they false-positive across the multi-pass ancestor/changed resolution).

**What gets written**

- `docs/{encodedPath}` — full article payload. The doc-id is derived from the article path (`encodeDocPathId`), so **changing an article's alias changes its doc-id**. On every changed row the incremental/payload sync deletes any prior `docs/*` for the same MODX id that now sits at a different doc-id, and drops the old path from the projection, search index, and CDN purge — so a rename leaves exactly one article (full sync does the same in its orphan scan).
- `collections/{slug}` + `collections/home` — top 72 thin cards per tag collection
- `meta/search` — `{ indexUrl, version, articleCount, recipeCount }`
- `meta/stats`, `meta/sync.lastEdit`
- `static/search-meta.json` — fallback for `/keres` when API unavailable
- Firebase Storage — `search/index-<ms>.json.gz` (MiniSearch index, ~10 MiB gz) and `projections/slim-<ms>.json.gz` (projection snapshot), both new objects per sync (see [Storage artifacts & retention](#storage-artifacts--retention))

**Body `[[nagyito]]` images vs. pageImage**: `replaceNagyitoTags()` (`src/lib/modx/transform.ts`) renders each `[[nagyito]]` to a `<figure><img>`, **except** one whose image **file name** equals the pageImage's (TV 4, `doc.img.src`) — that one becomes `<!-- PAGEIMAGE -->` (then stripped by `alapjav`), since the page image already shows as the hero. The match is by bare file name (`imageFileName()`), not path, because editors' paths drift for the same file — e.g. `cikkek/hypertonia/1901/a-vese` has `&file=`cikkek/hyt1901//3d-…jpg`` (double slash). The recipe backfill (`recipes:backfill-content`) runs the same transform. Existing docs pick up a rule change on re-save / `sync:modx:full`.

**MODX setting placeholders in a body** (`resolveSettingPlaceholders()` in [`src/lib/modx/transform.ts`](src/lib/modx/transform.ts), called from `alapjav` for `content` and from `cleanLead` for `introtext` / `description`): `[(base_url)]` → `/`, `[(site_url)]` → `PUBLIC_BASE_URL`. MODX resolves these while rendering its own page, so without the rule they reach the site as literal text — the `rendezveny/diabetes20/cikkek/*` articles carry 53 of them inside phpThumb thumbnail URLs (`?src=[(base_url)]assets/images/…`). The rule runs **before** the `"/assets` / `"assets` rules, so a resolved `[(base_url)]assets/…` becomes an absolute asset URL like any other path. The two non-URL placeholders an editor also left in bodies — `[(site_name)]` (3 occurrences) and `[(email_sender)]` (1) — are deliberately **not** touched: they are running text, the fix belongs in the MODX document, and dropping an unrecognised placeholder would delete content. Added 2026-12-05 with the `old.diabetes.hu` subdomain rewrite; the 7 affected `docs/*` were patched in Firestore at the same time, so they do not wait for a re-sync.

**phpThumb thumbnail URLs** (`replacePhpThumbUrls()` in [`src/lib/modx/transform.ts`](src/lib/modx/transform.ts), called from `alapjav` right after the setting placeholders and before the `assets` rules): an `href`/`src` whose value is `…/assets/snippets/phpThumb/phpThumb.php?src=<asset path>&w=…&h=…` is replaced by that `src` parameter, i.e. the image itself. **`phpThumb.php` is gone from the server** — it answers 404 for every parameter set (checked 2026-12-05 with the resolved, the relative and the placeholder form), while every source image under `assets/images/` is there — so each of these was a broken image on the old site too. The resizing is dropped with the query string (the article CSS scales the image, and the `rel="lightbox album"` link now opens the same file). 83 such attributes sit in 35 MODX bodies, 56 of them in the 9 documents that are on the magazin (`rendezveny/diabetes20/cikkek/*` 53, `cikkek/diabetes/1206/az-eszak-dunantuli-…` 1, `junior/2013/cikkek/ahol-elmeny-a-gyogyulas` 2) — those 9 `docs/*` were patched in Firestore on 2026-12-05, after checking that all 29 target images answer 200. Only a parameter that is one of our own `assets/…` paths is rewritten; a remote or percent-escaped one is left as the editor wrote it. Two phpThumb URLs in doc 905's `onmouseover`/`onmouseout` handlers stay untouched (JavaScript in an attribute, and inline handlers in injected HTML never run). **One editor typo is corrected only in Firestore**: doc 252's lightbox link named `dt0903-barbara-SUC39501.jpg.jpg` (404) while the `<img>` inside the same `<a>` named `…SUC39501.jpg` (200); fix the duplicated extension in the MODX document too, or a re-sync brings it back.

### Unpublish / delete propagation

Unpublishing or deleting an article in MODX removes it from **every** derived surface, on the same save-triggered path a publish takes: the `docs/{encodedPath}` doc is deleted, its path is dropped from the projection snapshot (so `collections/{slug}` + `collections/home` are rewritten without it), `removeSearchDocument()` drops it from the MiniSearch index before the new `search/index-<ms>.json.gz` is uploaded, and the CDN purge covers `/`, the removed path and every collection route.

Who decides is the Node side, never the plugin: any MODX event whose `site_content` row still exists ships that row, and [`shouldSyncRow()`](scripts/lib/magazine-scope.mjs) classifies it into `changedRows` (upsert) or `removedRows` (delete) — one rule for both directions, which is why the always-synced hirek container (id 2797) survives an unpublish while an ordinary article does not. Children of the Hírek folder (MODX parent 1) sync whenever they are published — the MODX *Hide from menus* (`hidemenu`) flag is **not** a filter (it was until 2026-10-14; hidden hírek published before that only reach Firestore on their next save or a `sync:modx:full`).

| MODX action | Event | What travels | Result |
|-------------|-------|--------------|--------|
| Save with *Published* unchecked, or unpublish from the tree | `OnDocFormSave` / `OnDocUnPublished` | the row | `removedRows` → doc + collections + search entry deleted |
| Publish from the tree | `OnDocPublished` | the row | `changedRows` → re-added |
| Delete (→ trash) | `OnDocFormDelete` | the row + `removedIds` for the trashed subtree | doc deleted; every magazine descendant deleted by MODX id |
| Restore from trash | `OnDocFormUndelete` | the row, plus one dispatch per restored child (max 20) | re-added; above 20 children the log asks for a full backfill |
| Empty trash | `OnBeforeEmptyTrash` + `OnEmptyTrash` | `removedIds` only (the rows are gone) | docs deleted by MODX id — ids are collected in the *Before* event while the rows still exist |

`removedIds` deletes `docs/*` by their stored `id` field ([`deleteDocsByModxIds()`](scripts/sync-modx-to-firestore.mjs)), so no path resolution — and no MODX row — is needed. A row shipped in the same payload always wins over a bare id. Deleting a **non-magazine container** still cleans up the magazine articles under it: the subtree is collected even when the folder itself is out of scope. One dispatch per doc per request, so a save that also fires an unpublish event does not double-dispatch.

The MySQL incremental backstop (`npm run sync:modx`) matches: `queryRemovedRows()` windows on `editedon` **or** `deletedon`, because trashing a doc in the manager sets `deleted`/`deletedon` and leaves `editedon` untouched.

**Not covered**: a Receptsarok recipe that `sync:modx*` auto-created from a `recept` article is *not* deleted when that article is — remove it with the recipe tooling (`recipes.json` + `npm run sync:recipes:apply`).

### Scheduled publish / unpublish (`pub_date` / `unpub_date`)

MODX Evolution publishes an article at its *Publish date* and unpublishes it at its *Unpublish date* by itself (`checkPublishStatus`, on the next front-end request) — but with a bare SQL UPDATE: **no plugin event fires and `editedon` does not change**, so neither the save payload nor the incremental MySQL query sees it. [`scripts/lib/publish-schedule.mjs`](scripts/lib/publish-schedule.mjs) keeps the pending flips in Firestore and **every `sync:modx*` run** (payload, incremental, full; not `--references-only`) carries out the ones that came due.

| Firestore | Content | Read |
| --- | --- | --- |
| `meta/publishSchedule.entries` | `[{ id, action: 'publish' \| 'unpublish', at, title, source: 'modx' \| 'cms', modxAt?, override? }]` (`at` = MODX unix seconds) | once per run |
| `scheduledPublish/{modxId}` | for a pending `publish` only, gzip+base64: either the article's rows (doc + ancestors, + weblink target) and TVs — same shape as the save payload, so the MySQL-free path can publish it — or, for an article the CMS took off the site, its `docs/*` document (`{ doc }`) | only when due |
| `docs/*.pubDate` / `.unpubDate` | effective dates as Firestore Timestamps (CMS value, else MODX `pub_date` / `unpub_date`); written on every doc write; **stripped in `getMagazineArticle()`** (a Timestamp cannot go into SvelteKit load data) and not in `PROJECTION_FIELDS` | — |
| `docs/*.cmsOverride` | `['pubDate' \| 'unpubDate']` — the dates FireCMS owns (its `onPreSave` keeps the list; clearing a date removes it) | one `array-contains-any` query per run (bills 1 read per CMS-dated doc, min. 1) |

- **Saved unpublished with a future `pub_date`** (MODX forces `published = 0` on such a save) → the normal removal runs (it stays off the site) and a `publish` entry + snapshot are stored. Due → the snapshot row is synced as `published = 1`, `publishedon = pub_date` (what MODX writes), through the normal changed-row pipeline (doc, collections, search, recipe create, purge). If its `unpub_date` has already passed by then, it is dropped instead.
- **Synced row with a future `unpub_date`** → `unpublish` entry. Due → `docs/*` deleted by MODX id (same as `removedIds`), dropped from collections + search.
- **FireCMS dates beat MODX's** (`../firecms/src/collections/docs.tsx`). Every run: `loadCmsOverrides()` + overrides parked in CMS `publish` entries → `applyOverridesToRows()` rewrites this run's MODX rows as a MODX save with those dates would (future publish time or passed unpublish time → `published = 0`; the CMS publish time also becomes `publishedon`), and `processRow` writes `pubDate` / `unpubDate` / `cmsOverride` (`scheduleDocFields()`). For CMS-dated docs **no MODX row in the run carries**, `reconcileCmsOverrides()`: future `pubDate` → doc deleted by id, stored as a `{ doc }` snapshot, `publish` entry (`source: 'cms'`, `override` kept so a MODX save meanwhile keeps it off) → written back at that time with `publishedon = pubDate`; past `pubDate` ≠ `publishedon` → doc rewritten with the new `publishedon`; `unpubDate` → `unpublish` entry (past → deleted now), MODX's own date kept as `modxAt`; a cleared CMS unpublish date restores `modxAt`. The CMS button (`magazine` target in `cms-sync.yml`) runs `sync:modx:schedule` before `sync:modx:finish`. A not-yet-published article is not in `docs/`, so its dates are set in MODX only.
- **Current state wins**: any row a run classifies re-derives its own entries (a re-save with a cleared date clears the entry); a due entry whose row is also in the run is not executed separately. `--full` rebuilds the list from MODX (`queryFuturePublishRows()` + all published rows).
- **Clock**: compared with `time() + server_offset_time` like MODX; the system setting is `0` — set `MODX_SERVER_OFFSET_TIME` (seconds) if it ever changes.
- **Timing**: an entry runs at the first sync *after* its time — any MODX save, a manual run, or the **daily 01:00 (Budapest) scheduled run** (`sync:modx:schedule`), whichever comes first. So the worst-case delay is under a day. GitHub cron is UTC-only: the workflow lists `0 22` and `0 23 * * *` and its `gate` job lets through the one that is 01:00 in `Europe/Budapest` (offset +0200 / +0100); the scheduled run has its own concurrency group so it can never cancel a pending save run. Log lines: `publish schedule: …`, `scheduled publish due: …`, `scheduled unpublish due: …`, `scheduled publish|unpublish: id=… at …`.
- The list is written after the content writes (in a transaction, re-read first), so a failed run keeps its due entries for the next run.

### Storage artifacts & retention

The sync writes three kinds of object into the Firebase Storage bucket:

| Object | Written by | Naming |
|--------|-----------|--------|
| `search/index-<ms>.json.gz` | `buildAndUploadSearchIndex()` ([`scripts/lib/search-index.mjs`](scripts/lib/search-index.mjs)) | **new object per sync** — the live URL lives in `meta/search.indexUrl` |
| `projections/slim-<ms>.json.gz` | `uploadProjectionSnapshot()` ([`scripts/lib/magazine-projection-snapshot.mjs`](scripts/lib/magazine-projection-snapshot.mjs)) | **new object per sync** — live URL in `meta/projections.snapshotUrl` |
| `receptsarok/catalog.json.gz` | `sync:rs-collections:apply` | fixed path, **overwritten in place** — does not accumulate |

The timestamped names are deliberate: the objects are uploaded `public, max-age=31536000, immutable`, so a fresh URL is what busts the CDN/browser cache. The cost is that every sync (including every MODX article save via `modx-doc-save`) adds ~10 MiB of index + ~1 MiB of snapshot, which is what filled the bucket with 3.5 GB of dead versions before retention existed.

**Retention** — `pruneVersionedObjects()` ([`scripts/lib/firebase-storage.mjs`](scripts/lib/firebase-storage.mjs)) runs at the end of both uploads, right after the `meta/*` doc points at the new URL. It deletes everything under the prefix **except**:

1. anything younger than `STORAGE_PRUNE_MAX_AGE_DAYS` (7 days),
2. the newest `STORAGE_PRUNE_KEEP_MIN` (2) versions, whatever their age,
3. the URLs currently referenced by `meta/search.indexUrl` / `meta/projections.snapshotUrl`,
4. the `indexUrl` in the **committed** `static/search-meta.json` (`deployedStaticIndexUrl()` reads it via `git show HEAD:…`).

Point 4 matters because the GitHub Actions workflow does **not** commit `static/search-meta.json` (only the three data JSONs), so the deployed `/search-meta.json` fallback — used by `resolveSearchIndexUrl()` and the client when the Firestore `meta/search` read fails — usually pins an older index. Pruning must not turn it into a 404. Commit a fresh `static/search-meta.json` occasionally to move that pin forward and release the old object.

Pruning **never throws**: a listing/delete failure logs `storage prune: … skipped` and the content sync continues.

### MODX `alapjav` snippet (live frontend)

[`scripts/modx/alapjav-snippet.php`](scripts/modx/alapjav-snippet.php) is the **live MODX site's** output modifier (`[*content:alapjav*]`): `A1c` → `A<sub>1c</sub>`, `m2 ` → `m<sup>2</sup> `, `B12`/`O2` subscripts, `®` → `<sup class="auto">®</sup>`. This repo does not deploy it — paste it into the MODX snippet `alapjav` by hand and clear the MODX page cache. The Magazin has its own string-based port (`alapjav` in `src/lib/modx/transform.ts`), which is unaffected by the problems below.

**Never round-trip the content through `DOMDocument::loadHTML()` / `saveHTML()`.** The DOM-based version that broke the live links (somewhere between 2026-03-13 and 2026-04-11, per archive snapshots) did three things: libxml2 percent-encodes `[` and `]` in `href`/`src`, so MODX no longer finds `[~id~]` (or `[(site_url)]`, `[*x*]`, …) and the link renders as `%5B~id~%5D` — those clicks show up in Simple Analytics as `/404/[~id~]`; its fallback `strip_tags()` deletes the text after a `<` that shares a text node with a token (`HbA1c<7%` → `HbA1c`, seen on live in `cikkek/diabetes/1004/…`, `1005/…`, `2206/…`, `2502/…`); and it rewrites the authored HTML (closes `<p>`, moves a `<th>` out of a `<td>`, decodes entities). The checked-in version splits the string into tags and text and changes only text outside `a`, `script`, `style`, `pre`, `code`, `textarea`, `sub` and `sup`, so tags and markup pass through byte for byte; running it twice gives the same result. Its replacement map is the original's, unchanged (so `(B12)` still becomes `( B12)` with a leading space, and `m2` is only replaced before a space).

Tested on PHP 8.5 (targeted cases plus every document body in `scripts/data/data.json`). For PHP 7.4.33 it was checked statically only — no 7.4 runtime was available: no syntax newer than 7.4, and every function it calls (`array_keys`, `array_values`, `array_sum`, `in_array`, `max`, `preg_match`, `preg_replace`, `preg_split`, `str_replace`, `strtolower`, `substr`) exists there.

### MODX `.htaccess`: relative-link crawler paths → 410

[`scripts/modx/htaccess-relative-link-artifacts.conf`](scripts/modx/htaccess-relative-link-artifacts.conf) is a block for the **live MODX site's** `.htaccess`. This repo does not deploy it: paste it by hand after `RewriteEngine On` and before the MODX friendly-URL rules (`!-f` / `!-d` → `index.php?q=$1`); placed after them it never runs. In the live file (2026-11-23) it sits after the http→https / non-www redirects and the `^(manager|assets|js|css|images|img)/` and image-extension `- [L]` exclusions, directly above `# For Friendly URLs` — so root assets, the manager and image requests never reach it. Tested on a local Apache 2.4 with that live `.htaccess` (mod_php lines removed, https redirect disabled): artifact paths → 410, real article / `junior/{ev}/cikkek/…` / recipe-group paths and existing files pass through, `/szerzo/…` still 301s. It answers paths in which a live root section appears below the root (`/cikkek/diabetes/1004/cikkek/diabetes/2604/clicks/hirek/…`) with `410 Gone` and a short text body from `ErrorDocument 410`, so MODX is not started. Existing files are never matched (`!-f`).

Why: the live templates write internal links without the leading slash, and a crawler that ignores `<base href="/">` keeps appending them on every MODX 404 page (see [Analytics](#analytics)). In the access log of 2026-10-31…11-23 this was ~325k of ~493k page requests (≈424k per 30 days), almost all from one crawler on a residential proxy network ("Mac Chrome/142" user agent, ~169k IPs). Each was a full MODX 404 render, which also loads Simple Analytics and the testdiabeteshu load-test iframe. A rendering bot (`X11 Linux Chrome/157`, `Referer: https://www.google.com/`, US browser timezone) hit the same paths, and it is the "US / google / 100% desktop" traffic in the MODX Simple Analytics dashboard; the 410 page has no analytics script, so it drops out there too.

The conditions are the mod_rewrite form of `isRelativeLinkArtifact` (`src/lib/magazine/relativeLinkArtifact.ts`) — **keep the two in sync** (adding a root section means editing both). Checked against all 329k distinct page paths in that log: 0 differences from the TypeScript rule; it blocks 327k requests that got 404, and the 826 blocked requests that got 200/301 back then all return 404 on live now.

**Relative file links (`…/assets/…` below the root).** The templates link files relatively too (`src="assets/cache/images/…"`), so the same kind of crawler requests `/cikkek/diabetes/1503/assets/cache/images/…png`: ~124.6k requests in that log (≈162k per 30 days), mostly a "Windows Chrome/120" bot on AWS addresses with the real article as `Referer`, plus `GoogleOther-Image`, `Googlebot-Video`, `msh-pdfmin`. `assets` is therefore in `LIVE_ROOT_SECTIONS`, and the block has a `!^/assets/` condition (the root file folder: its image cache has subfolders named `cikkek`, `receptsarok`, …; `isRelativeLinkArtifact` returns false for any path whose first segment is `assets`). On MODX, nested **images** (95%) still get Apache's own 1.2 kB 404 from the image-extension `- [L]` line before the block; the ~8.3k per 30 days other files (pdf, mp4, webm, js, css, svg, webp — before: a full MODX 404 render, 48 kB / 0.34 s) get the 410. Checked over all 379k distinct paths of that log (pages and files): block = TypeScript rule everywhere; the only newly blocked paths that got 200 are crawler junk under `/&szerzo=…`.

### Agent reminders

**When assisting the user, proactively remind them to run the relevant command if their task matches:**

| User situation | Remind them to run |
|----------------|-------------------|
| First deploy, new Firebase project, or empty article pages / 503 on `/api/search-meta` | `npm run sync:modx:full` then `npm run sync:rs-collections:apply` then `npm run sync:patika:apply` then `npm run verify:firestore-magazine` |
| Edited/published MODX article but live site still stale | `npm run sync:modx` or trigger GitHub Actions **Sync MODX to Firestore** (check MODX plugin + `magazin_github_token`) |
| Unpublished/deleted MODX article still visible on site | Should be automatic ([Unpublish / delete propagation](#unpublish--delete-propagation)) — check the plugin has all seven events checked and the GitHub Actions run fired. Repair: `npm run sync:modx` (incremental removes from Firestore) or `sync:modx:full` for orphan cleanup |
| Changed an article's alias (URL slug) → **two articles** now show (old + new URL) | Already auto-handled: next `sync:modx`/payload save deletes the stale old-path `docs/*`. If a leftover predates this fix, `npm run sync:modx:full` clears it. |
| `/keres` shows “index not available” but articles load | `npm run sync:modx:finish` |
| `/receptsarok` shows wrong category counts, `/keres` recipe hits missing nutrition/img, or category listing stale after `sync:recipes:apply` | `npm run sync:rs-collections:apply` (rebuilds `collections/rs-home`, `rs-{cat}`, `rs-teasers`) |
| `/patika` empty or pharmacy list outdated after editing `tables/elofizetok/patika` in Firestore | The editor can press **Patikalista frissítése** in FireCMS ([sync button](#firecms-sync-button-cms--github-actions)); locally `npm run sync:patika:apply` |
| After any sync, or debugging missing/wrong article counts | `npm run verify:firestore-magazine` |
| Firebase Storage quota climbing / old `search/index-*.json.gz` + `projections/slim-*.json.gz` piling up | `npm run storage:prune` (dry run) then `npm run storage:prune:apply`. Each sync already prunes; a backlog means the prune was added later or was skipped ([Storage artifacts & retention](#storage-artifacts--retention)) |
| New MODX `recept` article should redirect to Receptsarok but doesn't | Run `npm run sync:modx` — redirect + `free: true` are computed at sync time; commit updated `receptsarok-redirects.json` / `recipes.json` if changed locally |
| MODX `recept` linked in Receptsarok but still paywalled | Run `npm run sync:modx` (sets `free: true` on `recipes.json` + Firestore and rebuilds `collections/rs-home`); if counts still stale, run `npm run sync:rs-collections:apply` manually |
| Transform pipeline / collection query logic changed in code | `npm run sync:modx:full` (or incremental if only future edits matter) |
| User asks how content gets to production without Netlify rebuild | Explain MODX save → GitHub Actions `repository_dispatch` (modx-doc-save) → `sync:modx:payload` (MySQL-free); code deploys ≠ content deploy; receptsarok / patika data come from their own sync steps |
| Article byline shows only the author's **name** (no titulus/CV box) | Either the author record was auto-created by the sync and has no titulus/CV yet (`source: 'szerzo-tv'` — fill it in FireCMS, then the **Szerzőlista frissítése** button), or the `szerzo` TV value is a single word that creates no record (fix the TV value). For docs synced before 2026-12, `npm run authors:create-missing`. MODX chunks are **not** consulted any more |
| Edited an author in FireCMS but the site still shows the old text | The **Szerzőlista frissítése** button in FireCMS ([sync button](#firecms-sync-button-cms--github-actions)), or `npm run sync:authors:collection` locally — the site reads the `collections/authors` aggregate, which is rebuilt only by that command (plus a ≤60 s per-instance cache) |
| `/szerzok/{slug}` shows the profile but no articles | The composite index on `docs` (`authorSlugs` array-contains + `publishedon` desc) is missing or still building; the page degrades to profile-only on purpose. Create it in the Firebase console |
| MODX plugin dispatches but GitHub Action fails immediately (no MySQL errors) | Check PAT has Contents: write; check `MODX_SYNC_PAYLOAD` env is non-empty in the run |
| Saving in MODX returns **500** and no Action starts | The plugin died before the dispatch. It now wraps the whole handler in try/catch, so a runtime error is logged instead: **Reports → System Events**, source `FirestoreSync`. A 500 that survives that is a parse error in the pasted plugin code (the try/catch cannot catch it) or a PHP fatal — check the server's PHP error log (cPanel → Errors), and verify the pasted code ends with the final `}`. Quick unblock: untick the plugin's events (or disable it) and sync with `npm run sync:modx` |
| `doc.tv.egyesulet` missing on old articles after enabling TV 31 | Run `npm run sync:modx:full` to backfill all existing docs |
| Re-saved a single **`recept`** article and its content / pageimage didn't change on the live recipe | Already auto-handled: `sync:modx*` re-derives the matched recipe and patches changed fields ([Existing-recipe update on re-save](#existing-recipe-update-on-re-save)). If it didn't apply, check the recipe's `sourceModxId` matches the doc id (a recipe another doc authored is skipped) and that it isn't a collection split. |
| Re-saved a MODX **recipe collection** (or fixed the recipe parser) but recipe content / per-recipe images didn't change | The auto-update path covers **single** recipes only; **collection splits** (>1 recipe per doc) and parser-fix backfills stay manual. New docs → `npm run recipes:dedupe:manual`; existing recipes after a parser fix / collection re-save → `npm run recipes:backfill-content:apply` then `npm run sync:recipes:apply` |
| Re-saved a single **`recept`** MODX article but it didn't appear in the Receptsarok | `sync:modx*` auto-creates it **only when its category resolves** (see [No existing match → sync-create](#no-existing-match--sync-create-new-recipe)). Unresolved → check `scripts/data/magazin-recipe-category-review.json` for a queued `{…,category:""}` row, fill the category, re-save the article. Also verify the doc has **exactly one** tag `recept` (extra tags disqualify it). |
| Article's "További receptek" link list changed but the widget on the recipe page still shows old/4 similar recipes | `npm run recipes:backfill-content:apply` + `npm run sync:recipes:apply` (recipe `linkedModxIds`); magazine doc side needs `npm run sync:modx` (incremental, re-save) or `sync:modx:full` (backfill all) |
| Editorial recipe hub (e.g. `cikkek/hypertonia/1601/nyari-gyumolcsok`) or its sibling recipes show tag-based "similar" instead of the group's recipes | `doc.related` / `recipe.relatedCards` are computed by `scripts/lib/related-recipe-cards.mjs`. Backfill recipes with `npm run recipes:backfill-related:apply` + `npm run sync:recipes:apply`; backfill all `doc.related` with `npm run sync:modx:full` (both are also written/refreshed on every incremental `sync:modx`). |
| A **non-recipe** article shows "Kapcsolódó receptek a Receptsarokban" with its issue's recipes | Tier 3 (`getSiblingReceptModxIds` / `docRelatedKeys`) takes a sibling only on a shared **folder below the issue** or a **link from the doc's body**. A leaf's path-parent is its issue folder (`cikkek/diabetes/2501`), so with neither signal every article in an issue inherits that issue's recipes. Both signals are string tests placed **before** the `parent ==` query, so a plain article costs zero Firestore reads here instead of one read per sibling. |
| Same recipe shows up twice under different years (title duplicate) | `npm run recipes:dedupe:internal` (review audit) → `:apply-local` → `sync:recipes:apply` → `sync:rs-collections:apply`; winner = real author > video > nutrition > year |
| Recipe year looks wrong (e.g. 2001) | MODX paths carry YYMM issue codes, never four-digit years — fix the recipe's `year` in `recipes.json`, re-sync (old `{year}-{id}` doc is deleted as orphan), then check `receptsarok-redirects.json` + the article's `doc.redirect` in Firestore for the stale year |
| Recipe data changed but dev server still shows old recipes / deleted recipe still renders | Restart the dev server — `getRecipes()` is memoized per process. On restart the dev server re-scans Firestore only when `meta/recipesUpload.revision` differs from the local `.recipes-rev.json` sidecar |
| Manually edited a `recipes/*` doc in the Firestore console and `sync:recipes:apply` says "0 changed" | The diff baseline (`meta/recipesUpload`) can't see console edits — run `npm run sync:recipes -- --apply --force` (full rewrite + orphan re-scan) |
| Meal planner shows stale recipes / wrong free flags after a sync | `sync:rs-collections:apply` re-uploads the slim catalog (`receptsarok/catalog.json.gz`); clients cache it for 1h (`Cache-Control: private, max-age=3600`) |
| Meal planner works locally but breaks **only on Netlify** ("Nem sikerült betölteni az étlaptervezőt"), `/api/receptsarok/recipes` fails with `net::ERR_CONTENT_DECODING_FAILED` | The endpoint must **decompress** the Storage gzip (`gunzipSync`) and return plain JSON — never forward raw gzip bytes with a manual `Content-Encoding: gzip` header. Netlify Functions' Lambda-style transport mangles binary bodies for non-binary Content-Types, so the browser's gunzip fails; local Vite dev/preview forgives it, hiding the bug. Let Netlify's CDN do the compression. This class of bug reproduces locally **only** through the real bundled function — run `netlify serve` (launch config `magazin-netlify-serve`), not `npm run dev` / `vite preview` |
| Meal planner intermittently fails with `{"error":"Invalid token"}` (401) even for a signed-in subscriber — often only on Netlify / after a cold start | Not a real auth problem: `requireReceptsarokSubscriber` calls `getAuth().verifyIdToken()` **first**, but the admin app is only `initializeApp()`-ed lazily via `getAdminDb()` (the `db` proxy / `getAdminBucket()`). The token path never touches `db` (dev/trial returns early), so on a cold serverless instance whose first admin call is this endpoint, bare `getAuth()` throws "The default Firebase app does not exist" and the generic `catch` masks it as `Invalid token`. Fix: verify via `getAdminAuth()` (in `firebase-admin.ts`), which calls `getAdminDb()` first to guarantee init. Works locally in warm `vite dev` because an earlier `db`-touching request already initialized the app in shared module state |
| Saved a newsletter in MODX (under „Hírlevelek”) but it is not in FireCMS „Hírlevelek” | Only saves made **after** the plugin update (parent 2 in `magazin_evoIsMagazineCandidate`) dispatch; re-paste the plugin in the MODX manager if needed, then re-save. Older newsletters are not imported on purpose. Check the run log for `newsletters: written 1` |
| Newsletter export has too few / too many recipients | It reads `tables/elofizetok/hirlevel` as is. Refresh the MODX part with `npm run import:hirlevel` (dry run) then `npm run import:hirlevel:apply` |
| Editor (non-developer) changed something in FireCMS and asks how to get it live | The **Szinkron indítása / …frissítése** button on that collection's page — see [FireCMS sync button](#firecms-sync-button-cms--github-actions). If it answers 403, their e-mail is missing from `CMS_SYNC_ADMIN_EMAILS`; if 503, `GITHUB_SYNC_TOKEN` is not set on Netlify |
| Article's recipe redirect points at a 404 | Manifest entry's `{year}-{id}` no longer exists in `recipes.json` — fix the entry, and update `doc.redirect` on `docs/{encodedPath}` (not the legacy numeric-id doc) |
| New MODX recipe article redirects to **another, unrelated recipe** (typically the article it was duplicated from), and re-saving it in MODX changes nothing | The stale `doc.redirect` in Firestore is `resolveReceptsarokRedirect`'s fallback and outranks the dynamic match forever — see [the sticky-fallback note](#magazine--receptsarok-redirects-storage--processing). Add the right entry to `receptsarok-redirects.json` (`appendRedirectsManifest` — `modxContentId` + article `path` + target `{year, id}`), run `npm run sync:modx:refresh-redirects:apply`, then `applyModxLinkedRecipeFreeFlags` (sets `free: true` + `sourceModxId` when unset) and `npm run sync:rs-collections:apply`. Symptom of the same root cause: the correct recipe stays paywalled, because the free flag follows the redirect. If the wrong target got the article's text (`receptsarok update skipped … different recipe` in new logs; older damage shows as `sourceModxId` = the article on a recipe by another author): restore its fields from git history, delete its `sourceModxId`, and create the article's own recipe with a non-colliding id (`buildRecipeFromModxDoc` with an explicit `id`) — e.g. 2026-12-07: doc 4156 → new `2024-zselatinos-joghurttorta`, doc 2447 → new `2018-toltott-paprika`. Often the article's own recipe already exists but is unpublished (an earlier same-title dedupe loser) or another article claimed it: then retarget the manifest entry (fix its `path` too if the MODX doc was moved — doc 4510 still carried the alias it was duplicated from), drop `published: false`, put each `sourceModxId` back on its own article (2026-12-07: docs 1509, 2072, 2219, 4510; doc 1690 → `2016-vanilias-meggyleves`, with `2013-meggyleves` restored to Szálka Brigitta's „Meggyleves” from `d99c5c6^`). The same-title dedupe keeps such pairs apart by ingredients. Commit `d99c5c6` (2026-08-25) had overwritten 10 more original recipes with another article's title, author and content; fixed 2026-12-07 the same way — original restored from `d99c5c6^`, each article given its own recipe under its alias + issue year (e.g. `2015-sutotokleves` ← restored, doc 1290 → new `2014-barsonyos-gyomberes-sutotokleves`). An article can also redirect to its **own but unpublished** recipe (hidden by the May 2026 MODX + Receptsarok merge with no same-titled replacement): drop `published: false` (2026-12-08: docs 2684, 3542, 3867). Find such damage by an ingredient-list change sharing < 50% between consecutive `recipes.json` versions; a same-title, same-author change (e.g. 2024-kokuszos-joghurt) is the article's own re-derive, not damage. Afterwards `recipes:backfill-related:apply`, write the changed recipes' `relatedCards` to Firestore, `sync:rs-collections:apply`, `sync:modx:finish`. **Commit and push the manifest fix promptly**: the save-triggered GitHub Actions sync (`.github/workflows/sync-modx-to-firestore.yml`) runs the pushed `origin/main` manifest and rewrites `docs.redirect` from it on the next MODX save — on 2026-12-08 one save reverted 16 locally fixed redirects; re-running `sync:modx:refresh-redirects:apply` restores them |

Do **not** suggest `npm run build` to refresh article text — content updates come from the sync worker, not the SvelteKit build.

---

## FireCMS sync button (CMS → GitHub Actions)

**Files:**
- `src/routes/api/admin/cms-sync/+server.ts` — the trigger endpoint (this repo)
- `.github/workflows/cms-sync.yml` — the workflow it dispatches (this repo)
- `../firecms/src/sync/{syncTargets.ts,syncApi.ts,SyncActions.tsx}` — the button (FireCMS repo)

**The problem it solves.** FireCMS edits Firestore *directly*, but the site renders **precomputed** read paths — `collections/{slug}` + `collections/home` (gyűjtőoldalak), `collections/authors`, `collections/rs-*`, `collections/patika`, the MiniSearch index, `meta/stats.siteConf` (SEO fields + ad banners). Until a rebuild script runs, a CMS edit is invisible on the site (an author's new CV, a recipe's new title, a pharmacy row). The collection docs used to just *tell* the editor to run an npm command in this repo; the button runs it for them.

**Flow**: FireCMS button → `POST {site}/api/admin/cms-sync` with the editor's Firebase ID token → endpoint verifies the token + authorises → `workflow_dispatch` on `cms-sync.yml` → workflow runs the sync scripts with `FIREBASE_ADMIN_KEY` → whole-site Netlify purge. The endpoint only *dispatches*: the rebuild takes minutes and needs the service-account key, neither of which fits a Netlify function, so it returns `202` with the workflow's run-list URL and the CMS shows "Szinkron elindítva".

### Targets

The target names are one vocabulary shared by three files — `syncTargets.ts` (CMS), `SYNC_TARGETS` in the endpoint, and the `targets` input of the workflow. Adding one means touching all three.

| Target | Runs | Wired to (FireCMS collection) |
|---|---|---|
| `magazine` | `npm run sync:modx:finish` | `docs` (Magazin cikkek) |
| `authors` | `npm run sync:authors:collection` | `authors` (Szerzők) |
| `rs-collections` | `npm run sync:rs-collections:apply:firestore` | `recipes`, `categories` |
| `patika` | `npm run sync:patika:apply` | `patika` |
| `site-conf` | `npm run sync:site-conf:apply` | `config` (Configuration) + its `banners` subcollection |

`rs-collections` deliberately uses the **`--from-firestore`** variant: the default reads the repo's `recipes.json`, which would rebuild the listings from the *pre-edit* data. Note the button does **not** write the CMS edit back into `recipes.json` — that still needs `npm run sync:recipes -- --apply --force` locally, or the repo copy will re-overwrite Firestore on the next recipe sync.

### Config

| Env var | Where | Purpose |
|---|---|---|
| `GITHUB_SYNC_TOKEN` | Netlify (this site) | PAT with **Actions: write** on `vhollo/magazin`. Without it the endpoint answers `503 Not configured`. |
| `GITHUB_SYNC_REPO` / `GITHUB_SYNC_REF` | Netlify, optional | Default `vhollo/magazin` / `main`. |
| `CMS_SYNC_ADMIN_EMAILS` | Netlify | Comma-separated editor allowlist. **Fails closed** — with neither this nor an `admin`/`cmsSync` custom claim on the user, every request is `403`. |
| `CMS_SYNC_ALLOWED_ORIGINS` | Netlify, optional | CORS allowlist; defaults to `https://diabetes-hu.web.app`, `https://diabetes-hu.firebaseapp.com`, `localhost:5172/4172`. The CMS is on a different host, so an origin missing here fails the browser preflight, not the auth check. |
| `VITE_SYNC_API_URL` | FireCMS `.env` | Endpoint override; defaults to `https://www.diabetes.hu/api/admin/cms-sync`. |

The workflow needs the same secrets the other sync workflows use: `FIREBASE_ADMIN_KEY`, `FIREBASE_STORAGE_BUCKET`, and optionally `NETLIFY_SITE_ID` + `NETLIFY_ACCESS_TOKEN` (the production project's, see the `PHASE` note above).

### Notes

- **Save first.** The workflow reads Firestore, so an unsaved form is not part of the sync. The button is exposed both in the collection toolbar (`Actions`) and in the entity form header (`entityActions`, `collapsed: false`).
- **Purge waits 65 s.** The site keeps `meta/stats`, `collections/authors` and `collections/rs-home` in a 60 s per-instance cache (`getSiteStats`, `authorsCache`, `getReceptsarokHome`). Purging right after the rebuild let an instance that read the old doc just before re-render a page in the next minute, and the CDN then kept that stale page for 24 h. The `Wait for the site's 60 s caches to expire` step sleeps past the TTL first — keep it above those TTLs if they change. The same TTL is handled in `sync-receptsarok-patika.yml` (same wait step, skipped for a patika-only run) and in the MODX sync (`repurgeAfterSiteCaches()` in `scripts/lib/netlify-purge.mjs`: purge at once, then again after 65 s). All three use `SITE_CACHE_TTL_WAIT_MS` / `CACHE_TTL_WAIT_SECONDS` = 65.
- **Runs are serialised** (`concurrency: cms-sync`, never cancelled) — two editors pressing the button queue up instead of racing on the same aggregate docs.
- **`docs` edits are still overwritten by MODX.** The `magazine` target refreshes the *derived* artifacts from whatever is in Firestore; the next `sync:modx` still replaces the doc body from MODX. That warning stays on the collection.

---

## Netlify costs (credit plan)

The production project `testdiabeteshu` (team `diabetes-hu`) is on Netlify's credit-based plan: **2 credits / 10 000 web requests** (every request: HTML, JS, CSS, images, redirects, `__data.json`, CDN cache hits too), **20 credits / GB** bandwidth, **10 credits / GB-hour** function compute, **15 credits per successful production deploy** (failed deploys and rollbacks are free). When the credits run out every project of the team is paused (`503 usage_exceeded`). The dev project `diabeteshu` is on the legacy Starter plan, where none of this is metered. The goal (2026-12) is under 300 credits a month after launch.

**Measured during the MODX load test (iframe of every live page view), 2026-11-17 → 12-16:** 928 788 requests = 186 credits, 9.64 GB-hours = 96, 3.88 GB = 78, 8 deploys = 120; 480 in all. A 24-hour Observability sample (~33 k requests): 58% JavaScript, 10% CSS, 8% HTML, 5% SVG, ~19% without a content type (redirects, 304 revalidations); 75% browsers, 25% crawlers + AI agents, and those crawlers fetch JS/CSS too (rendering crawlers). Crawler cache status: 77% hit, 16% miss (function runs), 7% N/A.

What keeps the cost down (2026-12-16):

1. **One JS and one CSS file for the whole app** — `kit.output.bundleStrategy: 'single'` in `svelte.config.js`. A first page view used to load ~41 chunk/CSS files (45 requests with the HTML and logos); now it is the HTML, `bundle.*.js` (~147 KB brotli), `bundle.*.css` (~24 KB) and the logo SVGs, all under `/_app/immutable/` (browser-cached for a year, the same files on every route). The bundle holds every route's code, so a first visit downloads somewhat more bytes; at 20 credits / GB that costs far less than the ~40 saved requests. Client-side navigation then costs one `__data.json` request.
2. **Logos are Vite imports** (`src/lib/assets/logo-diabetes.svg`, `icon-on-secondary.svg`, `icon.svg` in `Nav.svelte` / `Footer.svelte`), so they get hashed immutable URLs instead of `static/` files served with `max-age=0, must-revalidate` (one revalidation each per page view). Not inlined: the 17 KB logo would add ~4 KB (gzip) to every HTML response, crawler pages included. The `static/` copies stay for the favicon links in `app.html`, `og:image` fallbacks and outside links; `_headers` gives `/icon.svg`, `/icon.png`, `/apple-touch-icon.png` a week of browser cache. The header shows one `<img>` for the full logo (`md:max-lg:hidden`) — a hidden `<img>` is still downloaded, so do not duplicate it per breakpoint.
3. **`data-sveltekit-preload-data="tap"`** in `app.html` (was `hover`): a link only preloads on mousedown/touchstart, so moving the mouse over links no longer fires `__data.json` requests for pages that are never opened.
4. **Cache tags and targeted purges.** [`src/hooks.server.ts`](src/hooks.server.ts) adds `Netlify-Cache-Tag` to every response that carries `Netlify-CDN-Cache-Control`: its path tag (`pathCacheTag` in [`src/lib/magazine/cacheTags.js`](src/lib/magazine/cacheTags.js), shared with the sync scripts — percent-encoded, lower-case, so a raw `doc.path` and a request pathname give the same tag) and, unless the route shows only its own document, `nav`. Own-document routes (`OWN_DOCUMENT_ROUTES`): `/[...path]` when the path is not a collection slug (articles, and the cached redirects for missing / moved paths), `/receptsarok/[year]/[id]`, `/kviz/[...id]`, `/patika`, the legal pages, `/404/[...path]`; everything else cached (home, collection pages, `/keres`, `/api/search-meta`, `/szerzok`, `/szerzok/[slug]`, Receptsarok listings) is `nav`. A `__data.json` request shares its page's tag (`event.url` is the page URL). A save-triggered MODX sync purges the changed paths + `nav` (see [Commands](#commands) › Optional env); before, each of its ~6 runs a day asked for a whole-site purge (which, see the secrets note below, reached the dev project, not production, until 2026-12-16). **Trade-off:** an unchanged article or recipe page shows site-wide data that changed in a save-triggered run — the article / recipe counts in the search box, another article's new title or image in its „Kapcsolódó cikkek” cards, a new article missing from them — until the nightly 01:00 sync purges the whole site (at most a day, the same as the old 24 h `s-maxage`). The FireCMS sync button (`cms-sync.yml`: magazine docs, authors, Receptsarok listings, patika, banners) and `sync-receptsarok-patika.yml` still purge the whole site. Quizzes have no sync target (`getKviz` reads live with a 60 s cache), so an edited quiz page now shows up after the nightly purge instead of the next MODX save. **No `ETag` on CDN-cached responses** (the same hook deletes it). With one, SvelteKit answered Netlify's revalidation of a purged or expired but unchanged page (`If-None-Match`) with a bare 304 that lacks `Netlify-CDN-Cache-Control`; Netlify then kept the entry stale and ran the function on **every** request (`"Netlify Durable"; fwd=stale; fwd-status=304`, reproduced on both projects 2026-12-16 after a tag purge; an expired recipe page had been served stale for 3 days the same way). Without the ETag the revalidation gets a full 200 and the entry is fresh again. Uncached routes (`/kviz/tabella`, …) keep SvelteKit's ETag / 304 for the browser. **Do not purge production before this is deployed.**

**GitHub secrets (checked 2026-12-16):** the save-triggered sync's tag purge (`202`, 39 tags) did not reach `testdiabeteshu` — its home page stayed cached — while the same purge from the local `.env` production pair worked at once. `NETLIFY_SITE_ID` / `NETLIFY_ACCESS_TOKEN` were last set 2026-05-22 / 06-24, before the production project existed, so they most likely point at the dev project: the workflows have never purged production, which only refreshed on deploys and the 24 h `s-maxage`. **Fixed 2026-12-16 12:27 UTC:** both secrets now hold the production pair from the local `.env` (the same pair purged production in a test that day). From then on `sync-modx-to-firestore.yml`, `cms-sync.yml` and `sync-receptsarok-patika.yml` purge `testdiabeteshu`; the dev project `diabeteshu` is no longer purged by any workflow (it refreshes on deploys and the 24 h `s-maxage`; purge it by hand with `PHASE=dev` if needed).

New cached route: decide whether it lists other pages; if it shows only its own document, add its route id to `OWN_DOCUMENT_ROUTES`, and make sure whatever rewrites it puts its path in the purge list.

Not done (open options): after launch the crawler traffic that now reaches MODX (Nov 2026 log: ~424 k relative-link artifact requests, ~103 k declared crawlers, ~24 k Chrome prefetch per 30 days) moves to Netlify — each request is billed even when answered by `_redirects`. Options: `robots.txt` rules for SEO crawlers (Semrush, Ahrefs, DotBot), asking Netlify support whether Firewall traffic-rule blocks are billed (the docs do not say), a free Cloudflare proxy in front of Netlify (caches and filters bots, but a second CDN to purge), and a smaller hydration payload (the related-card objects carry every field; ~half of an article's HTML is the SvelteKit data script).

## Data Flow Summary

1. **Site Configuration**: `config/site` + its resolved banners, precomputed into `meta/stats.siteConf` by `sync:site-conf` (FireCMS sync button) and taken from the root layout's `meta/stats` read (see [Ad banners](#ad-banners)); available to all routes as `data.conf`
2. **Documents**: Firestore `docs/` + `collections/` via `$lib/magazine/firestore` (synced from MODX by `npm run sync:modx*`). Magazine recipe redirects: manifest `src/lib/data/receptsarok-redirects.json` + sync → `doc.redirect` on path-encoded docs → SSR 308 (see [Magazine → Receptsarok redirects](#magazine--receptsarok-redirects-storage--processing)).
3. **Authors**: Firestore `authors/{slug}` (FireCMS-owned) → `collections/authors` aggregate, cached per instance (`src/lib/magazine/authorsCache.ts`); articles link by slug via `doc.authorSlugs` (see [Authors](#authors-authors-collection-szerzok))
4. **Quizzes**: Loaded from Firestore via `getKviz()`
5. **Scores**: Stored in Firestore at `kviz/{quizId}/scores/{uid}` (subcollection under each quiz document, stores `name`, `email`, `score`, `date` to the actual quiz/scores table)
5a. **Newsletter subscribers**: `/hirlevel` action writes/deletes `tables/elofizetok/hirlevel/{lowercased email}` (admin SDK) after relaying to Netlify Forms (see [Newsletter Route](#newsletter-route-hirlevel))
6. **Recipes**: SSR via `$lib/receptsarokFirestore` (`collections/rs-home`, `collections/rs-{category}`, `recipes/{year}-{id}` detail). `/keres` recipe teasers come from the search index itself (zero reads). Root-layout counts come from one `meta/stats` read. Populated by `sync:recipes:apply` (diff-based via `meta/recipesUpload`) + `sync:rs-collections:apply` (hash-skip via `meta/rsCollections`, slim catalog → Storage). Magazine `sync:modx` maintains `meta/projections` Storage snapshot + incremental search index (not full-catalog Firestore reads each run).
7. **Search**: Client-side MiniSearch index from Firebase Storage (`/keres`; meta via `/api/search-meta`)
8. **Navigation**: 
   - **Nav1** (Primary): Main menu with direct links and dropdowns (`nav1.js`); includes Receptsarok link
   - **Nav2** (Secondary): Categorized content sections (`nav2.js`)
   - Used for route matching and title generation
   - Active state highlighting based on current route

---

## Key Libraries & Services

- **SvelteKit**: Framework
- **Firebase**: Authentication and Firestore database
- **MiniSearch**: Full-text search
- **Shopify Buy Button SDK**: E-commerce integration
- **Marked**: Markdown parsing for quiz descriptions and the legal pages (`docs/jogi/*.md`, see [Legal pages](#legal-pages-impresszum-adatkezelesi-tajekoztato-felhasznalasi-feltetelek-and-footer))
- **Netlify Forms**: Form submission handling

---

## MCP Servers & AI Assistant Integration

This project is configured with three MCP (Model Context Protocol) servers available to Claude and Cursor agents. These servers provide real-time documentation, validation, and analysis tools for key libraries and services.

### Available MCP Servers

#### 1. Svelte MCP Server (`svelte`)

**Configuration:**
```json
{
  "command": "npx",
  "args": ["-y", "@sveltejs/mcp"]
}
```

**Purpose**: Provides Svelte 5 documentation, component validation, and code analysis.

**Tools & Resources**:
- `svelte-docs`: Look up Svelte 5 API documentation and best practices
- `analyze-svelte`: Validate and analyze `.svelte` component files
- Access to official Svelte documentation and examples

**When to Use**:
- Creating or editing `.svelte` components (e.g., `Nav.svelte`, `+page.svelte` routes)
- Creating or editing `.svelte.ts` / `.svelte.js` modules
- Looking up Svelte 5 API features (runes, bindings, event handling, lifecycle)
- Validating component structure and reactivity
- Understanding Svelte best practices for performance and maintainability

**Example Use Cases**:
- "How do I use the new Svelte 5 runes for state management?"
- "Validate this component's reactivity patterns"
- "What's the best way to handle form bindings in Svelte?"

---

#### 2. Firebase MCP Server (`firebase`)

**Configuration:**
```json
{
  "command": "npx",
  "args": ["-y", "firebase-tools@latest", "mcp"]
}
```

**Purpose**: Provides Firebase documentation, CLI commands, and deployment guidance.

**Tools & Resources**:
- `firebase-docs`: Firebase SDK and services documentation
- `firebase-cli`: Firebase CLI command reference and usage
- Authentication, Firestore, Realtime Database, Functions, Hosting, Storage guidance

**When to Use**:
- Working with Firebase Authentication (Google Sign-In, Email Link Auth)
- Querying or managing Firestore database (`docs/`, `collections/`, `kviz/`, `recipes/`)
- Firebase Storage operations (image uploads, search index hosting)
- Understanding Firestore security rules and data structure
- Debugging Firebase-related issues (auth state, data loading, permissions)

**Example Use Cases**:
- "How do I query Firestore with specific filters?"
- "What's the best way to structure a Firestore subcollection for quiz scores?"
- "How can I implement a listener for real-time updates from Firestore?"
- "How do I upload files to Firebase Storage?"

---

#### 3. Daisy UI MCP Server (`daisyui`)

**Configuration:**
```json
{
  "command": "npx",
  "args": ["-y", "mcp-remote", "https://gitmcp.io/saadeghi/daisyui"]
}
```

**Purpose**: Provides Daisy UI component documentation, Tailwind configuration, and design system reference.

**Tools & Resources**:
- `daisyui-components`: Complete Daisy UI component library documentation
- `tailwind-config`: Tailwind CSS configuration and utilities
- HTML/CSS examples for all Daisy UI components
- Theming and customization options

**When to Use**:
- Building or styling UI components (buttons, cards, modals, forms, dropdowns)
- Implementing responsive layouts and grids
- Creating navigation menus and dropdowns
- Styling quiz components, recipe cards, and article layouts
- Applying Daisy UI themes and color schemes
- Understanding available Tailwind classes and responsive breakpoints

**Example Use Cases**:
- "How do I create a dropdown menu with Daisy UI?"
- "Show me the Daisy UI card component structure"
- "What's the best Daisy UI component for a search input?"
- "How do I customize button styles with Daisy UI?"
- "How can I create a responsive grid layout for recipe cards?"

---

### How Agents Use These MCP Servers

When an agent (Claude or Cursor) works on this project, it can automatically access these MCP servers to:

1. **Validate Code**: Check Svelte component syntax and patterns
2. **Lookup Documentation**: Get real-time API docs for Svelte 5, Firebase, and Daisy UI
3. **Provide Examples**: Retrieve working code examples from official docs
4. **Offer Best Practices**: Reference recommended patterns for each technology
5. **Troubleshoot Issues**: Get guidance on common problems and solutions

### Project-Specific MCP Usage Guidelines

**For Svelte Components**:
- Always use the Svelte MCP server when creating/editing `.svelte` files
- Validate component reactivity and event handling patterns
- Check for performance best practices (memoization, deduplication)

**For Firebase Operations**:
- Use the Firebase MCP server when implementing authentication flows
- Reference Firestore schema design and subcollection patterns
- Look up security rules and data validation strategies

**For UI Development**:
- Use Daisy UI MCP for styling magazine articles, cards, and navigation
- Reference component patterns for recipe cards, quiz forms, and pharmacy listings
- Ensure consistent theming across responsive breakpoints

---

## Route Priority

Routes are matched in this order:
1. Exact routes (`/`, `/kviz`, `/keres`, `/patika`, `/elofizetes`, `/receptsarok`, `/hirlevel`, `/szerzok`, and the legal pages `/impresszum`, `/adatkezelesi-tajekoztato`, `/felhasznalasi-feltetelek` — before these routes existed, `/adatkezelesi-tajekoztato` fell through to `/[...path]` and was redirected to `/keres`)
2. Receptsarok dynamic routes (`/receptsarok/[category]`, `/receptsarok/[year]/[id]`)
3. Quiz dynamic routes (`/kviz/[...id]`)
4. Missing-page endpoint (`/404/[...path]`, `+server.ts`) - bare 404 HTML for iframe misses and relative-link artifacts; no analytics script for the latter (see [Analytics](#analytics))
5. Catch-all route (`/[...path]`) - handles collections and individual documents

---

## Local dev servers (`.claude/launch.json`)

| Config | Command | When to use |
|---|---|---|
| `magazin-dev` | `vite dev` (port 5180) | Everyday work — fast HMR. Runs endpoints in the Vite server, which is forgiving about response bodies (`dev === true`, so subscriber/paywall checks are bypassed — any signed-in user gets full access). |
| `magazin-dev-https` | `npm run dev:https` (port 5181, `https://localhost:5181`) | Same as `magazin-dev`, but over HTTPS — for features that need a secure origin (e.g. testing OAuth sign-in from another device on the LAN). `dev:https` sets `DEV_HTTPS=1`; `vite.config.ts` then adds `@vitejs/plugin-basic-ssl` (1.x — the 2.x line needs Vite 6+), which serves a self-signed certificate, so the browser shows a one-time warning. Without the variable the plugin is not loaded. |
| `magazin-build-preview` | `vite preview` (port 5192) | Serves the last `npm run build` output (single JS/CSS bundle, hashed logo SVGs) with the SvelteKit server — for counting the requests a page view makes in production. Not the Netlify function transport (use `magazin-netlify-serve` for that) and no CDN cache. |
| `magazin-netlify-dev` | `netlify dev` (port 5190) | Vite behind the Netlify dev proxy (redirects/headers/edge). Still the Vite server under the hood, so it does **not** reproduce the function transport. |
| `magazin-netlify-serve` | `netlify serve` (port 5191) | **Reproduces production behavior locally** — builds and runs the real bundled Netlify Function (`sveltekit-render`) through the Lambda-style transport. Use this to catch bugs that only surface on Netlify (e.g. binary/`Content-Encoding` response handling — see the `ERR_CONTENT_DECODING_FAILED` troubleshooting row). Needs a `build` first and reads `.env`. |
| `firecms-dev` | `npm --prefix ../firecms run dev` (port 5172) | The sibling FireCMS admin (`../firecms`, needs its `node_modules`: `npx yarn@1.22.22 install` there). Signing in needs a staff account, so test helpers such as the newsletter export builder can also be imported directly as Vite modules (`await import('/src/newsletter/exportNewsletter.tsx')`) from the page. |

Rule of thumb: if a change touches how a server endpoint **serializes its response** (encoding, binary bodies, streaming, headers), verify with `magazin-netlify-serve` — plain `vite dev`/`preview` will happily pass while production breaks.
