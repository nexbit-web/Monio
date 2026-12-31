import { fail } from '@sveltejs/kit';
import { z } from 'zod';
import { iconKey, isIconKey } from '$lib/icon-keys';
import { db } from '$lib/server/db';
import { parseKeywords } from '$lib/keywords';
import { countsByLedger, totalsByCategory } from '$lib/server/finance/stats';
import { Prisma } from '$lib/server/prisma/client';
import { currentMonthKey, monthRange } from '$lib/date';
import { ledgerOf } from '$lib/countries';
import type { Actions, PageServerLoad } from './$types';

const schema = z.object({
	id: z
		.string()
		.max(40)
		.optional()
		.transform((v) => v || undefined),
	kind: z.enum(['EXPENSE', 'INCOME']),
	name: z
		.string()
		.trim()
		.min(1, 'Название не может быть пустым')
		.max(40, 'Название — до 40 символов'),
	icon: z.string().refine(isIconKey, 'Выбери иконку'),
	keywords: z.string().max(4000).optional()
});

/** То, что вернул «delete», — «Отменить» присылает это обратно. */
const restoreSchema = z.object({
	category: z.object({
		id: z.string().min(1).max(40),
		kind: z.enum(['EXPENSE', 'INCOME']),
		name: z.string().trim().min(1).max(40),
		// у старых категорий тут эмодзи, поэтому не isIconKey
		icon: z.string().min(1).max(40),
		keywords: z.array(z.string().max(100)).max(500),
		archived: z.boolean(),
		sortOrder: z.number().int(),
		essential: z.boolean(),
		monthlyBudget: z.number().int().nullable()
	}),
	ops: z.array(z.string().min(1).max(40)).max(50_000)
});

export const load: PageServerLoad = async ({ locals, url }) => {
	const user = locals.user!;
	const kind: 'INCOME' | 'EXPENSE' =
		url.searchParams.get('kind') === 'income' ? 'INCOME' : 'EXPENSE';
	const range = monthRange(currentMonthKey(user.timezone), user.timezone);
	const ledger = ledgerOf(user.country);

	const [categories, counts, spent, perKind] = await Promise.all([
		db.category.findMany({
			where: { userId: user.id, kind },
			orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }]
		}),
		// по странам: показываем операции страны учёта, а удаление касается всех
		db.transaction.groupBy({
			by: ['categoryId', 'country', 'currency'],
			where: { userId: user.id, categoryId: { not: null } },
			_count: { _all: true }
		}),
		totalsByCategory(db, user.id, range, kind, ledger),
		// для подписей на вкладках «Расходы / Доходы»
		db.category.groupBy({
			by: ['kind'],
			where: { userId: user.id, archived: false },
			_count: { _all: true }
		})
	]);
	const txCounts = countsByLedger(counts, (c) => c.categoryId, ledger);
	const kindCount = (k: string) => perKind.find((p) => p.kind === k)?._count._all ?? 0;

	return {
		kind,
		kindCounts: { expense: kindCount('EXPENSE'), income: kindCount('INCOME') },
		categories: categories.map((c) => ({
			id: c.id,
			kind: c.kind,
			name: c.name,
			icon: c.icon,
			keywords: c.keywords,
			archived: c.archived,
			// операции в стране учёта — как и суммы на странице
			txCount: txCounts.here.get(c.id) ?? 0,
			// во всех странах: столько останется без категории, если её удалить
			txTotal: txCounts.all.get(c.id) ?? 0,
			// траты (на вкладке доходов — поступления) за этот месяц
			monthTotal: spent.get(c.id) ?? 0
		}))
	};
};

async function owned(userId: string, form: FormData) {
	const id = String(form.get('id') ?? '');
	return id ? db.category.findFirst({ where: { id, userId } }) : null;
}

