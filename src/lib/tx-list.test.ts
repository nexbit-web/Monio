import { describe, expect, it } from 'vitest';
import {
	activeFilterCount,
	ariaSort,
	dayTotalParts,
	emptyListText,
	filterButtonLabel,
	isFlatSort,
	nextSort,
	parseSort,
	recordedVia,
	sortBySum,
	submitLabel,
	totalsByDay
} from './tx-list.ts';

const at = (iso: string) => new Date(iso);

describe('totalsByDay', () => {
	it('складывает по дням в часовом поясе человека', () => {
		const days = totalsByDay(
			[
				{ type: 'EXPENSE', amount: 787, occurredAt: at('2026-12-31T11:09:00Z') },
				{ type: 'EXPENSE', amount: 376, occurredAt: at('2026-12-30T19:34:00Z') },
				{ type: 'INCOME', amount: 20000, occurredAt: at('2026-12-30T01:05:00Z') },
				// 23:30 по UTC — в Берлине уже 31-е
				{ type: 'DEPOSIT', amount: 100, occurredAt: at('2026-12-30T23:30:00Z') },
				{ type: 'TRANSFER', amount: 5000, occurredAt: at('2026-12-31T08:00:00Z') }
			],
			'Europe/Berlin'
		);
		expect(days['2026-12-31']).toEqual({ expense: 787, income: 0, deposit: 100, transfer: 5000 });
		expect(days['2026-12-30']).toEqual({ expense: 376, income: 20000, deposit: 0, transfer: 0 });
	});
});

describe('dayTotalParts', () => {
	const t = { expense: 283, income: 0, deposit: 29153, transfer: 5000 };

	it('потрачено, получено, внесено — без переводов', () => {
		expect(dayTotalParts(t, false)).toEqual([
			{ label: 'Потрачено', amount: 283, tone: 'plain' },
			{ label: 'Внесено', amount: 29153, tone: 'plain' }
		]);
		expect(dayTotalParts({ ...t, income: 20000 }, false)[1]).toEqual({
			label: 'Получено',
			amount: 20000,
			tone: 'plus'
		});
	});

	it('на вкладке «Переводы» — только переведено', () => {
		expect(dayTotalParts(t, true)).toEqual([{ label: 'Переведено', amount: 5000, tone: 'plain' }]);
		expect(dayTotalParts({ ...t, transfer: 0 }, true)).toEqual([]);
	});
});

describe('emptyListText', () => {
	it('месяц в предложном падеже, год — только если не текущий', () => {
		expect(emptyListText('TRANSFER', '2026-12', 2026)).toBe('Переводов в декабре не было');
		expect(emptyListText(null, '2025-05', 2026)).toBe('Операций в мае 2025 не было');
		expect(emptyListText('DEPOSIT', 'all', 2026)).toBe('Внесений пока не было');
		expect(emptyListText('INCOME', null, 2026)).toBe('Доходов за эти дни не было');
	});
});

describe('activeFilterCount', () => {
	const none = { category: null, account: null, source: null, q: '', from: null, to: null };

	it('считает включённые фильтры; период from–to — один', () => {
		expect(activeFilterCount(none)).toBe(0);
		expect(activeFilterCount({ ...none, account: 'acc1234567' })).toBe(1);
		expect(
			activeFilterCount({ ...none, source: 'APPLE_PAY', from: '2026-12-01', to: '2026-12-10' })
		).toBe(2);
	});
});

describe('подписи окна', () => {
	it('откуда запись', () => {
		expect(recordedVia('TELEGRAM', '12:09')).toBe('Записано через Telegram в 12:09');
		expect(recordedVia('APPLE_PAY', '08:15')).toBe('Записано через Apple Pay в 08:15');
		expect(recordedVia('WEB', '13:30')).toBe('Записано на сайте в 13:30');
	});

	it('кнопка новой операции', () => {
		expect(submitLabel('EXPENSE', '12,40 €')).toBe('Записать расход 12,40 €');
		expect(submitLabel('DEPOSIT', null)).toBe('Записать внесение');
	});
});

describe('порядок таблицы операций', () => {
	it('из адреса — только известные значения, иначе «сначала новые»', () => {
		expect(parseSort('old')).toBe('old');
		expect(parseSort('big')).toBe('big');
		expect(parseSort(null)).toBe('new');
		expect(parseSort('amount desc; drop')).toBe('new');
	});

	it('«Время» переключает новые и старые, с «Даты» возвращает дни', () => {
		expect(nextSort('new', 'time')).toBe('old');
		expect(nextSort('old', 'time')).toBe('new');
		expect(nextSort('big', 'time')).toBe('new');
		expect(nextSort('plus', 'time')).toBe('new');
	});

	it('«Сумма»: сначала крупные расходы, ещё раз — доходы', () => {
		expect(nextSort('new', 'sum')).toBe('big');
		expect(nextSort('big', 'sum')).toBe('plus');
		expect(nextSort('plus', 'sum')).toBe('big');
	});

	it('по сумме дней нет; aria-sort у активной колонки', () => {
		expect(isFlatSort('big')).toBe(true);
		expect(isFlatSort('old')).toBe(false);
		expect(ariaSort('new', 'time')).toBe('descending');
		expect(ariaSort('old', 'time')).toBe('ascending');
		expect(ariaSort('big', 'time')).toBe('none');
		expect(ariaSort('big', 'sum')).toBe('ascending');
		expect(ariaSort('plus', 'sum')).toBe('descending');
		expect(ariaSort('new', 'sum')).toBe('none');
	});

	it('по сумме: расход — минус; равные — новые выше', () => {
		const rows = [
			{ id: 'coffee', type: 'EXPENSE' as const, amount: 376, occurredAt: at('2026-12-30T10:00Z') },
			{ id: 'salary', type: 'INCOME' as const, amount: 20000, occurredAt: at('2026-12-30T02:00Z') },
			{ id: 'food', type: 'EXPENSE' as const, amount: 787, occurredAt: at('2026-12-31T12:00Z') },
			{ id: 'cash', type: 'DEPOSIT' as const, amount: 2053, occurredAt: at('2026-12-23T02:00Z') },
			{ id: 'food2', type: 'EXPENSE' as const, amount: 787, occurredAt: at('2026-12-24T12:00Z') }
		];
		expect(sortBySum(rows, 'big').map((r) => r.id)).toEqual([
			'food',
			'food2',
			'coffee',
			'cash',
			'salary'
		]);
		expect(sortBySum(rows, 'plus').map((r) => r.id)).toEqual([
			'salary',
			'cash',
			'coffee',
			'food',
			'food2'
		]);
		expect(rows[0].id).toBe('coffee'); // исходный массив не трогаем
	});
});

describe('кнопка фильтра', () => {
	it('ничего — «Фильтр», одно условие — само значение, два — «Фильтр: 2»', () => {
		expect(filterButtonLabel([])).toBe('Фильтр');
		expect(filterButtonLabel(['Продукты'])).toBe('Продукты');
		expect(filterButtonLabel(['Продукты', 'Карта'])).toBe('Фильтр: 2');
	});
});
