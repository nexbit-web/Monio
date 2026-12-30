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
	}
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
