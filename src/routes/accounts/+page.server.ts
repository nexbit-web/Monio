import { fail } from '@sveltejs/kit';
import { z } from 'zod';
import { db } from '$lib/server/db';
import { accountBalances, countsByLedger, inLedger } from '$lib/server/finance/stats';
import { makeTransfer, transferByKey, undoTransfer } from '$lib/server/finance/transfer';
import {
	deleteAccount,
	purgeDeletedAccounts,
	undeleteAccount
} from '$lib/server/finance/account-delete';
import { parseAmount } from '$lib/money';
import { ledgerOf } from '$lib/countries';
import { currentMonthKey, monthRange } from '$lib/date';
import { iconOfType, openingCents } from '$lib/accounts-view';
import { HIDE_SUMS_COOKIE } from './hide-sums';
import type { Actions, PageServerLoad } from './$types';

/**
 * Счета по макету «Счета». Владелец — всегда из сессии: каждое действие
 * ищет счёт среди своих и не удалённых. Удаление и «Отменить» к нему —
 * finance/account-delete.ts.
 */

const ORDER = [{ sortOrder: 'asc' as const }, { createdAt: 'asc' as const }];

export const load: PageServerLoad = async ({ locals, cookies }) => {
	const user = locals.user!;
	const userId = user.id;
	const ledger = ledgerOf(user.country);
	const month = currentMonthKey(user.timezone);
	const range = monthRange(month, user.timezone);
	const thisMonth = { ...inLedger(ledger), occurredAt: { gte: range.start, lt: range.end } };

	const [accounts, balances, outgoing, incoming, flows, flowsIn] = await Promise.all([
		db.account.findMany({
			where: { userId, deletedAt: null },
			orderBy: ORDER,
			select: { id: true, name: true, type: true, icon: true, isDefault: true, archived: true }
		}),
		accountBalances(db, userId, ledger),
		// сколько операций у счёта: свои и исходящие переводы…
		db.transaction.groupBy({
			by: ['accountId', 'type', 'country', 'currency'],
			where: { userId },
			_count: { _all: true }
		}),
		// …и входящие переводы
		db.transaction.groupBy({
			by: ['toAccountId', 'country', 'currency'],
			where: { userId, type: 'TRANSFER' },
			_count: { _all: true }
		}),
		// «Пришло» и «Ушло» за этот месяц — с переводами между счетами
		db.transaction.groupBy({
			by: ['accountId', 'type'],
			where: { userId, ...thisMonth },
			_sum: { amount: true }
		}),
		db.transaction.groupBy({
			by: ['toAccountId'],
			where: { userId, ...thisMonth, type: 'TRANSFER' },
			_sum: { amount: true }
		})
	]);

	const all = countsByLedger(outgoing, (r) => r.accountId, ledger);
	const inAll = countsByLedger(incoming, (r) => r.toAccountId, ledger);
	// для окна «Удалить»: свои операции уйдут со счётом, переводы останутся у других
	const own = countsByLedger(
		outgoing.filter((r) => r.type !== 'TRANSFER'),
		(r) => r.accountId,
		ledger
	).all;

	const came = new Map<string, number>();
	const gone = new Map<string, number>();
	const add = (m: Map<string, number>, id: string | null, v: number | null) => {
		if (id && v) m.set(id, (m.get(id) ?? 0) + v);
	};
	for (const f of flows) {
		add(f.type === 'INCOME' || f.type === 'DEPOSIT' ? came : gone, f.accountId, f._sum.amount);
	}
	for (const f of flowsIn) add(came, f.toAccountId, f._sum.amount);

	const rows = accounts.map((a) => {
		const opsAll = (all.all.get(a.id) ?? 0) + (inAll.all.get(a.id) ?? 0);
		const ownOps = own.get(a.id) ?? 0;
		return {
			...a,
			balance: balances.get(a.id) ?? 0,
			came: came.get(a.id) ?? 0,
			gone: gone.get(a.id) ?? 0,
			// в строке — операции страны учёта, как и остальные цифры страницы
			ops: (all.here.get(a.id) ?? 0) + (inAll.here.get(a.id) ?? 0),
			own: ownOps,
			transfers: opsAll - ownOps
		};
	});

	return {
		accounts: rows,
		total: rows.filter((a) => !a.archived).reduce((s, a) => s + a.balance, 0),
		month,
		// «скрыть суммы» — из cookie, чтобы суммы не мелькнули до загрузки страницы
		hideSums: cookies.get(HIDE_SUMS_COOKIE) === '1'
	};
};

