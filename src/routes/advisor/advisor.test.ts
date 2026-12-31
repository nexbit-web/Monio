/**
 * Страница «Наставник» рендерится на сервере во всех режимах и говорит
 * главное текстом: цель (100 $ или своя, в любой валюте), сколько отложено,
 * что делать сейчас, совет, итоги.
 */
import { render } from 'svelte/server';
import { describe, expect, it, vi } from 'vitest';
import Page from './+page.svelte';
import { analyze, type AdvisorInput, type MonthCell } from '$lib/advisor';
import { formatMoney } from '$lib/money';
import { CURRENCY_KEY } from '$lib/money-context';

// заголовок страницы показывает страну из данных layout
vi.mock('$app/state', () => ({
	page: { data: { country: 'UA', currency: 'UAH' }, url: new URL('http://localhost/advisor') },
	navigating: { to: null, from: null }
}));

const NOW = new Date('2026-11-17T12:00:00Z');
const TZ = 'Europe/Kyiv';
const uah = (n: number) => n * 100;
const m = (n: number) => formatMoney(uah(n));

const categories = [
	{ id: 'sal', kind: 'INCOME' as const, name: 'Зарплата', icon: 'salary' },
	{ id: 'home', kind: 'EXPENSE' as const, name: 'Жильё', icon: 'home' },
	{ id: 'cafe', kind: 'EXPENSE' as const, name: 'Кафе', icon: 'cafe' }
];

function month(key: string, cafe = 6_000): MonthCell[] {
	return [
		{ month: key, type: 'INCOME', categoryId: 'sal', total: uah(40_000) },
		{ month: key, type: 'EXPENSE', categoryId: 'home', total: uah(15_000) },
		{ month: key, type: 'EXPENSE', categoryId: 'cafe', total: uah(cafe) }
	];
}

function page(
	over: Partial<AdvisorInput> = {},
	reports = { telegram: true, weekly: true, monthly: true }
) {
	const input: AdvisorInput = {
		now: NOW,
		tz: TZ,
		cells: [...month('2026-08'), ...month('2026-09'), ...month('2026-10')],
		saved: new Map([
			['2026-10', uah(5_000)],
			['2026-11', uah(1_000)]
		]),
		categories,
		firstTxAt: new Date('2026-07-01T09:00:00Z'),
		goals: { base: { value: 100, currency: 'USD' }, changes: [] },
		rates: { USD: { current: 45.39, date: '2026-11-17', monthEnd: { '2026-10': 45.53 } } },
		...over
	};
	const advice = analyze(input);
	const goalRates = { [advice.currency]: 1, [advice.goal.currency]: advice.goal.rate };
	return render(Page, {
		props: { data: { advice, reports, accounts: [], savings: null, goalRates } } as never,
		// валюта страны — из контекста корневого layout
		context: new Map([[CURRENCY_KEY, () => input.currency ?? 'UAH']])
	}).body;
}

