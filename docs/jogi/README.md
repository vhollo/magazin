# diabetes.hu – jogi dokumentumok és megfelelőségi ellenőrzés

**Dátum:** 2026. december 8.
**Állapot:** tervezet, jogászi és kiadói jóváhagyásra vár. Nem jogi tanácsadás; a jogszabályhelyeket és a hatósági elérhetőségeket közzététel előtt ellenőrizni kell.

## A mappa tartalma

| Fájl | Javasolt webcím | Mi ez |
|---|---|---|
| [adatkezelesi-tajekoztato.md](adatkezelesi-tajekoztato.md) | `/adatkezelesi-tajekoztato` | Adatkezelési tájékoztató a sütikről és a böngészőben tárolt adatokról szóló résszel együtt |
| [felhasznalasi-feltetelek.md](felhasznalasi-feltetelek.md) | `/felhasznalasi-feltetelek` | A díjmentes szolgáltatások (fiók, DiabKVÍZ, Receptsarok tesztidőszak, hírlevél) feltételei, egészségügyi figyelmeztetés |
| [impresszum-es-jogi-nyilatkozat.md](impresszum-es-jogi-nyilatkozat.md) | `/impresszum` | Impresszum, szerzői jogi fenntartás, egészségügyi és hirdetési nyilatkozat |

A `/adatkezelesi-tajekoztato` a régi diabetes.hu tájékoztatójának címe (2022. október 25-i szöveg, a GDPR előtti Infotv.-re és egy megszűnt NAIH-nyilvántartási számra hivatkozik). Az új site-on ez a cím ma a keresőre irányít át (`/keres?q=…&hianyzo=…`), tehát a domainköltözés után a régi link nem működne. Az új tájékoztató ezért ugyanezen a címen jelenjen meg.

A dokumentumok „Ön”-ző hangnemben készültek, ahogy a jogi szövegek általában; ha a site tegező hangneméhez igazítanátok, a tartalom változatlanul átírható.

A tudomany-kiado.hu webshop dokumentumainak ellenőrzése külön fájlban van: `~/Downloads/Tudománt Shopify Legal/Tudomány Kiadó webshop – jogi dokumentumok ellenőrzése (2026-12-08).md`. Ugyanabban a mappában vannak a webshop ÁSZF-jének, adatkezelési tájékoztatójának és rövid Shopify-szövegeinek tervezetei is.

A webshop-tervezetek nyitott kérdései (kitöltendő adatok, a Kiadó döntései, jogásznak szóló kérdések) szerkeszthető Excel-munkafüzetben ebben a mappában vannak (ez az egyetlen példány): [Tudomány Kiadó webshop – nyitott kérdések (2026-12-08).xlsx](<Tudomány Kiadó webshop – nyitott kérdések (2026-12-08).xlsx>). Az Útmutató mellett mindhárom csoport külön lapon van, Válasz, Felelős és Állapot oszloppal; ezek a még nem kész sorokban sárgák. A munkafüzet a fenti Downloads-mappában lévő tervezetek pontjaira hivatkozik; a tervezetek mellett ugyanott van a táblázat Markdown-változata is (`Tudomány Kiadó webshop – nyitott kérdések táblázata (2026-12-08).md`).

---

## Megfelelőségi ellenőrzés: diabetes.hu (új SvelteKit site)

### Összegzés

**Értékelés: feltételekkel folytatható.** A site adatvédelmi szempontból takarékosan működik: nincs hirdetési vagy követő süti, a statisztika sütik nélküli (Simple Analytics), a hirdetők nem kapnak adatot, az étrendtervező csak a böngészőben tárol. Hiányzik viszont minden jogi dokumentum (a lábléc „Legal” blokkja ki van kommentezve a `Footer.svelte`-ben), a hírlevél hozzájárulási szövege ideiglenes, a belépés és a kvíz-ranglista pedig tájékoztatás nélkül tesz közzé neveket. Ezek a dokumentumok közzétételével és néhány kisebb kódmódosítással rendezhetők.

### Mit csinál a site személyes adatokkal (adattérkép)

