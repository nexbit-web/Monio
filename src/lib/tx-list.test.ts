import { describe, expect, it } from 'vitest';
import {
	activeFilterCount,
	dayTotalParts,
	emptyListText,
	recordedVia,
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
