import { fail } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import { filtersQuery, filtersWhere, parseFilters } from '$lib/server/finance/filters';
import {
	deleteTransactionWithSnapshot,
	restoreTransaction,
	saveTransaction
} from '$lib/server/finance/transactions';
import { ledgerOf } from '$lib/countries';
import { dayKeyOf, dayRange } from '$lib/date';
import { totalsByDay } from '$lib/tx-list';
import type { Actions, PageServerLoad } from './$types';

const PAGE_SIZE = 50;

export const load: PageServerLoad = async ({ locals, url }) => {
	const user = locals.user!;
	const tz = user.timezone;
	const filters = parseFilters(url.searchParams, tz);
	const ledger = ledgerOf(user.country);
	const where = filtersWhere(user.id, filters, tz, ledger);
	const page = Math.max(1, Math.min(10_000, Number(url.searchParams.get('page')) || 1));

	const ref = { select: { id: true, name: true, icon: true } };
	const [rows, count, allCategories, allAccounts] = await Promise.all([
		db.transaction.findMany({
			where,
			include: { category: ref, account: ref, toAccount: ref },
			orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }],
			skip: (page - 1) * PAGE_SIZE,
			take: PAGE_SIZE
		}),
		db.transaction.count({ where }),
		// в фильтрах нужны и архивные — по ним тоже бывают старые операции
		db.category.findMany({
			where: { userId: user.id },
			select: { id: true, name: true, icon: true, kind: true, archived: true },
			orderBy: [{ kind: 'asc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }]
		}),
		db.account.findMany({
			where: { userId: user.id },
			select: { id: true, name: true, icon: true, archived: true },
			orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }]
		})
	]);

	// Итоги дней — по всем операциям этих дней под теми же фильтрами, а не
	// только по строкам страницы: день, разрезанный пагинацией, считается целиком.
	let days: ReturnType<typeof totalsByDay> = {};
	if (rows.length) {
		const first = dayRange(dayKeyOf(rows[0].occurredAt, tz), tz);
		const last = dayRange(dayKeyOf(rows[rows.length - 1].occurredAt, tz), tz);
		const inDays = await db.transaction.findMany({
			where: { AND: [where, { occurredAt: { gte: last.start, lt: first.end } }] },
			select: { type: true, amount: true, occurredAt: true }
		});
		days = totalsByDay(inDays, tz);
	}

	return {
		filters,
		query: filtersQuery(filters),
		rows: rows.map((r) => ({
			id: r.id,
			type: r.type,
			amount: r.amount,
			occurredAt: r.occurredAt,
			note: r.note,
			source: r.source,
			category: r.category,
			account: r.account,
			toAccount: r.toAccount
		})),
		days,
		count,
		page,
		pages: Math.max(1, Math.ceil(count / PAGE_SIZE)),
		allCategories,
		allAccounts
	};
};

export const actions: Actions = {
	save: async ({ request, locals }) => {
		const user = locals.user!;
		const raw = Object.fromEntries(await request.formData());
		const result = await saveTransaction(db, user.id, user.timezone, raw, ledgerOf(user.country));
		if (!result.ok) return fail(400, { message: result.message });
		return { id: result.id };
	},

	/** Удаляет без вопроса «Вы уверены?» — в ответе снимок для «Отменить». */
	delete: async ({ request, locals }) => {
		const id = String((await request.formData()).get('id') ?? '');
		const snapshot = id ? await deleteTransactionWithSnapshot(db, locals.user!.id, id) : null;
		if (!snapshot) return fail(404, { message: 'Операция не найдена' });
		return { deleted: id, snapshot };
	},

	/** «Отменить» после удаления: операция возвращается с тем же id. */
	restore: async ({ request, locals }) => {
		let raw: unknown;
		try {
			raw = JSON.parse(String((await request.formData()).get('snapshot') ?? ''));
		} catch {
			return fail(400, { message: 'Не получилось вернуть операцию' });
		}
		const result = await restoreTransaction(db, locals.user!.id, raw);
		if (!result.ok) return fail(400, { message: result.message });
		return { id: result.id };
	}
};
