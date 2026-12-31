import type { Component } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { SettingsData } from '$lib/settings';
import Wrap from './testing/wrap.svelte';
import General from './general.svelte';
import Account from './account.svelte';
import Telegram from './telegram.svelte';
import ApplePay from './apple-pay.svelte';

const DATA: SettingsData = {
	profile: { name: 'Аня', email: 'anya@example.com' },
	region: { country: 'PL', timezone: 'Europe/Warsaw' },
	reports: { weekly: true, monthly: false },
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

describe('разделы окна настроек', () => {
	it('общие: тема, страна и пояс, выгрузка', () => {
		const body = html(General);
		expect(body).toContain('Как в системе');
		expect(body).toContain('Польша, zł');
		expect(body).toMatch(/<option value="Europe\/Warsaw"[^>]*>Варшава \(UTC\+[12]\)<\/option>/);
		expect(body).toContain('Все операции: Польша');
		expect(body).toContain('href="/transactions/export?m=all"');
	});

	it('пояс из другой страны остаётся в списке', () => {
		const body = html(General, { ...DATA, region: { country: 'PL', timezone: 'Europe/Kyiv' } });
		expect(body).toContain('value="Europe/Warsaw"');
		expect(body).toContain('value="Europe/Kyiv"');
	});

	it('аккаунт: имя, почта, предупреждение о пароле, устройства', () => {
		const body = html(Account);
		expect(body).toContain('value="Аня"');
		expect(body).toContain('anya@example.com');
		expect(body).toContain('Пароль известен всем');
		expect(body).toContain('Ещё 1 устройство');
		expect(body).toContain('action="/logout"');
	});

	it('Telegram: подключённый аккаунт, отчёты переключателями', () => {
		const body = html(Telegram);
		expect(body).toContain('Аня');
		expect(body).toContain('@anya');
		expect(body).toContain('Подключить ещё один');
		expect(body).toMatch(/role="switch"[^>]*aria-checked="true"[^>]*aria-label="Отчёт за неделю"/);
		expect(body).toMatch(/role="switch"[^>]*aria-checked="false"[^>]*aria-label="Отчёт за месяц"/);
	});

	it('Telegram не подключён — отчёты выключены и подсказка', () => {
		const body = html(Telegram, { ...DATA, telegram: { ...DATA.telegram, links: [] } });
		expect(body).toContain('Подключить Telegram');
		expect(body).toContain('Чтобы получать отчёты, подключи Telegram.');
		expect(body).toMatch(/role="switch"[^>]*disabled/);
	});

	it('Apple Pay: не подключено — «Подключить»; подключено — ключ и отключение', () => {
		const off = html(ApplePay);
		expect(off).toContain('Оплаты запишутся сами');
		expect(off).toContain('Подключить');

		const on = html(ApplePay, {
			...DATA,
			applePay: { since: '2026-12-01T10:00:00.000Z', lastAt: null }
		});
		expect(on).toContain('Подключено');
		expect(on).toContain('Оплат пока не было');
		expect(on).toContain('Выпущен 1 декабря');
		expect(on).toContain('Выпустить новый');
		expect(on).toContain('Отключить');
	});
});
