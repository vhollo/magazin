<script lang="ts">
  /**
   * Notice shown in place of the top banner on an archived article
   * (`isArchivedDoc` in `src/lib/archiveNotice.ts`): an untagged page that is still
   * reachable at its URL and was published more than two years ago.
   */
  let { title = '' }: { title?: string } = $props();

  // `title` may carry MODX markup; the search query needs plain text.
  const query = $derived(title.replace(/<[^>]*>/g, '').trim());
</script>

<aside
  class="archive-notice mx-auto mt-8 mb-12 max-w-[960px] px-4"
  role="note"
  aria-labelledby="archive-notice-title"
>
  <!-- daisyUI `alert`. role="note", not "alert": the notice is there on page load,
       so screen readers should read it in order instead of interrupting. -->
  <div class="alert items-start">
    <svg
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
      class="stroke-current text-info h-6 w-6 shrink-0"
      aria-hidden="true"
    >
      <path
        stroke-linecap="round"
        stroke-linejoin="round"
        stroke-width="2"
        d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
      ></path>
    </svg>
    <div>
      <p id="archive-notice-title" class="font-semibold">Archív cikk</p>
      <p class="mt-1">
        Ez az írás régebben jelent meg, ezért a tartalma – például a kezelési ajánlások
        vagy a gyógyszerek – mára elavult lehet. Egészségügyi kérdésben a kezelőorvosod
        tanácsát kövesd.
      </p>
      {#if query}
        <p class="mt-2">
          <a class="link font-semibold" href={`/keres?q=${encodeURIComponent(query)}`}
            >Friss cikkek a témában →</a
          >
        </p>
      {/if}
    </div>
  </div>
</aside>
