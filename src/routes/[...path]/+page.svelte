<script module>
  import Cards from "$lib/components/Cards.svelte";
  import Search from "$lib/components/Search.svelte";
  import Nav2 from "$lib/components/Nav2.svelte";
  import ReadingLayout from "$lib/components/ReadingLayout.svelte";
  import ContentHeader from "$lib/components/ContentHeader.svelte";
  import { bannerSlotCount } from "$lib/bannerSlots.js";
  import BannerTop from "$lib/components/BannerTop.svelte";
  import ArchiveNotice from "$lib/components/ArchiveNotice.svelte";
  import { isArchivedDoc } from "$lib/archiveNotice";
  import ReceptsarokWidget from "$lib/components/ReceptsarokWidget.svelte";
  import AuthorSignature from "$lib/components/AuthorSignature.svelte";

  import { nav2 } from "$lib/nav2.js";
  // Fallback page-title lookup (see `matchingSubcat` below): supplies human titles
  // for collection slugs that aren't in nav2. The 'carousel' key is historical –
  // these labels used to back the home Carousel (now the Hero); they're kept here
  // only so /s-o-s and /gyermekvallalas still resolve a title.
  let copycats = JSON.parse(JSON.stringify(nav2));
  copycats["carousel"] = {};
  copycats["carousel"]["Segítség, cukorbeteg vagyok!"] = "/s-o-s";
  copycats["carousel"]["Gesztációs diabétesz"] = "/gyermekvallalas";
  copycats["carousel"]["Receptek"] = "/receptek";
  copycats["carousel"]["Táplálkozás"] = "/taplalkozas";
  copycats["carousel"]["Klubok, Egyesületek"] = "/hirek";
  copycats["nav1"] = {};
  copycats["nav1"]["Hírek"] = "/hirek";
  // Collection slugs reachable only from outside nav2 (e.g. the Hero's "Kezdje
  // itt" entry points) – without a title here the listing hero renders a blank
  // <h1> and the <title> tag falls back to the bare sitename.
  copycats["extra"] = {};
  copycats["extra"]["Diabetes Junior"] = "/junior";
</script>

