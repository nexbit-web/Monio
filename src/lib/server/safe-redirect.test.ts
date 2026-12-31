import { describe, expect, it } from 'vitest';
import { safeRedirect } from './safe-redirect';

const origin = 'https://monio.example';

describe('safeRedirect', () => {
	it('свой путь — как есть, с запросом и якорем', () => {
		expect(safeRedirect('/', origin)).toBe('/');
		expect(safeRedirect('/transactions?month=2026-12', origin)).toBe('/transactions?month=2026-12');
		expect(safeRedirect('/help#bot', origin)).toBe('/help#bot');
	});

	it('чужой сайт — на главную, в каком бы виде его ни прислали', () => {
		for (const target of [
			'https://evil.com',
			'//evil.com',
			'/\\evil.com',
			'/\t/evil.com',
			'/\n/evil.com',
			'\\\\evil.com',
			'javascript:alert(1)',
			'evil.com',
			''
		])
			expect(safeRedirect(target, origin), JSON.stringify(target)).toBe('/');
	});
});
