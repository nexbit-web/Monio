import { describe, expect, it } from 'vitest';
import {
	dayCount,
	daysBetween,
	dayTitle,
	monthGrid,
	checkRange,
	earliestDay,
	isHigh,
	niceScale,
	percentOf,
	periodLabel,
	quickRanges,
	rangeLabel,
	shapeReport,
	shareLabel
} from './analytics.ts';

describe('подписи периода', () => {
	it('месяцы и дни по-русски', () => {
		expect(periodLabel(3)).toBe('3 месяца');
		expect(periodLabel(6)).toBe('6 месяцев');
		expect(periodLabel(12)).toBe('12 месяцев');
		expect(dayCount(1)).toBe('1 день');
		expect(dayCount(3)).toBe('3 дня');
		expect(dayCount(9)).toBe('9 дней');
		expect(dayCount(11)).toBe('11 дней');
		expect(dayCount(21)).toBe('21 день');
	});

	it('свои даты коротко', () => {
		expect(rangeLabel('2026-12-24', '2026-12-24', 2026)).toBe('24 декабря');
		expect(rangeLabel('2026-12-23', '2026-12-31', 2026)).toBe('23–31 декабря');
		expect(rangeLabel('2026-11-28', '2026-12-03', 2026)).toBe('28 ноября – 3 декабря');
	});

	it('коротко для телефона', () => {
		expect(rangeLabel('2026-12-25', '2026-12-29', 2026, true)).toBe('25–29 дек');
		expect(rangeLabel('2026-11-28', '2026-12-03', 2026, true)).toBe('28 ноя – 3 дек');
	});

	it('прошлый год — с годом', () => {
		expect(rangeLabel('2025-12-23', '2025-12-31', 2026)).toBe('23–31 декабря 2025');
		expect(rangeLabel('2025-12-28', '2026-01-03', 2026)).toBe('28 декабря 2025 – 3 января 2026');
	});

	it('день в таблице — с днём недели', () => {
		expect(dayTitle('2026-12-31', 2026)).toBe('Четверг, 31 декабря');
		expect(dayTitle('2026-12-23', 2026)).toBe('Среда, 23 декабря');
	});
});

describe('даты из адреса', () => {
	const today = '2026-12-31';

	it('нет дат — месяцы', () => {
		expect(checkRange(null, null, today)).toBeNull();
		expect(checkRange('', '', today)).toBeNull();
	});

	it('обычный период и один день', () => {
		expect(checkRange('2026-12-08', '2026-12-17', today)).toEqual({
			from: '2026-12-08',
			to: '2026-12-17'
		});
		expect(checkRange(today, today, today)).toEqual({ from: today, to: today });
	});

	it('назад — последние 12 месяцев вместе с текущим', () => {
		expect(earliestDay(today)).toBe('2026-01-01');
		expect(earliestDay('2027-03-15')).toBe('2026-04-01');
		expect(checkRange('2026-01-01', today, today)).not.toHaveProperty('error');
		expect(checkRange('2025-12-31', today, today)).toHaveProperty('error');
	});

	it('не так — понятная ошибка, а не пустая страница', () => {
		expect(checkRange('2026-02-30', '2026-03-02', today)).toEqual({
			error: 'Таких дат нет. Выбери даты в календаре.'
		});
		expect(checkRange('2026-12-01', null, today)).toHaveProperty('error');
		expect(checkRange('abc', today, today)).toHaveProperty('error');
		expect(checkRange('2026-12-17', '2026-12-08', today)).toEqual({
			error: 'Начало периода позже конца. Выбери даты в календаре.'
		});
		expect(checkRange('2026-12-30', '2027-01-02', today)).toEqual({
			error: 'Этот день ещё не наступил. Выбери даты в календаре.'
		});
	});
});

describe('шкала графика', () => {
	it('круглый шаг, не больше пяти шагов, от нуля', () => {
		// самый высокий столбик 1 040 € — шкала до 1 250 € шагом 250
		expect(niceScale(104000)).toEqual({
			roof: 125000,
			ticks: [0, 25000, 50000, 75000, 100000, 125000]
		});
		expect(niceScale(46000).ticks).toEqual([0, 10000, 20000, 30000, 40000, 50000]);
		expect(niceScale(787).ticks).toEqual([0, 200, 400, 600, 800]);
	});

	it('пустой график — всё равно шкала до 1 €', () => {
		expect(niceScale(0)).toEqual({ roof: 100, ticks: [0, 20, 40, 60, 80, 100] });
	});

	it('шагов никогда не больше пяти', () => {
		for (const top of [1, 99, 101, 555, 9999, 123456, 7654321, 99999999]) {
			const { ticks, roof } = niceScale(top);
			expect(ticks.length - 1).toBeLessThanOrEqual(5);
			expect(roof).toBeGreaterThanOrEqual(top);
			expect(ticks[0]).toBe(0);
		}
	});
});

describe('доли и «больше обычного»', () => {
	it('доля меньше половины процента — «<1 %»', () => {
		expect(shareLabel(57, 100)).toBe('57\u00a0%');
		expect(shareLabel(4, 1000)).toBe('<1\u00a0%');
		expect(shareLabel(0, 0)).toBe('0\u00a0%');
	});

	it('выше средней на 15 % и только от трёх месяцев', () => {
		const cafe = [6420, 11280, 4850, 7340, 5610, 8925];
		expect(isHigh(cafe, 11280)).toBe(true);
		expect(isHigh(cafe, 8925)).toBe(true);
		expect(isHigh(cafe, 7340)).toBe(false);
		expect(isHigh([0, 100, 500], 500)).toBe(false);
	});
});

