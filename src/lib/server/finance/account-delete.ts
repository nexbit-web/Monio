/**
 * Удаление счёта с «Отменить» — по макету «Счета».
 *
 * Счёт не стирается сразу. Он получает deletedAt и уходит в архив — поэтому
 * его больше не предлагают бот, Apple Pay, переводы и окно операции: они
 * берут только активные счета. Название меняется на «Удалённый счёт» — так
 * счёт и подписан у переводов, что остались у других счетов: их остаток
 * не меняется.
 *
 * Операции самого счёта (и переводы с уже удалёнными счетами — они больше
 * ничьи) убираются из таблицы операций в trash вместе с прежним названием.
 * «Отменить» возвращает всё одной транзакцией. Через 30 дней trash стирается
 * насовсем, а счёт, на который больше ничто не ссылается, — тоже.
 *
 * Сервер всё проверяет сам: чей счёт, не основной ли и сколько на нём
 * операций сейчас — браузер мог не знать про запись из Telegram.
 */
import { z } from 'zod';
import { Prisma, type PrismaClient } from '../prisma/client.ts';
import { DAY_MS } from '../../date.ts';

/** Подпись удалённого счёта у переводов, что остались у других счетов. */
export const DELETED_NAME = 'Удалённый счёт';
/** Сколько дней удалённое можно вернуть (пока — только из тоста). */
export const KEEP_DAYS = 30;

const trashSchema = z.object({
	name: z.string().min(1),
	archived: z.boolean(),
	transactions: z.array(
		z.object({
			id: z.string().min(1),
			type: z.enum(['EXPENSE', 'INCOME', 'TRANSFER', 'DEPOSIT']),
			amount: z.number().int().positive(),
			occurredAt: z.string(),
			accountId: z.string().min(1),
			toAccountId: z.string().nullable(),
			categoryId: z.string().nullable(),
			note: z.string().nullable(),
			country: z.string(),
			currency: z.string(),
			source: z.enum(['WEB', 'TELEGRAM', 'APPLE_PAY']),
			externalId: z.string().nullable(),
			createdAt: z.string()
		})
	)
});
type Trash = z.infer<typeof trashSchema>;
type TrashedTx = Trash['transactions'][number];

type TxRow = Omit<TrashedTx, 'occurredAt' | 'createdAt'> & { occurredAt: Date; createdAt: Date };

const pack = (t: TxRow): TrashedTx => ({
	id: t.id,
	type: t.type,
	amount: t.amount,
	occurredAt: t.occurredAt.toISOString(),
	accountId: t.accountId,
	toAccountId: t.toAccountId,
	categoryId: t.categoryId,
	note: t.note,
	country: t.country,
	currency: t.currency,
	source: t.source,
	externalId: t.externalId,
	createdAt: t.createdAt.toISOString()
});

export type DeleteResult =
	| { ok: true; name: string }
	| { ok: false; status: 400 | 404; message: string }
	/** Операций больше, чем видел человек: показать окно с этими числами. */
	| { ok: false; status: 409; own: number; kept: number };

/**
 * Удалить счёт. `seen` — сколько операций счёта видел человек, соглашаясь
 * (0 — нажал «Удалить» у счёта, где их не было). Нашлось больше — ничего не
 * удаляем, а говорим, сколько уйдёт вместе со счётом (own) и сколько
 * переводов останется у других счетов (kept).
 */