/** Свой не удалённый счёт из поля id формы. */
async function owned(userId: string, form: FormData) {
	const id = String(form.get('id') ?? '');
	return id ? db.account.findFirst({ where: { id, userId, deletedAt: null } }) : null;
}

/** Ровно один основной счёт среди активных: первый созданный сразу основной. */
async function ensureDefault(userId: string) {
	const active = await db.account.findMany({
		where: { userId, archived: false },
		orderBy: [{ isDefault: 'desc' }, ...ORDER]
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

/** Следующее место в конце списка. */
async function lastPlace(userId: string) {
	const last = await db.account.aggregate({ where: { userId }, _max: { sortOrder: true } });
	return (last._max.sortOrder ?? -1) + 1;
}

const saveSchema = z.object({
	id: z
		.string()
		.max(40)
		.optional()
		.transform((v) => v || undefined),
	name: z.string().trim().min(1, 'Впиши название').max(40, 'Название — до 40 знаков'),
	type: z.enum(['CARD', 'CASH', 'SAVINGS', 'OTHER'], { error: 'Выбери тип счёта' }),
	openingBalance: z.string().max(20).optional()
});

export const actions: Actions = {
	/**
	 * Новый счёт или изменение. Название — до 40 знаков и не повторяется, в том
	 * числе с архивом и в другом регистре. Остаток у готового счёта не правится:
	 * он меняется только через операции.
	 */
	save: async ({ request, locals }) => {
		const userId = locals.user!.id;
		const ledger = ledgerOf(locals.user!.country);
		const parsed = saveSchema.safeParse(Object.fromEntries(await request.formData()));
		if (!parsed.success)
			return fail(400, { message: parsed.error.issues[0]?.message ?? 'Проверь поля' });
		const { id, name, type } = parsed.data;

		const taken = await db.account.findFirst({
			where: {
				userId,
				deletedAt: null,
				name: { equals: name, mode: 'insensitive' },
				...(id ? { id: { not: id } } : {})
			},
			select: { id: true }
		});
		if (taken) return fail(400, { field: 'name', message: 'Такой счёт уже есть' });

		if (id) {
			const current = await db.account.findFirst({ where: { id, userId, deletedAt: null } });
			if (!current) return fail(404, { message: 'Счёт не найден' });
			await db.account.update({
				where: { id },
				data: { name, type, icon: iconOfType(type, current.icon) }
			});
			return { ok: true, id };
		}

		if (type === 'OTHER') return fail(400, { message: 'Выбери тип счёта' });
		const openingBalance = openingCents(parsed.data.openingBalance ?? '');
		if (openingBalance === null)
			return fail(400, { message: 'Начальный остаток — число, например 1500 или 99,90' });

		const created = await db.account.create({
			data: {
				userId,
				name,
				type,
				icon: iconOfType(type, 'card'),
				openingBalance,
				country: ledger.country,
				currency: ledger.currency,
				sortOrder: await lastPlace(userId)
			}
		});
		await ensureDefault(userId);
		return { ok: true, id: created.id };
	},

	setDefault: async ({ request, locals }) => {
		const a = await owned(locals.user!.id, await request.formData());
		if (!a || a.archived) return fail(404, { message: 'Счёт не найден' });
		await makeDefault(a.userId, a.id);
		return { ok: true };
	},

	/**
	 * Перевод из окна на этой странице — сейчас, в стране, где ведётся учёт.
	 * Остаток, счета и ключ попытки проверяет makeTransfer (finance/transfer.ts).
	 */
	transfer: async ({ request, locals }) => {
		const user = locals.user!;
		const form = await request.formData();
		const amount = parseAmount(String(form.get('amount') ?? ''));
		if (amount === null) return fail(400, { message: 'Сумма — число больше нуля' });
		const result = await makeTransfer(db, {
			userId: user.id,
			ledger: ledgerOf(user.country),
			from: String(form.get('from') ?? ''),
			to: String(form.get('to') ?? ''),
			amount,
			key: String(form.get('key') ?? '') || undefined
		});
		if (!result.ok) return fail(result.status, { message: result.message });
		return { transferId: result.id };
	},

	/**
	 * Связь оборвалась посреди перевода — прошёл он или нет? Браузер спрашивает
	 * по тому же ключу попытки, прежде чем писать «Деньги остались на месте».
	 */
	transferStatus: async ({ request, locals }) => {
		const key = String((await request.formData()).get('key') ?? '');
		return { transferId: await transferByKey(db, locals.user!.id, key) };
	},

	/** «Отменить» в тосте после перевода: только этот перевод, только свой и один раз. */
	untransfer: async ({ request, locals }) => {
		const id = String((await request.formData()).get('id') ?? '');
		const result = await undoTransfer(db, locals.user!.id, id);
		if (!result.ok) return fail(result.status, { message: result.message });
		return { ok: true };
	},

	/** В архив. Основной — нельзя: иначе операции из Telegram ушли бы на случайный счёт. */
	archive: async ({ request, locals }) => {
		const userId = locals.user!.id;
		const a = await owned(userId, await request.formData());
		if (!a) return fail(404, { message: 'Счёт не найден' });
		if (a.isDefault)
			return fail(400, {
				message: 'Основной счёт нельзя убрать в архив. Сначала сделай основным другой.'
			});
		await db.account.update({ where: { id: a.id }, data: { archived: true } });
		return { ok: true };
	},

	/** Из архива — в конец списка. «Отменить» после архива (undo) — на прежнее место. */
	restore: async ({ request, locals }) => {
		const userId = locals.user!.id;
		const form = await request.formData();
		const a = await owned(userId, form);
		if (!a) return fail(404, { message: 'Счёт не найден' });
		await db.account.update({
			where: { id: a.id },
			data: {
				archived: false,
				...(form.get('undo') ? {} : { sortOrder: await lastPlace(userId) })
			}
		});
		await ensureDefault(userId);
		return { ok: true };
	},

	/**
	 * Удалить. `seen` — сколько операций счёта человек видел в окне (0 — окна
	 * не было). Операций больше — 409 с числами, и браузер показывает окно.
	 */
	delete: async ({ request, locals }) => {
		const userId = locals.user!.id;
		const form = await request.formData();
		const seen = Number(form.get('seen') ?? 0);
		await purgeDeletedAccounts(db, userId);
		const result = await deleteAccount(db, {
			userId,
			id: String(form.get('id') ?? ''),
			seen: Number.isInteger(seen) && seen > 0 ? seen : 0
		});
		if (!result.ok) {
			if (result.status === 409)
				return fail(409, {
					message: 'На счёте есть операции',
					confirm: { own: result.own, kept: result.kept }
				});
			return fail(result.status, { message: result.message });
		}
		return { ok: true };
	},

	/** «Отменить» после удаления. */
	undelete: async ({ request, locals }) => {
		const id = String((await request.formData()).get('id') ?? '');
		const result = await undeleteAccount(db, locals.user!.id, id);
		if (!result.ok) return fail(result.status, { message: result.message });
		return { ok: true };
	}
};
