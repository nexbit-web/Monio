import { fail } from '@sveltejs/kit';
import { z } from 'zod';
import { isIconKey } from '$lib/icon-keys';
import { db } from '$lib/server/db';
import { accountBalances, countsByLedger } from '$lib/server/finance/stats';
import { saveTransaction } from '$lib/server/finance/transactions';
import { parseAmount } from '$lib/money';
import { toLocalInput } from '$lib/date';
import { ledgerOf, type Ledger } from '$lib/countries';
import { HIDE_SUMS_COOKIE } from './hide-sums';
import type { Actions, PageServerLoad } from './$types';

const schema = z.object({
	id: z
		.string()
		.max(40)
		.optional()
		.transform((v) => v || undefined),
	name: z
		.string()
		.trim()
		.min(1, 'Название не может быть пустым')
		.max(40, 'Название — до 40 символов'),
	icon: z.string().refine(isIconKey, 'Выбери иконку'),
	type: z.enum(['CARD', 'CASH', 'SAVINGS', 'OTHER']),
	openingBalance: z.string().max(20).optional(),
	isDefault: z.literal('on').optional()
});

/** Стартовый остаток может быть отрицательным (кредитка), поэтому знак разбираем отдельно. */
function parseBalance(raw: string | undefined): number | null {
	const s = (raw ?? '').trim();
	if (!s || s === '0') return 0;
	const negative = /^[-−]/.test(s);
	const value = parseAmount(s.replace(/^[-−]/, ''));
	return value === null ? null : negative ? -value : value;
}

/**
 * Начальный остаток счёта — в той стране, где его задали. В другой стране его
 * можно задать, только если там, откуда он, остаток нулевой: иначе потерялся бы.
 */
const sameLedger = (a: { country: string; currency: string }, l: Ledger) =>
	a.country === l.country && a.currency === l.currency;
const openingEditable = (
	a: { country: string; currency: string; openingBalance: number },
	l: Ledger
) => sameLedger(a, l) || a.openingBalance === 0;

export const load: PageServerLoad = async ({ locals, cookies }) => {
	const userId = locals.user!.id;
	const ledger = ledgerOf(locals.user!.country);
	const [accounts, balances, counts] = await Promise.all([
		db.account.findMany({
			where: { userId },
			orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }]
		}),
		accountBalances(db, userId, ledger),
		// по странам: показываем операции страны учёта, а удалить можно только
		// счёт, пустой во всех странах
		db.transaction.groupBy({
			by: ['accountId', 'country', 'currency'],
			where: { userId },
			_count: { _all: true }
		})
	]);
	const txCounts = countsByLedger(counts, (c) => c.accountId, ledger);

	const rows = accounts.map((a) => ({
		id: a.id,
		name: a.name,
		icon: a.icon,
		type: a.type,
		// здесь — только остаток этой страны; остаток другой страны в форме не правится
		openingBalance: sameLedger(a, ledger) ? a.openingBalance : 0,
		openingEditable: openingEditable(a, ledger),
		openingElsewhere: sameLedger(a, ledger) || a.openingBalance === 0 ? null : a.country,
		isDefault: a.isDefault,
		archived: a.archived,
		balance: balances.get(a.id) ?? 0,
		txCount: txCounts.here.get(a.id) ?? 0,
		txTotal: txCounts.all.get(a.id) ?? 0
	}));

	return {
		accounts: rows,
		total: rows.filter((a) => !a.archived).reduce((s, a) => s + a.balance, 0),
		// «скрыть суммы» — из cookie, чтобы суммы не мелькнули до загрузки страницы
		hideSums: cookies.get(HIDE_SUMS_COOKIE) === '1'
	};
};

async function owned(userId: string, form: FormData) {
	const id = String(form.get('id') ?? '');
	return id ? db.account.findFirst({ where: { id, userId } }) : null;
}

