import { describe, expect, it } from 'vitest';
import type { Advice, GoalMonth } from './advisor.ts';
import { formatMoney } from './money.ts';
import {
	breakdown,
	firstSummary,
	goalLine,
	headline,
	historyRow,
	nzCommand,
	suggestion,
	tip
} from './mentor.ts';

const money = (kop: number) => formatMoney(kop, { code: 'EUR' });
/** Неразрывные пробелы — обычными: так проще читать ожидаемое. */
const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');

/** Макет «1 Основной экран»: 31 декабря, заработано 200 €, потрачено 21,35 €, цель 100 $ = 94 €. */
function advice(patch: Partial<Advice> = {}, month: Partial<Advice['month']> = {}): Advice {
	return {
		currency: 'EUR',
		mode: 'estimate',
		months: 0,
		days: 9,
		goal: { value: 100, currency: 'USD', rate: 0.94, rateDate: '2026-12-30', amount: 9400 },
		income: 20000,
		expense: 7200,
		free: 12800,
		plan: { kind: 'enough', gap: 0, maxSpend: 10600 },
		month: {
			key: '2026-12',
			day: 31,
			days: 31,
			income: 20000,
			expense: 2135,
			saved: 0,
			remaining: 9400,
			free: 17865,
			expectedIncome: 20000,
			left: 8400,
			perDay: 8400,
			projected: null,
			canSave: null,
			status: 'ok',
			...month
		},
		history: [],
		...patch
	};
}

describe('headline', () => {
	it('денег хватает — отложи и сколько останется на сегодня', () => {
		expect(headline(advice(), money)).toBe(
			'Денег на цель хватает. Отложи 94 €, и на сегодня останется 84,65 €.'
		);
	});

	it('до конца месяца, если дней больше одного', () => {
		expect(headline(advice({}, { day: 18 }), money)).toContain('до конца месяца останется');
	});

	it('цель выполнена', () => {
		const a = advice({}, { saved: 9400, remaining: 0, free: 8465, status: 'done' });
		expect(headline(a, money)).toBe(
			'Цель на декабрь выполнена. Сегодня можно потратить ещё 84,65 €.'
		);
	});

	it('цель больше возможностей', () => {
		const a = advice(
			{ goal: { value: 300, currency: 'USD', rate: 0.94, rateDate: '2026-12-30', amount: 28200 } },
			{ remaining: 28200, status: 'short' }
		);
		expect(headline(a, money)).toBe(
			'На всю цель пока не хватает 103,35 €. Можно отложить 178,65 €.'
		);
		expect(suggestion(a)).toBe(17865);
	});
});

describe('breakdown', () => {
	it('заработано − потрачено − цель = можно потратить, и в день', () => {
		expect(breakdown(advice(), money)).toEqual([
			{ label: 'Заработано в декабре', value: '200 €' },
			{ label: 'Потрачено', value: '−21,35 €' },
			{ label: 'На цель', value: '−94 €' },
			{ label: 'Можно потратить', value: '84,65 €', strong: true },
			{ label: 'Остался 1 день', value: '≈ 84 € в день', muted: true }
		]);
	});

	it('не хватает — без строки «в день»', () => {
		const a = advice(
			{ goal: { value: 300, currency: 'USD', rate: 0.94, rateDate: '2026-12-30', amount: 28200 } },
			{ remaining: 28200, status: 'short' }
		);
		const rows = breakdown(a, money);
		expect(rows.at(-1)).toEqual({
			label: 'Не хватает',
			value: '103,35 €',
			strong: true,
			warn: true
		});
	});

	it('осталось 14 дней', () => {
		const rows = breakdown(advice({}, { day: 18 }), money);
		expect(rows.at(-1)?.label).toBe('Осталось 14 дней');
	});
});

