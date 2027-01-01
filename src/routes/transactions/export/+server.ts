import { db } from '$lib/server/db';
import { filtersWhere, parseFilters } from '$lib/server/finance/filters';
import { dayKeyOf, formatTime } from '$lib/date';
import { countryName, ledgerOf } from '$lib/countries';
import type { RequestHandler } from './$types';

const TYPE_LABEL = {
	EXPENSE: 'Расход',
	INCOME: 'Доход',
	TRANSFER: 'Перевод',
	DEPOSIT: 'Внесение'
} as const;
const SOURCE_LABEL = { WEB: 'Сайт', TELEGRAM: 'Telegram', APPLE_PAY: 'Apple Pay' } as const;

/** Экранирование для CSV + защита от формул: Excel выполнит ячейку, начинающуюся с = + - @. */
function cell(v: string): string {
	const isNumber = /^-?\d+(,\d+)?$/.test(v);
	const safe = !isNumber && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
	return /[";\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/**
 * CSV под Excel: разделитель «;», запятая в дробях, BOM — чтобы кириллица открылась без кракозябр.
 * Как и список операций — записи страны, в которой сейчас ведётся учёт; страна и валюта — в колонках.
 */
export const GET: RequestHandler = async ({ locals, url }) => {
	const user = locals.user!;
	const tz = user.timezone;
	const filters = parseFilters(url.searchParams, tz);

	const rows = await db.transaction.findMany({
		where: filtersWhere(user.id, filters, tz, ledgerOf(user.country)),
		include: {
			category: { select: { name: true } },
			account: { select: { name: true } },
			toAccount: { select: { name: true } }
		},
		orderBy: { occurredAt: 'asc' },
		take: 100_000
	});

	const lines = [
		[
			'Дата',
			'Время',
			'Тип',
			'Категория',
			'Счёт',
			'Сумма',
			'Валюта',
			'Страна',
			'Комментарий',
			'Источник'
		]
	];
	for (const r of rows) {
		const sign = r.type === 'EXPENSE' ? -1 : 1;
		lines.push([
			dayKeyOf(r.occurredAt, tz),
			formatTime(r.occurredAt, tz),
			TYPE_LABEL[r.type],
			r.category?.name ?? (r.type === 'TRANSFER' || r.type === 'DEPOSIT' ? '' : 'Без категории'),
			r.toAccount ? `${r.account.name} → ${r.toAccount.name}` : r.account.name,
			((sign * r.amount) / 100).toFixed(2).replace('.', ','),
			r.currency,
			countryName(r.country),
			r.note ?? '',
			SOURCE_LABEL[r.source]
		]);
	}

	const csv = '﻿' + lines.map((l) => l.map(cell).join(';')).join('\r\n');
	const name = filters.month && filters.month !== 'all' ? filters.month : 'all';

	return new Response(csv, {
		headers: {
			'Content-Type': 'text/csv; charset=utf-8',
			'Content-Disposition': `attachment; filename="monio-${name}.csv"`,
			'Cache-Control': 'no-store'
		}
	});
};