/** Ровно один основной счёт среди активных: если основного нет — назначаем первый. */
async function ensureDefault(userId: string) {
	const active = await db.account.findMany({
		where: { userId, archived: false },
		orderBy: [{ isDefault: 'desc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }]
	});
	if (active.length && !active[0].isDefault) {
		await db.account.update({ where: { id: active[0].id }, data: { isDefault: true } });
	}
}

async function makeDefault(userId: string, id: string) {
	await db.$transaction([
		db.account.updateMany({ where: { userId, isDefault: true }, data: { isDefault: false } }),
		db.account.update({ where: { id }, data: { isDefault: true } })
	]);
}

export const actions: Actions = {
	save: async ({ request, locals }) => {
		const userId = locals.user!.id;
		const ledger = ledgerOf(locals.user!.country);
		const parsed = schema.safeParse(Object.fromEntries(await request.formData()));
		if (!parsed.success)
			return fail(400, { message: parsed.error.issues[0]?.message ?? 'Проверь поля' });
		const f = parsed.data;

		const openingBalance = parseBalance(f.openingBalance);
		if (openingBalance === null)
			return fail(400, { message: 'Начальный остаток — число, например 1500 или -200' });

		const here = { country: ledger.country, currency: ledger.currency };
		const base = { name: f.name, icon: f.icon, type: f.type };
		let id = f.id;
		if (id) {
			const current = await db.account.findFirst({ where: { id, userId } });
			if (!current) return fail(404, { message: 'Счёт не найден' });
			// остаток другой страны не трогаем; нулевой — можно задать здесь
			const data = openingEditable(current, ledger)
				? {
						...base,
						openingBalance,
						...(openingBalance !== 0 || sameLedger(current, ledger) ? here : {})
					}
				: base;
			await db.account.update({ where: { id }, data });
		} else {
			const last = await db.account.aggregate({ where: { userId }, _max: { sortOrder: true } });
			id = (
				await db.account.create({
					data: {
						...base,
						openingBalance,
						...here,
						userId,
						sortOrder: (last._max.sortOrder ?? -1) + 1
					}
				})
			).id;
		}

		if (f.isDefault) await makeDefault(userId, id);
		await ensureDefault(userId);
		return { ok: true, id };
	},

	setDefault: async ({ request, locals }) => {
		const a = await owned(locals.user!.id, await request.formData());
		if (!a || a.archived) return fail(404, { message: 'Счёт не найден' });
		await makeDefault(a.userId, a.id);
		return { ok: true };
	},

	/** Перевод из окна на этой странице — сейчас, в стране, где ведётся учёт. */
	transfer: async ({ request, locals }) => {
		const user = locals.user!;
		const form = await request.formData();
		const result = await saveTransaction(
			db,
			user.id,
			user.timezone,
			{
				type: 'TRANSFER',
				amount: String(form.get('amount') ?? ''),
				accountId: String(form.get('from') ?? ''),
				toAccountId: String(form.get('to') ?? ''),
				occurredAt: toLocalInput(new Date(), user.timezone)
			},
			ledgerOf(user.country)
		);
		if (!result.ok) return fail(400, { message: result.message });
		return { transferId: result.id };
	},

	/** «Отменить» в тосте после перевода: удаляет только перевод, и только свой. */
	untransfer: async ({ request, locals }) => {
		const id = String((await request.formData()).get('id') ?? '');
		const { count } = await db.transaction.deleteMany({
			where: { id, userId: locals.user!.id, type: 'TRANSFER' }
		});
		if (!count) return fail(404, { message: 'Перевод уже удалён' });
		return { ok: true };
	},

	archive: async ({ request, locals }) => {
		const userId = locals.user!.id;
		const a = await owned(userId, await request.formData());
		if (!a) return fail(404, { message: 'Счёт не найден' });
		// иначе новые операции и Telegram молча переехали бы на случайный счёт
		if (a.isDefault) return fail(400, { message: 'Сначала сделай основным другой счёт' });
		if ((await db.account.count({ where: { userId, archived: false } })) <= 1) {
			return fail(400, { message: 'Нужен хотя бы один активный счёт' });
		}
		await db.account.update({ where: { id: a.id }, data: { archived: true, isDefault: false } });
		await ensureDefault(userId);
		return { ok: true };
	},

	restore: async ({ request, locals }) => {
		const a = await owned(locals.user!.id, await request.formData());
		if (!a) return fail(404, { message: 'Счёт не найден' });
		await db.account.update({ where: { id: a.id }, data: { archived: false } });
		return { ok: true };
	},

	delete: async ({ request, locals }) => {
		const userId = locals.user!.id;
		const a = await owned(userId, await request.formData());
		if (!a) return fail(404, { message: 'Счёт не найден' });
		const used = await db.transaction.count({
			where: { OR: [{ accountId: a.id }, { toAccountId: a.id }] }
		});
		if (used)
			return fail(400, { message: 'По счёту есть операции — его можно только архивировать' });
		await db.account.delete({ where: { id: a.id } });
		await ensureDefault(userId);
		return { ok: true };
	}
};
