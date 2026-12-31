import { describe, expect, it } from 'vitest';
import { countsByLedger } from './stats.ts';

const row = (categoryId: string | null, country: string, currency: string, n: number) => ({
	categoryId,
	country,
	currency,
	_count: { _all: n }
});

describe('число операций по странам', () => {
	const rows = [
		row('food', 'DE', 'EUR', 104),
		row('food', 'UA', 'UAH', 380),
		row('cafe', 'UA', 'UAH', 7),
		row(null, 'DE', 'EUR', 3)
	];
	const counts = countsByLedger(rows, (r) => r.categoryId, { country: 'DE', currency: 'EUR' });

	it('на странице — только операции страны учёта', () => {
		expect(counts.here.get('food')).toBe(104);
		expect(counts.here.has('cafe')).toBe(false);
	});

	it('для удаления — все страны', () => {
		expect(counts.all.get('food')).toBe(484);
		expect(counts.all.get('cafe')).toBe(7);
	});

	it('операции без категории не считаются', () => {
		expect(counts.all.size).toBe(2);
	});

	it('та же страна в другой валюте — уже другой учёт', () => {
		const c = countsByLedger([row('food', 'DE', 'USD', 5)], (r) => r.categoryId, {
			country: 'DE',
			currency: 'EUR'
		});
		expect(c.here.has('food')).toBe(false);
		expect(c.all.get('food')).toBe(5);
	});
});