export async function deleteAccount(
	db: PrismaClient,
	{ userId, id, seen }: { userId: string; id: string; seen: number }
): Promise<DeleteResult> {
	return db.$transaction(async (tx) => {
		const account = await tx.account.findFirst({ where: { id, userId, deletedAt: null } });
		if (!account) return { ok: false, status: 404, message: 'Счёт не найден' };
		// в основной пишутся операции из Telegram и Apple Pay
		if (account.isDefault)
			return {
				ok: false,
				status: 400,
				message: 'Основной счёт нельзя удалить. Сначала сделай основным другой.'
			};

		const touching: TxRow[] = await tx.transaction.findMany({
			where: { userId, OR: [{ accountId: id }, { toAccountId: id }] }
		});
		// второй счёт перевода уже удалён — перевод больше ничей, уходит вместе
		const others = [
			...new Set(
				touching
					.filter((t) => t.type === 'TRANSFER')
					.map((t) => (t.accountId === id ? t.toAccountId : t.accountId))
					.filter((x): x is string => !!x)
			)
		];
		const gone = new Set(
			(
				await tx.account.findMany({
					where: { userId, id: { in: others }, deletedAt: { not: null } },
					select: { id: true }
				})
			).map((a) => a.id)
		);
		const trashed = touching.filter((t) => {
			if (t.type !== 'TRANSFER') return true;
			const other = t.accountId === id ? t.toAccountId : t.accountId;
			return !other || gone.has(other);
		});

		if (touching.length > seen)
			return {
				ok: false,
				status: 409,
				own: trashed.length,
				kept: touching.length - trashed.length
			};

		if (trashed.length)
			await tx.transaction.deleteMany({
				where: { userId, id: { in: trashed.map((t) => t.id) } }
			});
		const trash: Trash = {
			name: account.name,
			archived: account.archived,
			transactions: trashed.map(pack)
		};
		await tx.account.update({
			where: { id },
			data: {
				name: DELETED_NAME,
				archived: true,
				isDefault: false,
				deletedAt: new Date(),
				trash
			}
		});
		return { ok: true, name: trash.name };
	});
}

/**
 * «Отменить» после удаления: счёт — с прежним названием и туда же (в список
 * или в архив), операции — с теми же id. Категории, которой уже нет, —
 * «без категории»; перевод со счётом, стёртым насовсем, не возвращаем.
 */
export async function undeleteAccount(
	db: PrismaClient,
	userId: string,
	id: string
): Promise<{ ok: true; name: string } | { ok: false; status: 404; message: string }> {
	return db.$transaction(async (tx) => {
		const account = await tx.account.findFirst({
			where: { id, userId, deletedAt: { not: null } }
		});
		const parsed = trashSchema.safeParse(account?.trash);
		if (!account || !parsed.success)
			return { ok: false, status: 404, message: 'Этот счёт уже не вернуть' };
		const { name, archived, transactions } = parsed.data;

		const ids = (pick: (t: TrashedTx) => string | null) => [
			...new Set(transactions.map(pick).filter((x): x is string => !!x && x !== id))
		];
		const [categories, accounts] = await Promise.all([
			tx.category.findMany({
				where: { userId, id: { in: ids((t) => t.categoryId) } },
				select: { id: true }
			}),
			tx.account.findMany({
				where: { userId, id: { in: [...ids((t) => t.accountId), ...ids((t) => t.toAccountId)] } },
				select: { id: true }
			})
		]);
		const liveCategory = new Set(categories.map((c) => c.id));
		const liveAccount = new Set([id, ...accounts.map((a) => a.id)]);

		const rows = transactions
			.filter(
				(t) => liveAccount.has(t.accountId) && (!t.toAccountId || liveAccount.has(t.toAccountId))
			)
			.map((t) => ({
				...t,
				userId,
				occurredAt: new Date(t.occurredAt),
				createdAt: new Date(t.createdAt),
				categoryId: t.categoryId && liveCategory.has(t.categoryId) ? t.categoryId : null
			}));
		// та же оплата Apple Pay могла прийти ещё раз, пока счёт был удалён
		if (rows.length) await tx.transaction.createMany({ data: rows, skipDuplicates: true });

		await tx.account.update({
			where: { id },
			data: { name, archived, deletedAt: null, trash: Prisma.DbNull }
		});
		return { ok: true, name };
	});
}

/**
 * Стереть насовсем то, что удалено больше 30 дней назад: операции из trash,
 * а сам счёт — если на него не ссылается ни один оставшийся перевод.
 * Без userId — у всех (ежедневный cron).
 */
export async function purgeDeletedAccounts(
	db: PrismaClient,
	userId?: string,
	now = new Date()
): Promise<void> {
	const where = {
		...(userId ? { userId } : {}),
		deletedAt: { lt: new Date(now.getTime() - KEEP_DAYS * DAY_MS) }
	};
	await db.account.updateMany({ where, data: { trash: Prisma.DbNull } });
	await db.account.deleteMany({
		where: { ...where, transactions: { none: {} }, incomingTransfers: { none: {} } }
	});
}