| Funkció | Adat | Hol tárolódik | Forrás a kódban |
|---|---|---|---|
| Látogatás | IP, URL, böngésző | Netlify (tárhely, CDN) | – |
| Statisztika | oldal, hivatkozó, eszköz, egyedi események; nincs süti, nincs IP | Simple Analytics (EU) | `src/app.html`, `src/lib/analytics.ts` |
| Hírlevél | e-mail, név, hozzájárulás, dátum, forrás | Firestore `tables/elofizetok/hirlevel/{email}` + Netlify Forms (teljes előzmény) | `src/routes/hirlevel/+page.server.ts` |
| Belépés | uid, e-mail, név, szolgáltató, profilkép-cím; kódkivonat és kérésszámlálók | Firebase Auth; Firestore `users/{uid}`, `authCodes/{email}`; kódküldés Amazon SES (eu-west-1) | `src/lib/components/Nav.svelte`, `src/lib/server/emailLoginCode.ts` |
| DiabKVÍZ | név, e-mail, uid, pontszám, dátum | Firestore `kviz/{id}/scores/{uid}` + Netlify Forms; a név **nyilvános** a `/kviz/tabella` ranglistán | `src/routes/kviz/[...id]/+page.server.ts`, `src/lib/siteConf.ts` `getScores()` |
| Receptsarok | előfizetési állapot | Firestore `users/{uid}.subscription.receptsarok` | `src/lib/receptsarokAccess.ts` |
| Étrendtervező | heti terv, pipák | csak a böngésző `localStorage`-a | `src/lib/mealPlannerStore.ts` |
| Előfizetés oldal | IP, kosár | Shopify vásárlógomb (sdks.shopifycdn.com), kosár a böngészőben | `src/routes/elofizetes/+page.svelte` |
| Kvízvideók | IP, oldal | youtube-nocookie.com, az oldal megnyitásakor töltődik | `src/routes/kviz/[...id]/+page.svelte` |
| jQuery | IP | code.jquery.com | `src/app.html` |
| Hirdetések | – (saját Firebase Storage, nincs követés) | – | `BannerSide.svelte`, `BannerTop.svelte` |

### Alkalmazandó jogszabályok

| Jogszabály | Relevancia | Fő követelmények |
|---|---|---|
| GDPR, Infotv. | Hírlevél, fiók, kvíz, naplók | Tájékoztatás (13. cikk), jogalapok, megőrzési idők, adatfeldolgozói szerződések (28. cikk), érintetti jogok |
| Eht. 155. § (4) | Böngészőben tárolt adatok | A nem feltétlenül szükséges tároláshoz hozzájárulás; tájékoztatás mindenről |
| Grt. 6. § | Hirdetést is tartalmazó hírlevél | Előzetes, kifejezett hozzájárulás; nyilvántartás a hozzájárulásokról; leiratkozás |
| Ekertv. 4. § | Online szolgáltatás | Szolgáltatói adatok, tárhelyszolgáltató az oldalon |
| Smtv. (2010. évi CIV. tv.), Mttv. (2010. évi CLXXXV. tv.) | Online sajtótermék | Impresszumadatok; a hirdetés felismerhetősége; NMHH-nyilvántartás – ellenőrizendő |
| Szjt. (1999. évi LXXVI. tv.) 36. § (2), 35/A. § | Cikkek, receptadatbázis | Felhasználási jog kifejezett fenntartása; szöveg- és adatbányászati fenntartás géppel olvasható formában |
| 2005. évi XCV. tv. (gyógyszerek) és a reklámszabályok | Gyógyszer- és gyógyászatisegédeszköz-hirdetések (pl. Thiogamma-kampány) | Csak nem vényköteles gyógyszer reklámozható a lakosságnak; kötelező figyelmeztető szöveg |
| Ptk. 6:152. § | Felelősségkorlátozás | Szándékos, súlyosan gondatlan és egészségkárosító szerződésszegésért való felelősség nem zárható ki |
| 45/2014. Korm. r., 373/2021. Korm. r. | Receptsarok Prémium **értékesítésekor** | Digitális tartalom: elállási jog és lemondás róla, szavatosság – külön ÁSZF |

### Követelmények állapota

