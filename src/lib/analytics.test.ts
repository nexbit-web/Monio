import { describe, expect, it } from 'vitest';
import {
	dayCount,
	daysBetween,
	dayTitle,
	monthGrid,
	parseRange,
	percentOf,
	periodLabel,
	quickRanges,
	rangeLabel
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

	it('обычный диапазон — как есть', () => {
		expect(parseRange('2026-12-23', '2026-12-31', today)).toEqual({
			from: '2026-12-23',
			to: '2026-12-31'
		});
	});

	it('перепутаны местами — меняем', () => {
		expect(parseRange('2026-12-31', '2026-12-23', today)).toEqual({
			from: '2026-12-23',
			to: '2026-12-31'
		});
	});

	it('будущее обрезаем сегодняшним днём, целиком в будущем — нет', () => {
		expect(parseRange('2026-12-30', '2027-01-05', today)?.to).toBe(today);
		expect(parseRange('2027-01-01', '2027-01-05', today)).toBeNull();
	});

	it('мусор и пустое — null', () => {
		expect(parseRange(null, '2026-12-01', today)).toBeNull();
		expect(parseRange('2026-13-01', '2026-12-01', today)).toBeNull();
	});

	it('не длиннее года', () => {
		const r = parseRange('2020-01-01', today, today)!;
		expect(daysBetween(r.from, r.to)).toHaveLength(366);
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
			{ label: 'Этот месяц', from: '2026-12-01', to: '2026-12-31' }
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