<script>
  // @ts-nocheck
  import { afterNavigate } from "$app/navigation";
  import { browser } from "$app/environment";
  import { tick } from "svelte";
  export let data;

  import { ads } from "$lib/ads.js";
  $: conf = data.conf;
  $: prominent = conf.side_banners.filter((sb) => sb.prominent);
  // console.log('conf.side_banners',conf.side_banners)

  // let docstitle
  // console.log('[path]', data.doc.related)

  $: doc = data.doc;
  $: docs = data.docs;
  $: archived = Boolean(doc.id) && isArchivedDoc(doc);
  // $: console.log('docs.count', data.docs.count)
  // $: if (doc.id) console.log(doc.tv)

  /* let win, pagenum = 1, volume = 18, docs = []
  afterNavigate(() => {
    pagenum = win?.location.hash.replace('#', '') || 1
    docs = data.docs.slice(0, volume * pagenum)
  })
  const _pagenum = () => {
    pagenum++
    docs = data.docs.slice(0, volume * pagenum)
    // if (volume * pagenum >= data.docs.length) pagenum = 0
    replaceState('#'+pagenum);
    // console.log(pagenum)
  } */

  $: pubdate =
    doc && new Date(doc.publishedon * 1000).toLocaleDateString("hu-HU");
  $: editdate =
    doc && new Date(doc.editedon * 1000).toLocaleDateString("hu-HU");
  // $: console.log('editedon',doc.editedon)
  // $: console.log('publishedon',doc.publishedon)

  /* $: if (doc.path == 'keres') {
      copycats['keres'] = {}
      copycats['keres'][doc.title] = '/keres'
      // console.log(doc.path)
    } */

  let matchingSubcat = null;

  $: Object.keys(copycats).forEach((cat) => {
    Object.keys(copycats[cat]).forEach((subcat) => {
      if (copycats[cat][subcat] === `/${doc.path}`) {
        matchingSubcat = subcat; // Store the matching subcategory name
      }
    });
  });

  $: docstitle = doc.title || matchingSubcat;

  $: rsMatches = data.rsWidgetRecipes ?? [];

  // Phones: the 1st prominent banner follows the article (ReadingLayout); the rest go
  // among the related cards, each once, in page order — first the „Kapcsolódó
  // receptek” slots, then (logged-in visitors) the „Kapcsolódó cikkek” slots.
  // Logged-out visitors keep the old rotation of all side banners in the latter.
  $: firstProminent = doc.id && doc.content ? prominent.slice(0, 1) : [];
  $: restProminent = doc.id && doc.content ? prominent.slice(1) : [];
  // The related-articles grid renders only on an article with listed docs and no
  // curated recipe group (same condition as the `Cards` block below).
  $: hasCardsGrid = Boolean(doc.id && docs.length && !rsLinked);
  // Without that grid, „Kapcsolódó receptek” is the last banner grid: it takes every
  // remaining prominent banner (the ones without a slot after its last card).
  $: rsBanners = hasCardsGrid
    ? restProminent.slice(0, bannerSlotCount(rsMatches.length, conf.ads_distance))
    : restProminent;
  $: cardsMemberBanners = restProminent.slice(rsBanners.length);
  // Logged-out rotation in „Kapcsolódó cikkek” continues after the last banner the
  // visitor has already passed (after the article, then in „Kapcsolódó receptek”), so
  // it never repeats one right away. Index into `conf.side_banners` (same objects).
  $: lastShownBanner = (rsMatches.length ? rsBanners.at(-1) : undefined) ?? firstProminent[0];
  $: rotationStart = doc.id && lastShownBanner
    ? (conf.side_banners.indexOf(lastShownBanner) + 1) % (conf.side_banners.length || 1)
    : 0;
  // A curated/derived recipe group (hub siblings, linked list, or a collection's
  // own dishes) replaces the tag-based "Kapcsolódó cikkek" grid. Weak title-similarity
  // matches (rsWidgetLinked=false) do not.
  $: rsLinked = data.rsWidgetLinked ?? false;

  // ── Scroll restoration ─────────────────────────────────────────────────────
  // The inline script in app.html jumps to the saved position before hydration,
  // collapsing the wait to "HTML + CSS parse". Here we finish the job once the
  // masonry has packed and any deeper page (#2, #5…) has expanded – re-applying
  // the scroll and retrying until we actually reach it, so it can "scroll further
  // when ready". behavior:'instant' (vs /keres' 'auto') because the global
  // scroll-behavior:smooth would otherwise animate each retry and defeat the poll.
  let pendingScrollY = null;

  async function restoreScrollWhenReady() {
    if (pendingScrollY == null || !browser) return;
    const y = pendingScrollY;
    await tick();
    await tick();
    let attempts = 0;
    const tryScroll = () => {
      window.scrollTo({ top: y, left: 0, behavior: "instant" });
      attempts++;
      if (window.scrollY >= y - 2 || attempts >= 12) {
        pendingScrollY = null;
        return;
      }
      setTimeout(tryScroll, 50);
    };
    requestAnimationFrame(() => requestAnimationFrame(tryScroll));
  }

  // /keres-style snapshot: instant restore on back/forward (popstate).
  export const snapshot = {
    capture: () => ({ scrollY: browser ? window.scrollY : 0 }),
    restore: (value) => {
      if (browser && typeof value?.scrollY === "number")
        pendingScrollY = value.scrollY;
    },
  };

  afterNavigate((navigation) => {
    if (!browser) return;
    if (navigation.type !== "enter" && navigation.type !== "popstate") return;
    if (pendingScrollY == null) {
      // Reload / initial load: reuse SvelteKit's own saved scroll for this entry.
      try {
        const idx = history.state?.["sveltekit:history"];
        const map = JSON.parse(sessionStorage["sveltekit:scroll"] || "{}");
        const pos = idx != null ? map[idx] : null;
        if (pos && typeof pos.y === "number") pendingScrollY = pos.y;
      } catch (e) {
        /* ignore */
      }
    }
    if (pendingScrollY != null) restoreScrollWhenReady();
  });
</script>