| # | Követelmény | Állapot | Teendő |
|---|---|---|---|
| 1 | Adatkezelési tájékoztató a site-on | **Nem teljesül** | Közzétenni (`adatkezelesi-tajekoztato.md`) |
| 2 | Impresszum (Ekertv., sajtótermék) | **Nem teljesül** – az oldal tervezetként és a rövid impresszum a láblécben elkészült (2026-12-09), még nincs élesítve | Jóváhagyás után közzétenni |
| 3 | Felhasználási feltételek a belépéshez | **Nem teljesül** – az oldal tervezetként kész, a belépési ablak már linkeli (2026-12-09), még nincs élesítve | Jóváhagyás után közzétenni |
| 4 | Hírlevél: pontos hozzájárulási szöveg + link | **Részben** – a javasolt szöveg és a link a kódban kész (2026-12-09), a szöveg jóváhagyásra és élesítésre vár | Lásd lent: „Űrlapszövegek” |
| 5 | Ranglista: tájékoztatás a név nyilvánosságáról | **Részben** – az e-mail-kóddal belépők a névmezőnél figyelmeztetést kapnak (2026-12-09, még nincs élesítve); Google/Facebook-belépésnél a valódi név továbbra is kérdés nélkül kerül a ranglistára | Figyelmeztetés a kvízoldalon a név mellett + névmódosítás lehetősége |
| 6 | Sütik | Teljesül (nincs hozzájárulást igénylő süti) – kivéve a YouTube-lejátszót | Tájékoztatás (megvan a tájékoztatóban); videók kattintásra betöltése |
| 7 | Megőrzési idők a gyakorlatban | **Nem teljesül** – Netlify Forms és `authCodes` számlálók korlátlanul maradnak | Törlési rend (lásd lent) |
| 8 | Adatfeldolgozói szerződések | Nem ismert | Netlify, Google, AWS, Simple Analytics: online elfogadott DPA-k; Portmed Kft.–Kiadó: írásbeli szerződés |
| 9 | Szerzői jogi fenntartás | **Nem teljesül** | Impresszum + `robots.txt` / TDM-jelzés |
| 10 | Gyógyszerreklám figyelmeztető szövege | **Nem teljesül** – a régi láblécben szerepelt; az új láblécbe visszakerült (2026-12-09), még nincs élesítve | Élesíteni; a gyógyszerhirdetés mellé is kitenni |
| 11 | Hirdetések jelölése | Teljesül („Hirdetés” felirat) | Fizetett cikkek jelölését is egységesíteni |
| 12 | Google/Facebook bejelentkezési alkalmazás beállításai | Nem ismert | Adatvédelmi URL, feltételek URL, adattörlési útmutató URL megadása |
| 13 | Receptsarok Prémium ÁSZF | Még nem szükséges (nincs vásárlás) | Az értékesítés indítása **előtt** kötelező |

### Kockázatok

| Kockázat | Súlyosság | Kezelés |
|---|---|---|
| A site jogi dokumentumok nélkül megy élesbe a domainköltözéskor | Magas | A három dokumentum közzététele a költözés előtt |
| Valódi nevek közzététele a ranglistán tájékoztatás nélkül | Közepes | Tájékoztatás, becenév lehetősége, kérésre eltávolítás |
| A hírlevél-feliratkozók listájából egészségi állapotra lehet következtetni (EUB C-21/23) | Közepes – jogi értelmezés | Jogászi állásfoglalás; addig nincs adatmegosztás, célzott hirdetés |
| A régi MODX-feliratkozók (~18 300 cím) hozzájárulásának igazolása | Közepes | Megőrizni a MODX-ből a feliratkozás dátumát és módját; ha a hozzájárulás nem igazolható, megerősítő levél |
| YouTube-lejátszó az oldal megnyitásakor (Google-hez kerül az IP; lejátszáskor tárolás a böngészőben) | Alacsony–közepes | Kattintásra betöltés |
| jQuery külső CDN-ről (IP harmadik félhez kerül) | Alacsony | A `src/`-ben nincs jQuery-használat: eltávolítani, vagy ha a MODX-ből örökölt cikk-HTML igényli, saját tárhelyre tenni |
| „Örök hozzáférés” ígéret a Receptsarok Prémiumnál | Közepes (értékesítéskor) | Az ÁSZF-ben meghatározni: a szolgáltatás fennállásáig; megtévesztő kereskedelmi gyakorlat elkerülése |
| Gyógyszerhirdetés kötelező figyelmeztetés nélkül | Közepes | Figyelmeztetés a láblécbe és közvetlenül a gyógyszerhirdetés mellé |

### Javasolt teendők (kódban és beállításokban)

Az 1–4. pont 2026. december 9-én elkészült (még nincs élesítve); a többi **még nem készült el**.

