/**
 * Суммы на сайте — в валюте страны, где сейчас ведётся учёт. Корневой layout
 * кладёт её в контекст (provideCurrency), страницы и компоненты берут
 * форматтер useMoney() — не нужно передавать валюту через каждый компонент.
 * Вне layout (тесты отдельных страниц) — гривна.
 */
import { getContext, setContext } from 'svelte';
import { formatMoney } from './money.ts';

export const CURRENCY_KEY = Symbol('currency');

export function provideCurrency(get: () => string) {
	setContext(CURRENCY_KEY, get);
}

/** Валюта страны учёта — функция, чтобы смена страны сразу была видна. */
export function useCurrency(): () => string {
	return getContext<(() => string) | undefined>(CURRENCY_KEY) ?? (() => 'UAH');
}

export type Money = (
	kop: number,
	opts?: { sign?: boolean; symbol?: boolean; fixed?: boolean }
) => string;

/** money(25000) → «250 ₴» (или «250 zł» в Польше). */
export function useMoney(): Money {
	const currency = useCurrency();
	return (kop, opts = {}) => formatMoney(kop, { ...opts, code: currency() });
}
