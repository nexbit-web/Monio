import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import Page from './+page.svelte';
import { LANGS, SECTIONS, UI, isLang } from './docs';
import { load } from './+page.server';
import { load as loadContent } from './+page';

/** Текст справки грузится по языку — первый раз vitest его компилирует, на
 *  медленной машине дольше стандартных 5 секунд. */
const COLD = 30_000;

const page = async (lang: (typeof LANGS)[number]) => {
	const data = await loadContent({ data: { lang } } as never);
	return render(Page, { props: { data } as never }).body;
};

describe('справка «Как пользоваться»', () => {
	it.each(LANGS)(
		'%s: все разделы по одному разу, с заголовками из оглавления',
		async (lang) => {
			const body = await page(lang);
			for (const id of SECTIONS) {
				expect(body.split(`<section id="${id}"`).length - 1, id).toBe(1);
				expect(body, id).toContain(UI[lang].sections[id]);
			}
			expect(body.split('<section ').length - 1).toBe(SECTIONS.length);
		},
		COLD
	);

	it.each(LANGS)(
		'%s: ссылки-якоря ведут на существующие разделы',
		async (lang) => {
			const anchors = [...(await page(lang)).matchAll(/href="#([\w-]+)"/g)].map((m) => m[1]);
			expect(anchors.length).toBeGreaterThan(SECTIONS.length);
			for (const id of anchors) expect(SECTIONS as readonly string[]).toContain(id);
		},
		COLD
	);

	it('переключатель языка ведёт на все три языка и отмечает текущий', async () => {
		const body = await page('uk');
		for (const l of LANGS) expect(body).toContain(`href="?lang=${l}"`);
		expect(body).toMatch(/href="\?lang=uk"[^>]*aria-current="page"/);
	});

	it('язык: из ссылки — и запоминается, иначе из cookie, иначе русский', () => {
		const jar = new Map<string, string>();
		const cookies = {
			get: (k: string) => jar.get(k),
			set: (k: string, v: string) => void jar.set(k, v)
		};
		const run = (search: string) =>
			load({ url: new URL(`http://x/help${search}`), cookies } as never) as { lang: string };

		expect(run('').lang).toBe('ru');
		expect(run('?lang=en').lang).toBe('en');
		expect(run('').lang).toBe('en');
		expect(run('?lang=xx').lang).toBe('en');
		expect(isLang('de')).toBe(false);
	});
});
