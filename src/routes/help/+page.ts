import type { Component } from 'svelte';
import type { Lang } from './docs';
import type { PageLoad } from './$types';

/**
 * Текст справки — только на выбранном языке: каждый язык собирается
 * отдельным куском (~40 КБ), и браузер не качает два лишних.
 */
const CONTENT: Record<Lang, () => Promise<{ default: Component }>> = {
	ru: () => import('./ru.svelte'),
	uk: () => import('./uk.svelte'),
	en: () => import('./en.svelte')
};

export const load: PageLoad = async ({ data }) => ({
	...data,
	Content: (await CONTENT[data.lang]()).default
});