<svelte:head>
  <title>{(docstitle ? docstitle + " • " : "") + conf.sitename}</title>
  <meta
    name="description"
    content={doc.ellipsis ||
      conf.description ||
      "www.diabetes.hu • Az Alapítvány a Cukorbetegekért betegtájékoztató lapja. Kiadja a Tudomány Kiadó Kft."}
  />
  <meta
    name="keywords"
    content={doc.tv?.tags?.join(", ") ||
      conf.tags.join(", ") ||
      "diabetes, diabétesz, cukorbetegség, vese, keton, Tudomány Kiadó Kft"}
  />
  <meta
    name="author"
    content={doc.tv?.szerzo?.map((sze) => sze?.name).filter(Boolean).join(", ") ||
      "diabetes.hu"}
  />
  <meta name="og:image" content={doc.tv?.ogi || conf.ogi || "/icon.svg"} />
  <meta
    name="og:title"
    content={doc.longtitle || doc.title || conf.sitename || "Diabetes"}
  />
  <meta
    name="og:description"
    content={doc.description ||
      conf.description ||
      "www.diabetes.hu • Az Alapítvány a Cukorbetegekért betegtájékoztató lapja. Kiadja a Tudomány Kiadó Kft."}
  />
  <meta name="og:url" content={doc.url || "https://diabetes.hu"} />
  <meta name="og:site_name" content="Diabetes" />
  <meta name="og:type" content="article" />
  <meta name="og:locale" content="hu_HU" />
  {#if doc.img}
    <link rel="preload" href={doc.img.src} as="image" />
  {/if}
</svelte:head>
<!-- <svelte:window bind:this={win}/> -->

{#if doc.id}
  {#if archived}
    <!-- Untagged article older than two years: the notice takes the top banner's place. -->
    <ArchiveNotice title={doc.title || ""} />
  {:else if conf.top_banners.length}
    <BannerTop banners={conf.top_banners} />
  {/if}
  <ReadingLayout banners={doc.content ? prominent : []}>
      <ContentHeader
        kickerHtml={doc.description}
        title={doc.longtitle || doc.title}
        titleHtml
        lead={doc.introtext}
        authors={(doc.tv.szerzo ?? []).map((sze) => ({
          name: sze.name,
          href: sze.slug
            ? `/szerzok/${sze.slug}`
            : `/keres?q=${encodeURIComponent(sze.name)}`,
        }))}
        meta={[
          {
            text: pubdate,
            title: editdate !== pubdate ? "Szerkesztve: " + editdate : "",
            mark: editdate !== pubdate ? "i" : "",
          },
          { text: doc.tv.cat || "" },
        ]}
        badges={(doc.tv.tags ?? []).map((tag) => ({ label: tag }))}
      />
      {#if doc.img}
        <figure class="pageimage text-center w-full">
          <img
            class="mx-auto"
            style={`object-fit: contain;`}
            src={doc.img.src}
            alt=""
          />
          <figcaption>{@html doc.img.caption}</figcaption>
        </figure>
      {/if}
      <!--<p class="uppercase"><small></small></p>-->
      {@html doc.content}
      {#if data.authors?.length}
        {#each data.authors as author, i}
          <AuthorSignature {author} first={i === 0} />
        {/each}
      {/if}
      {#if doc.tv.szerzo?.length}
        {#each doc.tv.szerzo as sze}
          {#if !sze.slug}
            {#if sze.full}
              <!-- Doc synced before the authors migration: raw chunk HTML.
                   Goes away with the next full sync. -->
              {@html sze.full}
            {:else}
              <!-- Author with no record (never had a MODX chunk): name only. -->
              <p class="alairas">{sze.name}</p>
            {/if}
          {/if}
        {/each}
      {/if}
  </ReadingLayout>

  {#if rsMatches.length}
    <ReceptsarokWidget
      recipes={rsMatches}
      banners={rsBanners}
      appendRest={!hasCardsGrid}
      adsDistance={conf.ads_distance}
      title={data.rsWidgetLinked ? "" : doc.title || ""}
      heading={data.rsWidgetLinked
        ? "Kapcsolódó receptek a Receptsarokban"
        : undefined}
    />
  {/if}
{/if}

<!-- Listing pages' top banner. An article already shows it above the header, so
     it is not repeated here (it used to appear twice on every article). -->
{#if !doc.id && conf.top_banners.length}
  <BannerTop banners={conf.top_banners} />
{/if}
<Nav2 actual={data.path} />
<Search articles={data.articleCount} recipes={data.recipeCount} />

{#if docs.length && !rsLinked}
  {#if !doc.id}
    <!-- Collection listing: this heading *is* the page hero, so it gets the band. -->
    <section class="band relative overflow-hidden bg-base-200">
      <div class="mx-auto max-w-7xl px-4 py-10 sm:py-14">
        <h1 class="display text-3xl leading-tight text-balance sm:text-4xl">
          {(doc.id && "") || docstitle}
        </h1>
      </div>
    </section>
  {:else}
    <!-- Same block, but on an article page it's a related-articles rail, not a page
         hero — no band (matches ReceptsarokWidget's "Kapcsolódó receptek"). -->
    <section class="mx-auto w-full max-w-7xl px-4 pt-10 sm:pt-14">
      <h2 class="display text-2xl sm:text-3xl">Kapcsolódó cikkek</h2>
    </section>
  {/if}
  <Cards
    cards={docs}
    banners={conf.side_banners}
    memberBanners={cardsMemberBanners}
    {rotationStart}
    ads_distance={conf.ads_distance}
  />
{/if}

<!-- {#if volume * pagenum < data.docs.length}
<footer class="footer footer-center bg-base-200 text-base-content pt-4">
  <button on:click={_pagenum} class="btn btn-outline">További cikkek</button>
</footer>
{/if} -->