export const actions: Actions = {
	save: async ({ request, locals }) => {
		const userId = locals.user!.id;
		const parsed = schema.safeParse(Object.fromEntries(await request.formData()));
		if (!parsed.success)
			return fail(400, { message: parsed.error.issues[0]?.message ?? 'Проверь поля' });
		const f = parsed.data;

		// Лимитов на категории нет: фиксированных сумм «на еду», «на красоту» не держим.
		const data = {
			name: f.name,
			icon: f.icon,
			keywords: parseKeywords(f.keywords),
			monthlyBudget: null
		};

		const current = f.id
			? await db.category.findFirst({
					where: { id: f.id, userId },
					select: { kind: true, icon: true }
				})
			: null;
		if (f.id && !current) return fail(404, { message: 'Категория не найдена' });
		const kind = current?.kind ?? f.kind;

		// Значок, занятый другой категорией того же типа (и архивной), не даём:
		// две тележки путают. Свой прежний оставить можно, даже если совпадает.
		if (!current || iconKey(current.icon) !== iconKey(f.icon)) {
			const others = await db.category.findMany({
				where: { userId, kind, id: f.id ? { not: f.id } : undefined },
				select: { name: true, icon: true }
			});
			const clash = others.find((c) => iconKey(c.icon) === iconKey(f.icon));
			if (clash) return fail(400, { message: `Этот значок уже у категории «${clash.name}»` });
		}

		try {
			if (f.id) {
				// kind не меняем: у категории уже могут быть операции нужного типа
				await db.category.update({ where: { id: f.id }, data });
				return { ok: true, id: f.id };
			}
			const last = await db.category.aggregate({
				where: { userId, kind },
				_max: { sortOrder: true }
			});
			// id новой — для «Отменить» в тосте: отмена удаляет её
			const created = await db.category.create({
				data: { ...data, userId, kind, sortOrder: (last._max.sortOrder ?? -1) + 1 },
				select: { id: true }
			});
			return { ok: true, id: created.id };
		} catch (e) {
			if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
				return fail(400, { message: 'Категория с таким названием уже есть' });
			}
			throw e;
		}
	},

	archive: async ({ request, locals }) => {
		const c = await owned(locals.user!.id, await request.formData());
		if (!c) return fail(404, { message: 'Категория не найдена' });
		await db.category.update({ where: { id: c.id }, data: { archived: true } });
		return { ok: true };
	},

	restore: async ({ request, locals }) => {
		const c = await owned(locals.user!.id, await request.formData());
		if (!c) return fail(404, { message: 'Категория не найдена' });
		await db.category.update({ where: { id: c.id }, data: { archived: false } });
		return { ok: true };
	},

	/**
	 * Удалить можно любую категорию: операции остаются, только без категории
	 * (в базе onDelete: SetNull), а её значок освобождается. В ответе — всё,
	 * чтобы «Отменить» вернуло как было: категорию с тем же id и её операции.
	 */
	delete: async ({ request, locals }) => {
		const userId = locals.user!.id;
		const c = await owned(userId, await request.formData());
		if (!c) return fail(404, { message: 'Категория не найдена' });
		const [ops] = await db.$transaction([
			db.transaction.findMany({ where: { userId, categoryId: c.id }, select: { id: true } }),
			db.category.delete({ where: { id: c.id } })
		]);
		return {
			ok: true,
			restore: {
				category: {
					id: c.id,
					kind: c.kind,
					name: c.name,
					icon: c.icon,
					keywords: c.keywords,
					archived: c.archived,
					sortOrder: c.sortOrder,
					essential: c.essential,
					monthlyBudget: c.monthlyBudget
				},
				ops: ops.map((o) => o.id)
			}
		};
	},

	/** «Отменить» после удаления: категория с прежним id и её операции обратно в ней. */
	undelete: async ({ request, locals }) => {
		const userId = locals.user!.id;
		let raw: unknown;
		try {
			raw = JSON.parse(String((await request.formData()).get('payload') ?? ''));
		} catch {
			return fail(400, { message: 'Не удалось вернуть категорию' });
		}
		const parsed = restoreSchema.safeParse(raw);
		if (!parsed.success) return fail(400, { message: 'Не удалось вернуть категорию' });
		const { category, ops } = parsed.data;
		try {
			await db.$transaction([
				db.category.create({ data: { ...category, userId } }),
				// только свои операции, которые так и остались без категории
				db.transaction.updateMany({
					where: { id: { in: ops }, userId, categoryId: null },
					data: { categoryId: category.id }
				})
			]);
		} catch (e) {
			if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
				return fail(400, { message: 'Категория с таким названием уже есть' });
			}
			throw e;
		}
		return { ok: true };
	}
};
