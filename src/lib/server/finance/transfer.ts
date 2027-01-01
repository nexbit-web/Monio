/**
 * Перевод между своими счетами и его отмена — всё, что браузер проверил для
 * удобства, здесь проверяется заново.
 *
 * - Перевод — одна запись TRANSFER (счёт → счёт): списание и зачисление
 *   всегда вместе, по отдельности их не бывает.
 * - Остаток проверяется в той же транзакции, в которой пишется перевод, а
 *   строка счёта «откуда» на это время заблокирована (FOR UPDATE): два
 *   быстрых нажатия не спишут больше, чем есть.
 * - Ключ попытки от браузера хранится в externalId («transfer:<ключ>») под
 *   уникальным индексом (userId, externalId). «Повторить» шлёт тот же ключ и
 *   получает прежний перевод, а не второй.
 * - Отмена удаляет ровно этот перевод и срабатывает один раз. Если деньги со
 *   счёта «куда» уже ушли дальше, отменять нельзя.
 */
import { Prisma, type PrismaClient } from '../prisma/client.ts';
import type { TxType } from '../prisma/enums.ts';
import { MAX_AMOUNT } from '../../money.ts';
import type { Ledger } from '../../countries.ts';

type Tx = Prisma.TransactionClient;

/** Ключ попытки: crypto.randomUUID() или похожий — буквы, цифры, дефис. */
export const TRANSFER_KEY = /^[A-Za-z0-9-]{8,64}$/;
const keyId = (key: string) => `transfer:${key}`;

export type TransferInput = {
	userId: string;
	/** страна учёта: в ней пишется перевод и считается остаток */
	ledger: Ledger;
	from: string;
	to: string;
	/** в сотых долях валюты */
	amount: number;
	key?: string;
	at?: Date;
};

export type TransferResult =
	| { ok: true; id: string; duplicate: boolean }
	| { ok: false; status: 400 | 404 | 409; message: string };

export type UndoResult = { ok: true } | { ok: false; status: 404 | 409; message: string };

const fail = <S extends 400 | 404 | 409>(status: S, message: string) =>
	({ ok: false, status, message }) as const;

/** Доход и внесение остаток увеличивают, расход и исходящий перевод — уменьшают. */
const SIGN: Record<TxType, 1 | -1> = { INCOME: 1, DEPOSIT: 1, EXPENSE: -1, TRANSFER: -1 };

/**
 * Сколько денег пришло на счёт минус сколько ушло — в стране учёта;
 * `after` — только по записям, сделанным позже этого момента.
 */
async function flow(
	tx: Tx,
	userId: string,
	accountId: string,
	ledger: Ledger,
	after?: Date
): Promise<number> {
	const where = {
		userId,
		country: ledger.country,
		currency: ledger.currency,
		...(after && { createdAt: { gt: after } })
	};
	const own = await tx.transaction.groupBy({
		by: ['type'],
		where: { ...where, accountId },
		_sum: { amount: true }
	});
	const incoming = await tx.transaction.aggregate({
		where: { ...where, toAccountId: accountId, type: 'TRANSFER' },
		_sum: { amount: true }
	});
	return (
		own.reduce((sum, g) => sum + SIGN[g.type] * (g._sum.amount ?? 0), 0) +
		(incoming._sum.amount ?? 0)
	);
}

type AccountRow = { id: string; openingBalance: number; country: string; currency: string };

/** Остаток счёта в стране учёта — так же, как его считает страница «Счета». */
async function balanceOf(tx: Tx, userId: string, a: AccountRow, ledger: Ledger) {
	const opening = a.country === ledger.country && a.currency === ledger.currency;
	return (opening ? a.openingBalance : 0) + (await flow(tx, userId, a.id, ledger));
}

/** Блокирует строку счёта до конца транзакции: остаток не поменяется под ногами. */
async function lock(tx: Tx, userId: string, accountId: string) {
	await tx.$queryRaw`SELECT id FROM "Account" WHERE id = ${accountId} AND "userId" = ${userId} FOR UPDATE`;
}

