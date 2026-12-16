<script lang="ts">
  // One legal page (impresszum, adatkezelési tájékoztató, felhasználási feltételek).
  // The HTML comes from the Markdown drafts in docs/jogi/ ($lib/server/legalDocs).
  import type { LegalDoc } from '$lib/legal/pages';

  let { doc, sitename = 'Diabetes' }: { doc: LegalDoc; sitename?: string } = $props();

  // Short documents (the impresszum has two H2s) need no table of contents.
  const showToc = $derived(doc.toc.length >= 4);
</script>

<svelte:head>
  <title>{doc.title} • {sitename}</title>
  <meta name="description" content={doc.description} />
  {#if doc.draft}
    <!-- Drafts stay out of search engines until the placeholders are filled in. -->
    <meta name="robots" content="noindex" />
  {/if}
</svelte:head>

<main class="legal-page mx-auto w-full max-w-7xl px-4 pt-10 pb-16 sm:pt-14">
  <header>
    <h1 class="display text-3xl leading-tight text-balance sm:text-4xl">{doc.title}</h1>
    {#if doc.effectiveHtml}
      <p class="mt-2 opacity-80">Hatályos: {@html doc.effectiveHtml}</p>
    {/if}
  </header>

  {#if doc.draft}
    <div role="note" class="mt-6 max-w-[65ch] rounded-sm border border-warning/60 bg-warning/10 px-4 py-3 text-sm text-base-content">
      <p>
        <strong>Tervezet.</strong> A dokumentum jogi és kiadói jóváhagyásra vár, ezért a
        keresők nem indexelik.
        {#if doc.todoCount}
          A <mark class="legal-todo">kiemelt</mark> részek ({doc.todoCount} hely) kitöltendők
          vagy ellenőrizendők.
        {/if}
      </p>
    </div>
  {/if}

  <div class="mt-8 lg:grid lg:grid-cols-[minmax(0,65ch)_minmax(12rem,18rem)] lg:gap-12">
    {#if showToc}
      <details class="toc-mobile mb-8 rounded-sm border border-base-content/15 px-4 py-2 lg:hidden">
        <summary class="cursor-pointer py-1 font-semibold">Tartalom</summary>
        <ul class="toc-list mt-2 mb-1">
          {#each doc.toc as item (item.id)}
            <li><a href="#{item.id}">{@html item.html}</a></li>
          {/each}
        </ul>
      </details>
      <nav aria-label="Tartalom" class="hidden lg:col-start-2 lg:row-start-1 lg:block">
        <div class="sticky top-20">
          <p class="footer-title mb-2">Tartalom</p>
          <ul class="toc-list">
            {#each doc.toc as item (item.id)}
              <li><a href="#{item.id}">{@html item.html}</a></li>
            {/each}
          </ul>
        </div>
      </nav>
    {/if}

    <article class="legal-doc prose lg:col-start-1 lg:row-start-1">
      {@html doc.html}
    </article>
  </div>
</main>

<style>
  .legal-page :global(mark.legal-todo) {
    background-color: color-mix(in oklch, var(--color-warning) 40%, transparent);
    color: inherit;
    padding: 0 0.25em;
    border-radius: 0.2em;
    box-decoration-break: clone;
    -webkit-box-decoration-break: clone;
  }

  .toc-list {
    display: grid;
    gap: 0.35rem;
    font-size: 0.875rem;
    line-height: 1.35;
  }
  .toc-list a {
    opacity: 0.8;
    text-decoration: none;
  }
  .toc-list a:hover {
    opacity: 1;
    text-decoration: dashed underline;
    text-underline-offset: 4px;
  }

  .legal-doc :global(h2) {
    margin-top: 2.25em;
  }
  .legal-doc :global(h2:first-child) {
    margin-top: 0;
  }
  .legal-doc :global(.table-wrap) {
    overflow-x: auto;
    margin-block: 1.25em;
  }
  .legal-doc :global(.table-wrap table) {
    margin-block: 0;
  }
  /* The magazine's `article table` rule centres every column but the first;
     legal tables are read as text, so everything stays left-aligned. */
  .legal-doc :global(tr > *) {
    text-align: left;
    vertical-align: top;
  }
  /* Key–value tables (empty header row in the Markdown): the key column is bold. */
  .legal-doc :global(table.kv td:first-child) {
    width: 32%;
    font-weight: 600;
  }
  .legal-doc :global(table.kv tbody tr:first-child) {
    border-top: 1px solid var(--tw-prose-th-borders);
  }
  /* Code spans hold storage keys (`firebaseLocalStorageDb`): no typographic backticks. */
  .legal-doc :global(code::before),
  .legal-doc :global(code::after) {
    content: none;
  }
  .legal-doc :global(code) {
    font-size: 0.85em;
    font-weight: 500;
    padding: 0.1em 0.3em;
    border-radius: 0.2em;
    background-color: color-mix(in oklch, var(--color-base-content) 8%, transparent);
  }
</style>
