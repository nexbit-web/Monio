/** Курс доллара НБУ: разбор ответа, кэш и запасной курс, если НБУ не ответил. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	FALLBACK_RATE,
	RatesUnavailable,
	convertWith,
	parseRates,
	parseUsdTable,
	resetRatesCache,
	usdRates,
	usdTable
} from './rates.ts';

const NOW = new Date('2026-11-17T12:00:00Z');

const BODY = [
	{ exchangedate: '30.10.2026', rate: 45.61 },
	{ exchangedate: '31.10.2026', rate: 45.5293 },
	{ exchangedate: '01.11.2026', rate: 45.5 },
	{ exchangedate: '17.11.2026', rate: 45.3918 }
];

const ok = (body: unknown) =>
	vi.fn(
		async (_url: string | URL | Request) => new Response(JSON.stringify(body), { status: 200 })
	);

beforeEach(() => {
	resetRatesCache();
	vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('parseRates', () => {
	it('последний курс и курс на конец каждого месяца', () => {
		expect(parseRates([...BODY].reverse())).toEqual({
			current: 45.3918,
			date: '2026-11-17',
			monthEnd: { '2026-10': 45.5293, '2026-11': 45.3918 }
		});
	});

	it('мусор пропускает, пустой ответ — ошибка', () => {
		expect(parseRates([{ exchangedate: 'вчера', rate: 1 }, ...BODY.slice(3)]).current).toBe(
			45.3918
		);
		expect(() => parseRates([])).toThrow();
		expect(() => parseRates({ error: 'x' })).toThrow();
	});
});

describe('usdRates', () => {
	it('один запрос за полгода, дальше — из памяти', async () => {
		const fetchFn = ok(BODY);
		const rates = await usdRates(NOW, 'UAH', fetchFn as never);
		expect(rates.current).toBe(45.3918);
		const url = String(fetchFn.mock.calls[0][0]);
		expect(url).toContain('bank.gov.ua');
		expect(url).toContain('valcode=usd');
		expect(url).toContain('start=20260501');
		expect(url).toContain('end=20261117');

		await usdRates(new Date(NOW.getTime() + 3_600_000), 'UAH', fetchFn as never);
		expect(fetchFn).toHaveBeenCalledTimes(1);
	});

	it('НБУ не ответил и прошлого ответа нет — примерный курс', async () => {
		const fetchFn = vi.fn(async () => new Response('', { status: 503 }));
		expect(await usdRates(NOW, 'UAH', fetchFn as never)).toEqual({
			current: FALLBACK_RATE,
			date: null,
			monthEnd: {}
		});
	});

	it('НБУ не ответил — прошлый ответ лучше примерного', async () => {
		await usdRates(NOW, 'UAH', ok(BODY) as never);
		const later = new Date(NOW.getTime() + 4 * 3_600_000);
		const down = vi.fn(async () => {
			throw new Error('timeout');
		});
		expect((await usdRates(later, 'UAH', down as never)).current).toBe(45.3918);
	});
});

describe('все валюты мира', () => {
	const table = (date: string, eur: number) => ({
		date,
		usd: { eur, uah: 45, pln: 4.1, xyz: 'x' }
	});
	/** Отвечает по дню из адреса: «currency-api@2026-10-31/» или «2026-10-31.currency-api». */
	const byTag = (failHost?: string) =>
		vi.fn(async (url: string | URL | Request) => {
			const u = String(url);
			if (failHost && u.includes(failHost)) return new Response('', { status: 500 });
			const tag = /currency-api@([\w-]+)\/|\/\/([\w-]+)\.currency-api/.exec(u);
			const day = tag?.[1] ?? tag?.[2] ?? '';
			if (day === 'latest') return new Response(JSON.stringify(table('2026-11-16', 0.93)));
			return new Response(JSON.stringify(table(day, 0.9)));
		});

	it('таблица: коды ISO, доллар — 1, мусор пропускает', () => {
		expect(parseUsdTable(table('2026-11-16', 0.93))).toEqual({
			date: '2026-11-16',
			rates: { EUR: 0.93, UAH: 45, PLN: 4.1, USD: 1 }
		});
		expect(() => parseUsdTable({ date: 'x' })).toThrow();
	});

	it('евро: сейчас и на конец каждого прошлого месяца', async () => {
		const fetchFn = byTag();
		const rates = await usdRates(NOW, 'EUR', fetchFn as never);
		expect(rates.current).toBe(0.93);
		expect(rates.date).toBe('2026-11-16');
		expect(rates.monthEnd['2026-11']).toBe(0.93);
		expect(rates.monthEnd['2026-10']).toBe(0.9);
		const urls = fetchFn.mock.calls.map((c) => String(c[0]));
		expect(urls.some((u) => u.includes('@2026-10-31/'))).toBe(true);
		expect(urls.some((u) => u.includes('@latest/'))).toBe(true);
	});

	it('доллар — 1, без запросов', async () => {
		const fetchFn = byTag();
		expect((await usdRates(NOW, 'USD', fetchFn as never)).current).toBe(1);
		expect(fetchFn).not.toHaveBeenCalled();
	});

	it('первое зеркало не ответило — берёт второе', async () => {
		const t = await usdTable('latest', NOW, byTag('jsdelivr') as never);
		expect(t?.rates.EUR).toBe(0.93);
	});

	it('ни одно зеркало не ответило — честно говорит, что курса нет', async () => {
		const down = vi.fn(async () => new Response('', { status: 503 }));
		await expect(usdRates(NOW, 'EUR', down as never)).rejects.toBeInstanceOf(RatesUnavailable);
	});

	it('перевод для сравнения стран', () => {
		const t = parseUsdTable(table('2026-11-16', 0.9));
		// 4 500 ₴ → $100 → 90 €
		expect(convertWith(t, 450_000, 'UAH', 'EUR')).toBe(9_000);
		expect(convertWith(t, 100, 'EUR', 'EUR')).toBe(100);
		expect(convertWith(t, 100, 'EUR', 'ABC')).toBeNull();
		expect(convertWith(null, 100, 'EUR', 'UAH')).toBeNull();
	});
});