describe('форма отчёта', () => {
	const days = (list: [string, number, number][]) =>
		new Map(list.map(([k, income, expense]) => [k, { income, expense }]));

	it('6 месяцев — месяцы, в среднее не идёт текущий', () => {
		const r = shapeReport({
			from: '2026-07-01',
			to: '2026-12-31',
			custom: false,
			nowMonth: '2026-12',
			days: days([
				['2026-10-05', 98000, 0],
				['2026-10-20', 0, 70000],
				['2026-11-05', 98000, 80000],
				['2026-12-31', 0, 50000]
			])
		});
		expect(r.daily).toBe(false);
		expect(r.bars.map((b) => b.key)).toEqual([
			'2026-07',
			'2026-08',
			'2026-09',
			'2026-10',
			'2026-11',
			'2026-12'
		]);
		expect(r.months).toHaveLength(6);
		expect(r.bars[3]).toEqual({
			key: '2026-10',
			from: '2026-10-01',
			to: '2026-10-31',
			income: 98000,
			expense: 70000
		});
		expect(r.income).toBe(196000);
		expect(r.expense).toBe(200000);
		// октябрь и ноябрь закончились, декабрь ещё нет
		expect(r.perMonth).toBe(75000);
		expect(r.perDay).toBeNull();
	});

	it('операции только в одном месяце — его дни, с первого числа', () => {
		const r = shapeReport({
			from: '2026-07-01',
			to: '2026-12-31',
			custom: false,
			nowMonth: '2026-12',
			days: days([
				['2026-12-23', 0, 149],
				['2026-12-30', 20000, 376]
			])
		});
		expect(r.daily).toBe(true);
		expect(r.solo).toBe('2026-12');
		expect(r.bars).toHaveLength(31);
		expect(r.bars[0].key).toBe('2026-12-01');
		expect(r.months).toEqual([]);
		// первый месяц ещё идёт — средних за месяц нет
		expect(r.perMonth).toBeNull();
	});

	it('свои даты до 31 дня — дни, расходы в день делятся на все дни', () => {
		const r = shapeReport({
			from: '2026-12-01',
			to: '2026-12-31',
			custom: true,
			nowMonth: '2026-12',
			days: days([['2026-12-05', 104000, 74170]])
		});
		expect(r.daily).toBe(true);
		expect(r.solo).toBeNull();
		expect(r.bars).toHaveLength(31);
		expect(r.perDay).toBe(2393);
		expect(r.perMonth).toBeNull();
	});

	it('свои даты длиннее 31 дня — месяцы, крайние обрезаны датами', () => {
		const r = shapeReport({
			from: '2026-10-15',
			to: '2026-12-10',
			custom: true,
			nowMonth: '2026-12',
			days: days([
				['2026-10-14', 0, 999],
				['2026-10-15', 0, 100],
				['2026-12-10', 0, 200]
			])
		});
		expect(r.daily).toBe(false);
		expect(r.months.map((m) => [m.from, m.to])).toEqual([
			['2026-10-15', '2026-10-31'],
			['2026-11-01', '2026-11-30'],
			['2026-12-01', '2026-12-10']
		]);
		expect(r.expense).toBe(300);
	});

	it('один день — без средних', () => {
		const r = shapeReport({
			from: '2026-12-05',
			to: '2026-12-05',
			custom: true,
			nowMonth: '2026-12',
			days: days([['2026-12-05', 0, 500]])
		});
		expect(r.length).toBe(1);
		expect(r.perDay).toBeNull();
	});
});

describe('календарь', () => {
	it('декабрь 2026 начинается со вторника', () => {
		const weeks = monthGrid('2026-12');
		expect(weeks[0]).toEqual([
			null,
			'2026-12-01',
			'2026-12-02',
			'2026-12-03',
			'2026-12-04',
			'2026-12-05',
			'2026-12-06'
		]);
		expect(weeks.at(-1)?.slice(0, 4)).toEqual([
			'2026-12-28',
			'2026-12-29',
			'2026-12-30',
			'2026-12-31'
		]);
		expect(weeks.every((w) => w.length === 7)).toBe(true);
	});

	it('быстрые кнопки', () => {
		expect(quickRanges('2026-12-31')).toEqual([
			{ label: 'Сегодня', from: '2026-12-31', to: '2026-12-31' },
			{ label: 'Вчера', from: '2026-12-30', to: '2026-12-30' },
			{ label: '7 дней', from: '2026-12-25', to: '2026-12-31' },
			{ label: 'Месяц', from: '2026-12-01', to: '2026-12-31' }
		]);
	});

	it('дни между датами включительно', () => {
		expect(daysBetween('2026-12-29', '2026-12-31')).toEqual([
			'2026-12-29',
			'2026-12-30',
			'2026-12-31'
		]);
	});
});

describe('доля', () => {
	it('проценты целым и ноль', () => {
		expect(percentOf(17865, 20000)).toBe(89);
		expect(percentOf(5, 0)).toBeNull();
	});
});
