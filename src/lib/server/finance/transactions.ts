import { z } from 'zod';
import { Prisma, type PrismaClient } from '../prisma/client.ts';
import type { TxSource } from '../prisma/enums.ts';
import { MAX_AMOUNT, amountError, parseAmount } from '../../money.ts';
import { fromLocalInput } from '../../date.ts';
import type { Ledger } from '../../countries.ts';

const id = z.string().max(40);
const optionalId = id.optional().transform((v) => v || undefined);

export const txFormSchema = z.object({
	id: optionalId,
	type: z.enum(['EXPENSE', 'INCOME', 'TRANSFER', 'DEPOSIT']),
	amount: z.string().max(40),
	accountId: id.min(1),
	toAccountId: optionalId,
	categoryId: optionalId,
	occurredAt: z.string().max(20),
	note: z.string().max(500).optional()
});

export type SaveResult = { ok: true; id: string } | { ok: false; message: string };

/**
 * Создаёт или обновляет операцию из полей формы.
 * Каждый id из формы перепроверяется на принадлежность пользователю —
 * подставить чужой счёт или категорию нельзя. Новая запись — в стране ledger
 * (там, где человек сейчас); правка страну и валюту записи не меняет.
 */
export async function saveTransaction(
	db: PrismaClient,
	userId: string,
	tz: string,
	raw: Record<string, unknown>,
	ledger: Ledger,
	source: TxSource = 'WEB'
): Promise<SaveResult> {
	const parsed = txFormSchema.safeParse(raw);
	if (!parsed.success) return { ok: false, message: 'Проверь поля формы' };
	const f = parsed.data;

	const amount = parseAmount(f.amount);
	if (amount === null)
		return {
			ok: false,
			message: amountError(f.amount) || 'Сумма — число больше нуля, например 250 или 99,90'
		};

	const occurredAt = fromLocalInput(f.occurredAt, tz);
	if (!occurredAt) return { ok: false, message: 'Укажи дату и время' };

	const account = await db.account.findFirst({
		where: { id: f.accountId, userId, deletedAt: null }
	});
	if (!account) return { ok: false, message: 'Счёт не найден' };

	let toAccountId: string | null = null;
	let categoryId: string | null = null;

	if (f.type === 'TRANSFER') {
		const to = f.toAccountId
			? await db.account.findFirst({ where: { id: f.toAccountId, userId, deletedAt: null } })
			: null;
		if (!to) return { ok: false, message: 'Выбери счёт, на который переводишь' };
		if (to.id === account.id) return { ok: false, message: 'Счета перевода должны отличаться' };
		toAccountId = to.id;
	} else if (f.categoryId && f.type !== 'DEPOSIT') {
		const category = await db.category.findFirst({ where: { id: f.categoryId, userId } });
		if (!category || category.kind !== f.type) {
			return { ok: false, message: 'Категория не подходит к типу операции' };
		}
		categoryId = category.id;
	}

	const data = {
		type: f.type,
		amount,
		occurredAt,
		accountId: account.id,
		toAccountId,
		categoryId,
		note: f.note?.trim() || null
	};

	if (f.id) {
		const { count } = await db.transaction.updateMany({ where: { id: f.id, userId }, data });
		return count ? { ok: true, id: f.id } : { ok: false, message: 'Операция не найдена' };
	}

	const created = await db.transaction.create({
		data: { ...data, userId, source, country: ledger.country, currency: ledger.currency }
	});
	return { ok: true, id: created.id };
}

/**
 * Всё, чтобы вернуть удалённую операцию как была — с тем же id, источником и
 * временем создания. Ходит через браузер (в «Отменить» тоста), поэтому при
 * возврате каждое поле проверяется заново.
 */
export const txSnapshotSchema = z.object({
	id: id.min(1),
	type: z.enum(['EXPENSE', 'INCOME', 'TRANSFER', 'DEPOSIT']),
	amount: z.number().int().positive().max(MAX_AMOUNT),
	occurredAt: z.coerce.date(),
	accountId: id.min(1),
	toAccountId: id.nullable(),
	categoryId: id.nullable(),
	note: z.string().max(500).nullable(),
	country: z.string().regex(/^[A-Z]{2}$/),
	currency: z.string().regex(/^[A-Z]{3}$/),
	source: z.enum(['WEB', 'TELEGRAM', 'APPLE_PAY']),
	externalId: z.string().max(200).nullable(),
	createdAt: z.coerce.date()
});

export type TxSnapshot = z.infer<typeof txSnapshotSchema>;

/** Удаляет операцию и отдаёт её снимок для «Отменить»; null — такой нет. */
export async function deleteTransactionWithSnapshot(
	db: PrismaClient,
	userId: string,
	id: string
): Promise<TxSnapshot | null> {
	const row = await db.transaction.findFirst({ where: { id, userId } });
	if (!row) return null;
	const { count } = await db.transaction.deleteMany({ where: { id, userId } });
	if (!count) return null;
	return {
		id: row.id,
		type: row.type,
		amount: row.amount,
		occurredAt: row.occurredAt,
		accountId: row.accountId,
		toAccountId: row.toAccountId,
		categoryId: row.categoryId,
		note: row.note,
		country: row.country,
		currency: row.currency,
		source: row.source,
		externalId: row.externalId,
		createdAt: row.createdAt
	};
}

/**
 * Возвращает удалённую операцию по снимку. Счета и категория — только свои:
 * чужой id в снимке не пройдёт. Категорию за это время могли удалить — тогда
 * операция вернётся без категории; счёт удалить не могли бы, но проверяем.
 */
export async function restoreTransaction(
	db: PrismaClient,
	userId: string,
	raw: unknown
): Promise<SaveResult> {
	const parsed = txSnapshotSchema.safeParse(raw);
	if (!parsed.success) return { ok: false, message: 'Не получилось вернуть операцию' };
	const s = parsed.data;

	const own = (accountId: string) =>
		db.account.findFirst({
			where: { id: accountId, userId, deletedAt: null },
			select: { id: true }
		});
	const [account, to, category] = await Promise.all([
		own(s.accountId),
		s.toAccountId ? own(s.toAccountId) : null,
		s.categoryId
			? db.category.findFirst({ where: { id: s.categoryId, userId }, select: { id: true } })
			: null
	]);
	if (!account || (s.toAccountId && !to)) {
		return { ok: false, message: 'Счёт этой операции уже удалён' };
	}

	try {
		await db.transaction.create({
			data: { ...s, categoryId: category?.id ?? null, userId }
		});
	} catch (e) {
		if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
			return { ok: false, message: 'Эта операция уже на месте' };
		}
		throw e;
	}
	return { ok: true, id: s.id };
}
