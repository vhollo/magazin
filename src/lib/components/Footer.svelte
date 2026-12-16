<script lang="ts">
  // Site footer: short impresszum (publisher, editorial office — as on the old
  // diabetes.hu footer), the legal pages, and the health / medicine-advertising
  // warnings. The full impresszum is /impresszum (docs/jogi/).
  import { LEGAL_PAGES } from '$lib/legal/pages';
  // Hashed /_app/immutable/ URL: cached by the browser for a year (AGENTS.md › Netlify costs).
  import iconUrl from '$lib/assets/icon.svg';

  const year = new Date().getFullYear();
</script>

<footer class="flex-grow bg-base-200 text-sm">
  <div class="mx-auto w-full max-w-7xl px-4 py-10 sm:py-12">
    <!-- One row of five only from xl: below 1280 px the e-mail addresses would
         break inside the narrower address columns. The two address columns get
         the most room. -->
    <div class="grid gap-x-6 gap-y-8 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.3fr)_minmax(0,1.3fr)_minmax(0,0.8fr)_minmax(0,1fr)]">
      <div>
        <a class="inline-block" href="/" aria-label="diabetes.hu – címlap">
          <img class="h-16 w-16" src={iconUrl} alt="" width="64" height="64" />
        </a>
        <p class="mt-3 max-w-xs">Az Alapítvány a Cukorbetegekért lapja – 1989 óta</p>
      </div>

      <section aria-labelledby="footer-kiado">
        <h2 id="footer-kiado" class="footer-title">Kiadja</h2>
        <address class="not-italic leading-relaxed">
          <a class="link link-hover font-semibold" href="https://tudomany-kiado.hu" target="_blank" rel="noopener">Tudomány Kiadó Kft.</a><br />
          1023 Budapest, Ürömi utca 56. III. em.<br />
          <a class="link link-hover whitespace-nowrap" href="tel:+3612732840">+36 1 273 2840</a>,
          <a class="link link-hover whitespace-nowrap" href="tel:+3612732844">+36 1 273 2844</a><br />
          <a class="link link-hover" href="mailto:tudomany@tudomany-kiado.hu">tudomany@tudomany-kiado.hu</a>
        </address>
      </section>

      <section aria-labelledby="footer-szerkesztoseg">
        <h2 id="footer-szerkesztoseg" class="footer-title">Szerkesztőség</h2>
        <address class="not-italic leading-relaxed">
          <a class="link link-hover font-semibold" href="/alapitvany">Alapítvány a Cukorbetegekért</a><br />
          8200 Veszprém, Templom utca 9.<br />
          <a class="link link-hover" href="mailto:diabetes@tudomany-kiado.hu">diabetes@tudomany-kiado.hu</a>
        </address>
      </section>

      <nav aria-labelledby="footer-magazin" class="flex flex-col items-start gap-1">
        <h2 id="footer-magazin" class="footer-title">Magazin</h2>
        <a class="link link-hover" href="/hirlevel">Hírlevél</a>
        <a class="link link-hover" href="/elofizetes">Előfizetés</a>
        <a class="link link-hover" href="/kviz">DiabKVÍZ</a>
      </nav>

      <nav aria-labelledby="footer-jogi" class="flex flex-col items-start gap-1">
        <h2 id="footer-jogi" class="footer-title">Jogi információk</h2>
        {#each LEGAL_PAGES as page (page.slug)}
          <a class="link link-hover" href="/{page.slug}">{page.label}</a>
        {/each}
      </nav>
    </div>

    <div class="mt-10 border-t border-base-content/10 pt-6">
      <p class="max-w-4xl opacity-80">
        Az optimális cukoranyagcsere eléréséhez az oldalakon hirdetett termékek
        alkalmazása esetén is feltétlenül szükséges a beállított diéta, a
        rendszeres mozgás és az orvosa által rendelt gyógyszerek használata,
        valamint a rendszeres ellenőrzés! Minden esetben kérje ki kezelőorvosa
        véleményét!
      </p>
      <p class="mt-2 max-w-4xl font-semibold">
        A kockázatokról és a mellékhatásokról olvassa el a betegtájékoztatót, vagy
        kérdezze meg kezelőorvosát, gyógyszerészét!
      </p>

      <div class="mt-6 flex flex-wrap items-center justify-between gap-4">
        <p class="opacity-70">© {year} Tudomány Kiadó Kft. Minden jog fenntartva.</p>
        <a
          class="block"
          href="https://dashboard.simpleanalytics.com/?utm_source=testdiabeteshu.netlify.app&utm_content=badge&affiliate=wogur"
          referrerpolicy="origin"
          target="_blank"
          rel="noopener"
        >
          <picture>
            <source
              srcset="https://simpleanalyticsbadges.com/testdiabeteshu.netlify.app?mode=dark&counter=false"
              media="(prefers-color-scheme: dark)"
            />
            <img
              class="block"
              src="https://simpleanalyticsbadges.com/testdiabeteshu.netlify.app?mode=light&counter=false"
              alt="Simple Analytics"
              loading="lazy"
              referrerpolicy="no-referrer"
              crossorigin="anonymous"
            />
          </picture>
        </a>
      </div>
    </div>
  </div>
</footer>
