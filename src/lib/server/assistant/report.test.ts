import { describe, expect, it } from 'vitest';
import { resolvePeriod } from '../../report-period';
import { reportCard, type ReportFacts } from './cards';

const nb = (s: string) => s.replace(/\u00a0/g, ' ');

const week = resolvePeriod({ period: 'last_week' }, '2026-12-31');

const facts = (patch: Partial<ReportFacts> = {}): ReportFacts => ({
	period: week,
	income: 20000,
	expense: 11000,
	count: 9,
	prev: { income: 0, expense: 10000 },
	byDay: new Map([
		['2026-12-21', 1500],
		['2026-12-23', 6000],
		['2026-12-27', 3500]
	]),
	categories: [
		{ name: 'Продукты', amount: 7000, count: 5 },
		{ name: 'Кафе', amount: 4000, count: 3 }
	],
	biggest: { day: '2026-12-23', category: 'Продукты', note: 'Lidl', amount: 4200 },
	...patch
});

describe('отчёт за период', () => {
	const card = reportCard(facts(), 'EUR');

	it('главное — расходы периода; столбцы по дням недели', () => {
		expect(card.answer.label).toBe('Расходы за прошлую неделю');
		expect(card.answer.value).toBe(11000);
		const bars = card.answer.visual?.kind === 'bars' ? card.answer.visual.bars : [];
		expect(bars.map((b) => b.label)).toEqual(['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс']);
		expect(bars.filter((b) => b.top).map((b) => b.caption)).toEqual(['ср, 23 декабря']);
		expect(nb(bars[1].amount ?? '')).toBe('трат не было');
	});

	it('сравнение с неделей раньше, категории полосками, самая крупная трата', () => {
		expect(card.answer.rows?.map((r) => [r.label, nb(r.value), nb(r.note ?? '')])).toEqual([
			['Доходы', '200 €', 'Неделей раньше: 0 €'],
			['Расходы', '110 €', 'Неделей раньше: 100 €'],
			['Сэкономлено', '90 €', ''],
			['Самая крупная трата', '42 €', '23 дек · Продукты, Lidl']
		]);
		expect(card.answer.shares?.map((s) => [s.label, s.share])).toEqual([
			['Продукты', 64],
			['Кафе', 36]
		]);
		expect(nb(card.answer.text)).toBe(
			'Расходы на 10 % больше, чем неделей раньше. Больше всего ушло на «Продукты»: 70 €.'
		);
		expect(card.answer.basis).toBe('По 9 операциям, 21–27 декабря');
	});

	it('ИИ получает суммы словами и сравнение', () => {
		expect(card.facts.expenseChangePercent).toBe(10);
		expect(card.facts.period).toBe('за прошлую неделю');
		expect((card.facts.byDay as unknown[]).length).toBe(7);
	});

	it('длинный период — столбцы по месяцам', () => {
		const year = resolvePeriod({ period: 'last_year' }, '2026-12-31');
		const c = reportCard(
			facts({
				period: year,
				byDay: new Map([
					['2025-03-10', 500],
					['2025-03-20', 700],
					['2025-11-02', 900]
				])
			}),
			'EUR'
		);
		const bars = c.answer.visual?.kind === 'bars' ? c.answer.visual.bars : [];
		expect(bars).toHaveLength(12);
		expect(bars[2]).toMatchObject({ label: 'мар', value: 1200, caption: 'Март 2025' });
		expect(c.facts.byMonth).toBeTruthy();
	});

	it('пустой период — одна фраза', () => {
		const c = reportCard(facts({ income: 0, expense: 0, categories: [], biggest: null }), 'EUR');
		expect(c.answer.text).toBe('За прошлую неделю доходов и трат нет.');
		expect(c.answer.value).toBeUndefined();
	});

	it('доходов в периоде нет — без строки «Перерасход»', () => {
		const c = reportCard(facts({ income: 0 }), 'EUR');
		expect(c.answer.rows?.map((r) => r.label)).toEqual([
			'Доходы',
			'Расходы',
			'Самая крупная трата'
		]);
	});

	it('раньше трат не было — так и пишем', () => {
		const c = reportCard(facts({ prev: { income: 0, expense: 0 } }), 'EUR');
		expect(c.answer.text.startsWith('Неделей раньше трат не было.')).toBe(true);
	});
});
