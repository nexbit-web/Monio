import { describe, expect, it } from 'vitest';
import { compareBasis, paceKind, sameAmount, spendPerDay, whenLabel } from './home';

describe('spendPerDay', () => {
	it('считает как в макете: (200 − 21,35 − 94) ÷ 1 день → 84 €', () => {
		const r = spendPerDay({
			income: 20000,
			expense: 2135,
			saved: 0,
			goal: 9400,
			day: 31,
			days: 31
		});
		expect(r.left).toBe(8465);
		expect(r.perDay).toBe(8400);
		expect(r.daysLeft).toBe(1);
	});

	it('делит на оставшиеся дни вместе с сегодняшним и округляет вниз', () => {
		const r = spendPerDay({
			income: 120000,
			expense: 73260,
			saved: 4000,
			goal: 9400,
			day: 18,
			days: 31
		});
		expect(r.left).toBe(37340);
		expect(r.daysLeft).toBe(14);
		expect(r.perDay).toBe(2600);
	});

	it('отложенное сверх цели тоже вычитает', () => {
		const r = spendPerDay({
			income: 50000,
			expense: 0,
			saved: 20000,
			goal: 9400,
			day: 1,
			days: 30
		});
		expect(r.left).toBe(30000);
	});

	it('меньше нуля не показывает', () => {
		const r = spendPerDay({ income: 0, expense: 500, saved: 0, goal: 9400, day: 5, days: 30 });
		expect(r.left).toBeLessThan(0);
		expect(r.perDay).toBe(0);
	});
});

describe('whenLabel', () => {
	const tz = 'Europe/Berlin';
	const now = new Date('2026-12-31T15:00:00Z');

	it('сегодня и вчера — словами', () => {
		expect(whenLabel(new Date('2026-12-31T11:09:00Z'), tz, now)).toBe('Сегодня, 12:09');
		expect(whenLabel(new Date('2026-12-30T19:34:00Z'), tz, now)).toBe('Вчера, 20:34');
	});

	it('раньше — датой, прошлый год — с годом', () => {
		expect(whenLabel(new Date('2026-12-24T09:05:00Z'), tz, now)).toBe('24 декабря, 10:05');
		expect(whenLabel(new Date('2025-11-03T09:05:00Z'), tz, now)).toBe('3 ноября 2025, 10:05');
	});
});

describe('compareBasis', () => {
	it('текущий месяц — к тому же числу прошлого, не дальше его конца', () => {
		expect(
			compareBasis({
				isCurrent: true,
				day: 18,
				prevDays: 30,
				prevMonthIndex: 10,
				prevMonthPrep: 'ноябре'
			}).phrase
		).toBe('к 18 ноября');
		expect(
			compareBasis({
				isCurrent: true,
				day: 31,
				prevDays: 30,
				prevMonthIndex: 10,
				prevMonthPrep: 'ноябре'
			}).phrase
		).toBe('к 30 ноября');
	});

	it('прошедший месяц — с прошлым целиком', () => {
		expect(
			compareBasis({
				isCurrent: false,
				day: 30,
				prevDays: 31,
				prevMonthIndex: 9,
				prevMonthPrep: 'октябре'
			}).phrase
		).toBe('в октябре');
	});
});

describe('paceKind', () => {
	it('меньше — спокойный, больше — быстрый, почти поровну — так же', () => {
		expect(paceKind(73260, 86065)).toBe('calm');
		expect(paceKind(90000, 86065)).toBe('fast');
		expect(paceKind(86100, 86065)).toBe('same');
		expect(sameAmount(0, 50)).toBe(true);
	});
});