/** Перевод по этому ключу уже записан? null — нет. */
export async function transferByKey(
	db: PrismaClient,
	userId: string,
	key: string
): Promise<string | null> {
	if (!TRANSFER_KEY.test(key)) return null;
	const row = await db.transaction.findUnique({
		where: { userId_externalId: { userId, externalId: keyId(key) } },
		select: { id: true }
	});
	return row?.id ?? null;
}

export async function makeTransfer(
	db: PrismaClient,
	input: TransferInput
): Promise<TransferResult> {
	const { userId, ledger, from, to, amount } = input;
	if (!Number.isInteger(amount) || amount <= 0 || amount > MAX_AMOUNT)
		return fail(400, 'Сумма — число больше нуля');
	if (input.key !== undefined && !TRANSFER_KEY.test(input.key))
		return fail(400, 'Обнови страницу и попробуй ещё раз');
	if (!from || !to) return fail(400, 'Выбери оба счёта');
	if (from === to) return fail(400, 'Счета перевода должны отличаться');

	const key = input.key;
	if (key) {
		const done = await transferByKey(db, userId, key);
		if (done) return { ok: true, id: done, duplicate: true };
	}

	try {
		return await db.$transaction(async (tx) => {
			const accounts = await tx.account.findMany({
				where: { id: { in: [from, to] }, userId, archived: false },
				select: { id: true, name: true, openingBalance: true, country: true, currency: true }
			});
			const source = accounts.find((a) => a.id === from);
			if (!source || !accounts.some((a) => a.id === to)) return fail(404, 'Счёт не найден');

			await lock(tx, userId, from);
			const balance = await balanceOf(tx, userId, source, ledger);
			if (amount > balance)
				return fail(
					409,
					balance > 0 ? 'На счёте столько нет — остаток изменился' : 'На счёте нет денег'
				);

			const created = await tx.transaction.create({
				data: {
					userId,
					type: 'TRANSFER',
					amount,
					occurredAt: input.at ?? new Date(),
					accountId: from,
					toAccountId: to,
					country: ledger.country,
					currency: ledger.currency,
					source: 'WEB',
					externalId: key ? keyId(key) : null
				},
				select: { id: true }
			});
			return { ok: true as const, id: created.id, duplicate: false };
		});
	} catch (err) {
		// тот же ключ пришёл дважды одновременно: второй ждал блокировку и упёрся в индекс
		if (key && err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
			const done = await transferByKey(db, userId, key);
			if (done) return { ok: true, id: done, duplicate: true };
		}
		throw err;
	}
}

/** «Отменить» в тосте: удаляет только этот перевод, только свой и только один раз. */
export async function undoTransfer(
	db: PrismaClient,
	userId: string,
	id: string
): Promise<UndoResult> {
	return db.$transaction(async (tx) => {
		const t = await tx.transaction.findFirst({
			where: { id, userId, type: 'TRANSFER' },
			select: {
				id: true,
				amount: true,
				createdAt: true,
				country: true,
				currency: true,
				toAccount: {
					select: { id: true, name: true, openingBalance: true, country: true, currency: true }
				}
			}
		});
		if (!t?.toAccount) return fail(404, 'Перевод уже отменён');

		const ledger = { country: t.country, currency: t.currency };
		await lock(tx, userId, t.toAccount.id);
		const balance = await balanceOf(tx, userId, t.toAccount, ledger);
		// Деньги потрачены, если отмена уводит счёт в минус и после перевода с
		// него ушло больше, чем пришло. Кредитка, которая была в минусе и до
		// перевода, отменяется спокойно.
		if (balance - t.amount < 0 && (await flow(tx, userId, t.toAccount.id, ledger, t.createdAt)) < 0)
			return fail(409, `Не удалось отменить: деньги со счёта «${t.toAccount.name}» уже потрачены`);

		await tx.transaction.delete({ where: { id: t.id } });
		return { ok: true as const };
	});
}
