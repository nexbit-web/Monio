import type { Component } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { SettingsData } from '$lib/settings';
import Wrap from './testing/wrap.svelte';
import Profile from './profile.svelte';
import Region from './region.svelte';
import Security from './security.svelte';
import Telegram from './telegram.svelte';
import Advisor from './advisor.svelte';
import ApplePay from './apple-pay.svelte';

const DATA: SettingsData = {
	profile: { name: 'Аня', email: 'anya@example.com' },
	region: { country: 'PL', timezone: 'Europe/Warsaw' },
	reports: { weekly: true, monthly: false, goalUsd: 100 },
	security: { sessions: 2, knownPassword: true, demoEmail: false },
	telegram: {
		configured: true,
		username: 'Monio1_bot',
		links: [
			{
				telegramId: '42',
				username: 'anya',
				firstName: 'Аня',
				createdAt: '2026-11-01T10:00:00.000Z'
			}
		]
	},
	applePay: { since: null, lastAt: null }
};

const html = (page: Component<{ data: SettingsData }>, data = DATA) =>
	render(Wrap, { props: { page, data } }).body;

describe('страницы окна настроек', () => {
	it('формы отправляются в действия /settings', () => {
		expect(html(Profile)).toContain('action="/settings?/profile"');
		expect(html(Region)).toContain('action="/settings?/country"');
		expect(html(Security)).toContain('action="/settings?/security"');
		expect(html(Advisor)).toContain('action="/settings?/reports"');
		expect(html(Telegram)).toContain('action="/settings?/telegramUnlink"');
		expect(html(ApplePay)).toContain('action="/settings?/applePayToken"');
	});

	it('Apple Pay: не подключено — выпустить токен; подключено — дата и отключение', () => {
		const off = html(ApplePay);
		expect(off).toContain('Не подключено.');
		expect(off).toContain('Выпустить токен');
		expect(off).not.toContain('applePayRevoke');

		const on = html(ApplePay, {
			...DATA,
			applePay: { since: '2026-12-01T10:00:00.000Z', lastAt: null }
		});
		expect(on).toContain('Подключено');
		expect(on).toContain('токен от 1 декабря');
		expect(on).toContain('оплат пока не было');
		expect(on).toContain('Выпустить новый токен');
		expect(on).toContain('action="/settings?/applePayRevoke"');
		expect(on).toContain('href="/help#apple-pay"');
	});

	it('страна и время: выбранная страна и её пояс', () => {
		const body = html(Region);
		expect(body).toContain('name="country" value="PL"');
		expect(body).toContain('name="timezone"');
		expect(body).toMatch(/<option value="Europe\/Warsaw"[^>]*>Варшава \(UTC\+[12]\)<\/option>/);
	});

	it('пояс из другой страны остаётся в списке', () => {
		const body = html(Region, { ...DATA, region: { country: 'PL', timezone: 'Europe/Kyiv' } });
		expect(body).toContain('value="Europe/Warsaw"');
		expect(body).toContain('value="Europe/Kyiv"');
	});

	it('профиль, безопасность, Telegram — из данных', () => {
		expect(html(Profile)).toContain('anya@example.com');
		expect(html(Security)).toContain('Пароль известен всем.');
		const tg = html(Telegram);
		expect(tg).toContain('@anya');
		expect(tg).toContain('Подключить ещё один Telegram');
	});
});