1. **Oldalak – elkészült:** `/adatkezelesi-tajekoztato`, `/felhasznalasi-feltetelek`, `/impresszum`. Az oldalak szövege közvetlenül az ebben a mappában lévő három `.md` fájlból jön (a következő telepítéskor frissül), ezért a jóváhagyott szöveget itt kell javítani. Az oldalon:
   - a fájl elején lévő „**Tervezet.**” kezdetű idézetblokk nem jelenik meg;
   - a `[KITÖLTENDŐ…]` és `[ELLENŐRIZENDŐ…]` helyek sárga kiemeléssel látszanak;
   - amíg a fájlban van ilyen hely vagy „Tervezet” blokk, az oldal tetején „Tervezet” figyelmeztetés áll, és a keresők nem indexelik az oldalt (`noindex`). Közzététel: a blokk és minden jelölés törlése a fájlból.
   - A Felhasználási feltételek „Tervezet” blokkjában van egy tartalmi mondat is (a dokumentum csak a díjmentes szolgáltatásokra vonatkozik; az előfizetésre a webshop ÁSZF-je érvényes). Ha ez a látogatóknak is szól, a blokkon kívülre, a szövegbe kell áttenni.
2. **Lábléc (`src/lib/components/Footer.svelte`) – elkészült:** linkek a három oldalra; rövid impresszum (Kiadja / Szerkesztőség / e-mail), ahogy a régi diabetes.hu láblécében; az egészségügyi figyelmeztetés és a gyógyszerreklám figyelmeztető mondata; „© Tudomány Kiadó Kft. Minden jog fenntartva.” A láblécben lévő kiadói és szerkesztőségi adatokat az impresszummal együtt kell módosítani.
3. **Hírlevél (`src/routes/hirlevel/+page.svelte`) – elkészült:** a hozzájárulási szöveg a lenti javaslat szerint, link a tájékoztató hírlevél-pontjára (új lapon nyílik, így a kitöltött űrlap megmarad). A hiányzó hozzájárulás hibaüzenete: „A feliratkozáshoz be kell jelölnöd a hozzájárulást.”
4. **Belépési ablak (`Nav.svelte`, `mod_login`) – elkészült:**
   - a gombok alatt egy sor a feltételekről és a tájékoztatóról (a lenti javaslat szerint, a linkek új lapon nyílnak);
   - a névbekérő mező alatt: „Ez a név megjelenik a DiabKVÍZ ranglistáján. Becenevet is választhatsz.”
   - Korlát: a névbekérő lépést csak az e-mail-kóddal belépők látják. A Google- vagy Facebook-fiókkal belépők nevét a fiók adja, ezért ők ezt a mondatot nem látják. A kvízoldal (`src/routes/kviz/[...id]/+page.svelte`) csak kiírja a nevet, mellette még nincs figyelmeztetés – ott kellene pótolni, hogy mindenki lássa.
5. **Ranglista:** a megjelenített név módosíthatósága (pl. a fiókmenüben), vagy legalább a kérésre történő módosítás leírása.
6. **Megőrzés:**
   - Netlify Forms: a `hirlevel` és a kvíz űrlap beküldéseinek rendszeres törlése (javaslat: kvíz 1 év; hírlevél a leiratkozás után 5 év – a hozzájárulás igazolására);
   - Firestore TTL-szabály az `authCodes` dokumentumokra (javaslat: 30 nap az utolsó kódküldéstől);
   - fióktörlési eljárás leírása az üzemeltetőnek: Firebase Auth felhasználó, `users/{uid}`, `kviz/*/scores/{uid}`, Netlify Forms bejegyzések.
7. **YouTube:** kattintásra betöltődő lejátszó (előnézeti kép + „Videó lejátszása” gomb, mellette egy mondat a Google-ről).
8. **jQuery:** a két `code.jquery.com` script eltávolítása az `src/app.html`-ből, ha nincs rá szükség.
9. **Patikakereső:** a `email` mező kihagyása a böngészőnek küldött adatokból, ha nem jelenik meg (adattakarékosság).
10. **Szöveg- és adatbányászati fenntartás:** `robots.txt` (a `static/` mappában ma nincs ilyen fájl) kiegészítése mesterségesintelligencia-gyűjtők tiltásával, és `<meta name="tdm-reservation" content="1">` vagy `/.well-known/tdmrep.json` a TDMRep-szabvány szerint.
11. **Firebase Console / Meta for Developers / Google Cloud OAuth-képernyő:** adatvédelmi URL (`/adatkezelesi-tajekoztato`), feltételek URL (`/felhasznalasi-feltetelek`), Facebooknál az adattörlési útmutató URL-je (`/adatkezelesi-tajekoztato#a-fiok-es-az-adatok-torlese`).