describe('страница «Наставник»', () => {
	it('цель 100 $ в гривнах по курсу НБУ и команда бота', () => {
		const body = page();
		expect(body).toContain('Отложено в ноябре');
		expect(body).toContain(`из ${m(4_539)}`);
		expect(body).toContain('Цель: 100\u00a0$ в месяц, это');
		expect(body).toContain('по курсу НБУ 45,39 ₴ за 1 $ на 17 ноября');
		expect(body).toContain('«нз 3539»');
		expect(body).toContain('Изменить цель');
	});

	it('этот месяц: что делать сейчас и как это посчитано', () => {
		const body = page();
		expect(body).toContain(`Отложить ${m(3_539)}`);
		expect(body).toContain('Если доход придёт как обычно, на цель хватит.');
		expect(body).toContain('Заработано в ноябре');
		expect(body).toContain('Ещё придёт, если как обычно');
		expect(body).toContain('Можно потратить');
		expect(body).toContain('в день');
	});

	it('совет — по среднему месяцу, без сумм по категориям', () => {
		const body = page();
		expect(body).toContain('сразу в день зарплаты, а живи на остальное');
		expect(body).toContain('В среднем за месяц приходит');
		expect(body).toContain('на цель хватает');
		expect(body).toContain('Оценка за 3 месяца');
		expect(body).not.toContain('Жильё');
	});

	it('итоги: выполнено — и сколько сверху', () => {
		const body = page();
		expect(body).toContain('Октябрь 2026');
		expect(body).toContain('больше цели');
	});

	it('итоги: не выполнено — с причиной', () => {
		const body = page({ saved: new Map() });
		expect(body).toContain('Октябрь 2026');
		expect(body).toContain('но их не отложили');
	});

	it('первый месяц учёта — когда будет первый итог', () => {
		const body = page({
			cells: month('2026-11'),
			saved: new Map(),
			firstTxAt: new Date('2026-11-03T09:00:00Z')
		});
		expect(body).toContain('Оценка по 15 дням учёта');
		expect(body).toContain('Первый итог будет 1 декабря');
	});

	it('без Telegram — зовёт подключить', () => {
		expect(page({}, { telegram: false, weekly: true, monthly: true })).toContain(
			'Подключи Telegram'
		);
	});

	it('данных нет — просит записать доходы', () => {
		const body = page({ cells: [], saved: new Map(), firstTxAt: null });
		expect(body).toContain('Доходов в ноябре пока нет');
		expect(body).toContain('Нужно ещё немного записей');
	});

	it('в другой стране — цель и суммы в её валюте, курс не НБУ', () => {
		const body = page({
			currency: 'EUR',
			rates: { USD: { current: 0.9, date: '2026-11-17', monthEnd: {} } }
		});
		const eur = (n: number) => formatMoney(uah(n), { code: 'EUR' });
		// $100 по 0,9 € = 90 €
		expect(body).toContain(`из ${eur(90)}`);
		expect(body).toContain('по курсу 0,9 € за 1 $ на 17 ноября');
		expect(body).not.toContain('НБУ');
		// ни одной суммы в гривнах (страна в заголовке — из layout, тут не проверяем)
		expect(body).not.toMatch(/\d[\s\u00a0]₴/);
	});

	it('в долларах — без курса', () => {
		const body = page({
			currency: 'USD',
			rates: { USD: { current: 1, date: '2026-11-17', monthEnd: {} } }
		});
		expect(body).toContain('Цель: 100\u00a0$ в месяц.');
		expect(body).not.toContain('по курсу');
	});

	it('своя цель во франках: сколько это в гривнах, по какому курсу', () => {
		const body = page({
			goals: {
				base: { value: 100, currency: 'USD' },
				changes: [{ month: '2026-11', value: 100, currency: 'CHF' }]
			},
			rates: {
				USD: { current: 45.39, date: '2026-11-17', monthEnd: { '2026-10': 45.53 } },
				CHF: { current: 50, date: '2026-11-17', monthEnd: {} }
			}
		});
		expect(body).toContain(`из ${m(5_000)}`);
		expect(body).toContain(`Цель: 100\u00a0CHF в месяц, это ${m(5_000).replace(/ ₴$/, '\u00a0₴')}`);
		expect(body).toContain('по курсу 50 ₴ за 1 CHF на 17 ноября');
		expect(body).not.toContain('НБУ');
		// октябрь судим по тогдашней цели — 100 $
		expect(body).toContain('Цель была 100\u00a0$');
	});

	it('цель в гривнах при учёте в гривнах — без курса', () => {
		const body = page({
			goals: {
				base: { value: 100, currency: 'USD' },
				changes: [{ month: '2026-11', value: 5_000, currency: 'UAH' }]
			},
			rates: {
				USD: { current: 45.39, date: '2026-11-17', monthEnd: {} },
				UAH: { current: 1, date: '2026-11-17', monthEnd: {} }
			}
		});
		expect(body).toContain(`из ${m(5_000)}`);
		expect(body).toMatch(/Цель: 5\s000\s₴ в месяц\. Считаются/);
	});
});
