import { Marked, type Tokens } from 'marked';
import { LEGAL_PAGES, type LegalDoc, type LegalSlug } from '$lib/legal/pages';

// The drafts in docs/jogi/ are the single source of the legal pages: Vite inlines
// them into the server bundle at build time (`?raw`), so an edit there reaches the
// site with the next deploy. The files must be committed with the code.
import impresszum from '../../../docs/jogi/impresszum-es-jogi-nyilatkozat.md?raw';
import adatkezelesiTajekoztato from '../../../docs/jogi/adatkezelesi-tajekoztato.md?raw';
import felhasznalasiFeltetelek from '../../../docs/jogi/felhasznalasi-feltetelek.md?raw';

const SOURCES: Record<LegalSlug, string> = {
	impresszum,
	'adatkezelesi-tajekoztato': adatkezelesiTajekoztato,
	'felhasznalasi-feltetelek': felhasznalasiFeltetelek
};

/** `[KITÖLTENDŐ: …]`, `[KITÖLTENDŐ – …]`, `[ELLENŐRIZENDŐ]` … placeholders of the drafts. */
const TODO_SOURCE = String.raw`\[(?:KITÖLTENDŐ|ELLENŐRIZENDŐ)[^\]]*\]`;
const TODO_AT_START = new RegExp('^' + TODO_SOURCE);
const TODO_ANYWHERE = new RegExp(TODO_SOURCE, 'g');

/**
 * Heading anchor: accents folded, leading section number dropped, so the anchors
 * survive a renumbering. „A fiók és az adatok törlése” → `a-fiok-es-az-adatok-torlese`
 * (the Facebook app's data-deletion URL points at that anchor, see docs/jogi/README.md).
 */
function slugify(text: string): string {
	return text
		.replace(/^\s*\d+(?:\.\d+)*\.?\s+/, '')
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');
}

/**
 * Splits the file header off the body: the `# Title – diabetes.hu` line, the
 * `> **Tervezet.** …` reviewer note (meant for the drafters, never shown on the
 * site) and the `**Hatályos:** …` line (shown under the page title instead).
 */
function splitHeader(source: string) {
	let md = source.replace(/\r\n?/g, '\n');
	let title = '';
	let effective: string | null = null;
	let reviewerNote = false;

	md = md.replace(/^#[ \t]+(.+)\n?/m, (_, h1: string) => {
		title = h1.replace(/\s+[–-]\s+diabetes\.hu\s*$/i, '').trim();
		return '';
	});
	md = md.replace(/^(?:>[^\n]*(?:\n|$))+/gm, (block) => {
		if (!/\*\*Tervezet\.?\*\*/.test(block)) return block;
		reviewerNote = true;
		return '';
	});
	md = md.replace(/^\*\*Hatályos:\*\*[ \t]*(.+)\n?/m, (_, value: string) => {
		effective = value.trim();
		return '';
	});
	return { md, title, effective: effective as string | null, reviewerNote };
}

function render(slug: LegalSlug): LegalDoc {
	const page = LEGAL_PAGES.find((p) => p.slug === slug)!;
	const { md, title, effective, reviewerNote } = splitHeader(SOURCES[slug]);
	const toc: LegalDoc['toc'] = [];
	const usedIds = new Map<string, number>();

	const marked = new Marked({ gfm: true, breaks: true });
	marked.use({
		extensions: [
			{
				// Placeholders stay visible (highlighted) until they are filled in.
				name: 'legalTodo',
				level: 'inline',
				start(src) {
					return src.search(/\[(?:KITÖLTENDŐ|ELLENŐRIZENDŐ)/);
				},
				tokenizer(src) {
					const match = TODO_AT_START.exec(src);
					if (!match) return undefined;
					return {
						type: 'legalTodo',
						raw: match[0],
						tokens: this.lexer.inlineTokens(match[0].slice(1, -1))
					};
				},
				renderer(token) {
					return `<mark class="legal-todo">${this.parser.parseInline(token.tokens ?? [])}</mark>`;
				}
			}
		],
		renderer: {
			heading({ tokens, depth, text }: Tokens.Heading) {
				const inner = this.parser.parseInline(tokens);
				const base = slugify(text) || 'szakasz';
				const seen = usedIds.get(base) ?? 0;
				usedIds.set(base, seen + 1);
				const id = seen ? `${base}-${seen + 1}` : base;
				if (depth === 2) toc.push({ id, html: inner });
				return `<h${depth} id="${id}">${inner}</h${depth}>\n`;
			},
			// `diabetes.hu/hirlevel` in the text → a link to that page of the site.
			codespan({ text }: Tokens.Codespan) {
				const match = /^diabetes\.hu(\/[\w/-]*)?$/.exec(text);
				if (!match) return false;
				return `<a href="${match[1] || '/'}">${text}</a>`;
			}
		}
	});

	const html = (marked.parse(md) as string)
		// Key–value tables are written with an empty header row (`| | |`): drop it.
		.replace(
			/<table>\s*<thead>\s*<tr>(?:\s*<th[^>]*>\s*<\/th>)+\s*<\/tr>\s*<\/thead>/g,
			'<table class="kv">'
		)
		// Wide tables scroll sideways on phones instead of widening the page.
		.replace(/<table/g, '<div class="table-wrap"><table')
		.replace(/<\/table>/g, '</table></div>');

	const effectiveHtml = effective ? (marked.parseInline(effective) as string) : null;
	// Counted on what the page shows: the reviewer note quotes the markers itself.
	const todoCount = (`${md}\n${effective ?? ''}`.match(TODO_ANYWHERE) ?? []).length;

	return {
		slug,
		title: title || page.label,
		description: page.description,
		effectiveHtml,
		html,
		toc,
		draft: reviewerNote || todoCount > 0,
		todoCount
	};
}

const cache = new Map<LegalSlug, LegalDoc>();

/** The rendered document; parsed once per server instance (the source is static). */
export function getLegalDoc(slug: LegalSlug): LegalDoc {
	let doc = cache.get(slug);
	if (!doc) {
		doc = render(slug);
		cache.set(slug, doc);
	}
	return doc;
}