### Űrlapszövegek (javaslat)

**Hírlevél-feliratkozás, jelölőnégyzet:**
> Hozzájárulok, hogy a Tudomány Kiadó Kft. a megadott e-mail-címemre a Diabetes magazin hírlevelét küldje, amely hirdetést is tartalmazhat. A hozzájárulásomat bármikor visszavonhatom a hírlevél alján lévő linkkel vagy ezen az oldalon. Részletek: [Adatkezelési tájékoztató](/adatkezelesi-tajekoztato).

(A mostani szöveg – „Adataimat harmadik félnek nem adjuk át” – nyelvtanilag hibás, és nem említi, hogy a hírlevél hirdetést tartalmazhat.)

**Belépési ablak, a gombok alatt:**
> A belépéssel elfogadod a [Felhasználási feltételeket](/felhasznalasi-feltetelek). Hogyan kezeljük az adataidat: [Adatkezelési tájékoztató](/adatkezelesi-tajekoztato).

**Névmező (belépéskor és a kvíznél):**
> Ez a név megjelenik a DiabKVÍZ ranglistáján. Becenevet is választhatsz.

### Jóváhagyás szükséges

| Jóváhagyó | Miért | Állapot |
|---|---|---|
| A Kiadó ügyvezetője | A dokumentumok a Kiadó nevében szólnak | Függőben |
| Főszerkesztő | Impresszumadatok, fizetett tartalmak jelölése | Függőben |
| Jogász | Jogszabályhelyek, egészségügyi adat kérdése, NMHH-nyilvántartás | Függőben |
| Alapítvány a Cukorbetegekért | Szerkesztőségként szerepel; dönt-e adatkezelésről (közös adatkezelés kérdése) | Függőben |

### Jogászi felülvizsgálatot igénylő kérdések

1. **Ki az adatkezelő?** A tervezet a Tudomány Kiadó Kft.-t nevezi meg (a régi tájékoztató is így tette). Ha az Alapítvány a Cukorbetegekért is dönt a hírlevél vagy a kvíz céljairól, közös adatkezelés (GDPR 26. cikk) és megállapodás kell.
2. **Egészségügyi adat:** a hírlevél-feliratkozók és a fiókkal rendelkező olvasók listája egészségügyi adatnak minősül-e (EUB C-21/23); ha igen, a 9. cikk (2) a) szerinti kifejezett hozzájárulás kell.
3. **Adatvédelmi tisztviselő:** nem kötelező-e (nincs nagy számú egészségügyi adat rendszeres kezelése) – az előző kérdéstől függ.
4. **NMHH:** a diabetes.hu internetes sajtótermékként be van-e jelentve, és mi kerüljön az impresszumba.
5. **Archív cikkek:** a „Személyes történetek” cikkek megnevezett személyek egészségügyi adatait is tartalmazhatják; törlési kérelem esetén az újságírói célú adatkezelés (GDPR 85. cikk) szabályai szerinti mérlegelés.
6. **Régi MODX-feliratkozók:** a 2016 óta gyűjtött hozzájárulások igazolhatók-e; kell-e megerősítő kampány.
7. **Receptsarok Prémium ÁSZF** (az értékesítés előtt): digitális tartalom elállási jogának elvesztéséről szóló kifejezett beleegyezés és visszaigazolás (45/2014. Korm. r. 29. § (1) m) pont), „örök hozzáférés” meghatározása, éves díj megújulása.

### Kitöltendő adatok összesítve

- adatvédelmi kapcsolattartó e-mail-cím (egy állandó cím mindhárom dokumentumban);
- főszerkesztő neve; a Hypertonia ISSN-száma; NMHH-nyilvántartási szám (ha van);
- a Netlify és a Google szerződő cégének neve és címe (a DPA-kból);
- a hírlevelet kiküldő rendszer és szolgáltató (jelenleg a régi MODX-szerver + Amazon SES?);
- a Netlify naplómegőrzési ideje; a Firestore régiója;
- a ranglistás név módosításának módja;
- a fizetett cikkek jelölése.