describe('goalLine', () => {
	it('цель, курс, команда бота', () => {
		expect(plain(goalLine(advice(), money))).toBe(
			'Цель: 100 $ в месяц, это 94 € по курсу 0,94 € за 1 $ на 30 декабря. Считаются только переводы на счёт «Накопления». В Telegram то же самое делает команда «нз 94».'
		);
	});

	it('цель в валюте учёта — без курса', () => {
		const a = advice({
			goal: { value: 94, currency: 'EUR', rate: 1, rateDate: '2026-12-31', amount: 9400 }
		});
		expect(plain(goalLine(a, money))).toMatch(/^Цель: 94 € в месяц\. Считаются/);
	});

	it('валюта цели намного дешевле — курс наоборот: 44,44 ₴ за 1 €', () => {
		const a = advice({
			goal: { value: 4_000, currency: 'UAH', rate: 0.0225, rateDate: '2026-12-30', amount: 9000 }
		});
		expect(plain(goalLine(a, money))).toMatch(
			/^Цель: 4 000 ₴ в месяц, это 90 € по курсу 44,44 ₴ за 1 € на 30 декабря\./
		);
	});

	it('курс недоступен — «примерно»', () => {
		const a = advice({
			goal: { value: 100, currency: 'USD', rate: 0.94, rateDate: null, amount: 9400 }
		});
		expect(plain(goalLine(a, money))).toMatch(
			/^Цель: 100 \$ в месяц, это примерно 94 €: курс сейчас недоступен, взят 0,94 € за 1 \$\./
		);
	});
});

describe('tip', () => {
	it('хватает', () => {
		const t = tip(advice(), money);
		expect(t.title).toBe('Откладывай 94 € сразу в день зарплаты, а живи на остальное');
		expect(t.text).toBe(
			'В среднем за месяц приходит 200 € и уходит 72 €. Остаётся 128 €, на цель хватает.'
		);
		expect(t.basis).toBe('Оценка по 9 дням учёта');
	});

	it('цель больше, чем остаётся, — предлагает поменьше', () => {
		const t = tip(
			advice({
				goal: { value: 300, currency: 'USD', rate: 0.94, rateDate: '2026-12-30', amount: 28200 },
				plan: { kind: 'gap', gap: 15400, maxSpend: -8200 }
			}),
			money
		);
		expect(plain(t.title)).toBe('Цель сейчас больше, чем остаётся. Попробуй 136 $ в месяц');
		expect(t.setGoal).toBe(136);
	});

	it('предлагает круглую сумму: 3 712 ₴ → 3 700 ₴', () => {
		const t = tip(
			advice({
				currency: 'UAH',
				goal: {
					value: 10_000,
					currency: 'UAH',
					rate: 1,
					rateDate: '2026-12-31',
					amount: 1_000_000
				},
				free: 371_250,
				plan: { kind: 'gap', gap: 628_750, maxSpend: 0 }
			}),
			money
		);
		expect(plain(t.title)).toBe('Цель сейчас больше, чем остаётся. Попробуй 3 700 ₴ в месяц');
		expect(t.setGoal).toBe(3_700);
	});

	it('по истории — «Оценка за 3 месяца»', () => {
		expect(tip(advice({ mode: 'history', months: 3 }), money).basis).toBe('Оценка за 3 месяца');
	});
});

describe('итоги', () => {
	const h: GoalMonth = {
		key: '2026-09',
		partial: false,
		income: 0,
		expense: 0,
		saved: 11000,
		target: { value: 100, currency: 'USD' },
		rate: 0.94,
		goal: 9400,
		met: true,
		reasons: []
	};

	it('сверх цели', () => {
		expect(historyRow(h, money)).toEqual({
			title: 'Сентябрь 2026',
			lines: ['На 16 € больше цели']
		});
	});

	it('причина — что выросло', () => {
		const row = historyRow(
			{
				...h,
				saved: 6000,
				met: false,
				reasons: [
					{
						id: 'expense-up',
						amount: 4800,
						usual: 50000,
						top: [{ id: 'c', name: 'Кафе', icon: null, delta: 4800 }]
					}
				]
			},
			money
		);
		expect(row.lines).toEqual(['На «Кафе» ушло на 48 € больше обычного']);
	});

	it('цель тогда была другой — так и пишем', () => {
		expect(plain(historyRow(h, money, { value: 100, currency: 'CHF' }).lines.at(-1)!)).toBe(
			'Цель была 100 $'
		);
		expect(historyRow(h, money, { value: 100, currency: 'USD' }).lines).toEqual([
			'На 16 € больше цели'
		]);
	});

	it('первый итог', () => {
		expect(firstSummary(advice(), money)).toBe(
			'Первый итог будет 1 января: получилось ли отложить 94 € в декабре, а если нет, то почему.'
		);
	});
});

it('nzCommand — без пробелов в числе', () => {
	expect(nzCommand(17865)).toBe('нз 178,65');
	expect(nzCommand(120000)).toBe('нз 1200');
});
