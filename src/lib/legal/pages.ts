/**
 * The legal pages (impresszum, privacy notice, terms of use). One list for the
 * footer links and the routes; safe to import from client components. The texts
 * themselves are the Markdown files in `docs/jogi/`, rendered on the server by
 * `$lib/server/legalDocs`.
 */
export const LEGAL_PAGES = [
	{
		slug: 'impresszum',
		label: 'Impresszum',
		description:
			'A diabetes.hu kiadója, szerkesztősége és elérhetőségei; szerzői jogi, egészségügyi és hirdetési nyilatkozat.'
	},
	{
		slug: 'adatkezelesi-tajekoztato',
		label: 'Adatkezelési tájékoztató',
		description:
			'Milyen személyes adatokat kezel a diabetes.hu, mire, milyen jogalapon és meddig, és milyen jogai vannak az olvasóknak.'
	},
	{
		slug: 'felhasznalasi-feltetelek',
		label: 'Felhasználási feltételek',
		description:
			'A diabetes.hu díjmentes szolgáltatásainak (fiók, DiabKVÍZ, Receptsarok, hírlevél) feltételei és egészségügyi figyelmeztetés.'
	}
] as const;

export type LegalSlug = (typeof LEGAL_PAGES)[number]['slug'];

/** One rendered legal document, as the page component receives it. */
export type LegalDoc = {
	slug: LegalSlug;
	/** The Markdown H1 without the trailing " – diabetes.hu". */
	title: string;
	description: string;
	/** The value of the `**Hatályos:**` line, as inline HTML; null if the file has none. */
	effectiveHtml: string | null;
	/** The document body (H1, reviewer note and „Hatályos” line removed). */
	html: string;
	/** The H2 headings, for the table of contents. */
	toc: { id: string; html: string }[];
	/**
	 * True while the file still has its „Tervezet” reviewer note or a
	 * `[KITÖLTENDŐ…]` / `[ELLENŐRIZENDŐ…]` placeholder: the page then shows a
	 * draft notice and is kept out of search engines (`noindex`).
	 */
	draft: boolean;
	/** Number of `[KITÖLTENDŐ…]` / `[ELLENŐRIZENDŐ…]` placeholders left. */
	todoCount: number;
};
