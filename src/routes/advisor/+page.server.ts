import { error, fail } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import { prismaStore } from '$lib/server/bot/store';
import { RatesUnavailable, goalRateTable, usdRates } from '$lib/server/rates';
import { accountBalances } from '$lib/server/finance/stats';
import { setGoal } from '$lib/server/finance/goal';
import { saveTransaction } from '$lib/server/finance/transactions';
import { loadAdvice } from '$lib/advisor';
import { isCurrency, ledgerOf } from '$lib/countries';
import { parseGoalValue } from '$lib/goal';
import { parseAmount } from '$lib/money';
import { monthKeyOf, toLocalInput } from '$lib/date';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const user = locals.user!;
	const ledger = ledgerOf(user.country);
	const [advice, links, accounts, balances, goalRates] = await Promise.all([
		loadAdvice(prismaStore(db), { id: user.id, tz: user.timezone, ledger }).catch((err) => {
			// цель не перевести в валюту страны — честно говорим, а не «ошибка 500»
			if (err instanceof RatesUnavailable)
				error(503, 'Курс валюты сейчас недоступен — открой страницу через пару минут');
			throw err;
		}),
		db.telegramLink.count({ where: { userId: user.id } }),
		db.account.findMany({
			where: { userId: user.id, archived: false },
			select: { id: true, name: true, type: true, isDefault: true },
			orderBy: [{ isDefault: 'desc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }]
		}),
		accountBalances(db, user.id, ledger),
		// для окна цели: во что можно перевести; курса нет — выбор только из своей валюты
		goalRateTable(ledger.currency).catch((err) => {
			console.error('[advisor] курсы для цели:', err);
			return { [ledger.currency]: 1 } as Record<string, number>;
		})
	]);
	// текущая цель — в списке всегда, даже если таблица курсов не ответила
	goalRates[advice.goal.currency] ??= advice.goal.rate;

	const savings = accounts.find((a) => a.type === 'SAVINGS');
	return {
		advice,
		/** откуда откладывать — обычные счета с остатком в стране учёта */
		accounts: accounts
			.filter((a) => a.type !== 'SAVINGS')
			.map((a) => ({ id: a.id, name: a.name, balance: balances.get(a.id) ?? 0 })),
		/** куда — счёт «Накопления»; нет — заведём при первом «Отложить» */
		savings: savings ? { id: savings.id, name: savings.name } : null,
		reports: {
			telegram: links > 0,
			weekly: user.weeklyReport,
			monthly: user.monthlyReport
		},
		/** валюты учёта за единицу каждой валюты, которую можно выбрать для цели */
		goalRates
	};
};

export const actions: Actions = {
	/**
	 * Цель на месяц: сколько и в какой валюте. Действует с этого месяца и дальше,
	 * пока её не поменяют; прошлые месяцы остаются при своих целях.
	 */
	goal: async ({ request, locals }) => {
		const user = locals.user!;
		const form = await request.formData();
		const value = parseGoalValue(String(form.get('value') ?? ''));
		const currency = String(form.get('currency') ?? '').toUpperCase();
		if (!isCurrency(currency)) return fail(400, { message: 'Выбери валюту из списка' });
		if (!value) return fail(400, { message: 'Цель — целая сумма от 1' });
		// без курса цель не перевести в валюту учёта — не ставим такую
		const ledger = ledgerOf(user.country);
		if (![ledger.currency, 'USD', 'UAH'].includes(currency))
			try {
				await usdRates(new Date(), currency);
			} catch (err) {
				if (!(err instanceof RatesUnavailable)) throw err;
				return fail(400, {
					message: `Курса ${currency} сейчас нет. Выбери другую валюту или попробуй через пару минут`
				});
			}
		await setGoal(db, user.id, monthKeyOf(new Date(), user.timezone), { value, currency });
		return { ok: true };
	},

	/**
	 * «Отложить»: перевод на счёт «Накопления» сейчас, в стране учёта. Больше,
	 * чем есть на счёте, отложить нельзя. Счёта «Накопления» нет — заводим.
	 */
	save: async ({ request, locals }) => {
		const user = locals.user!;
		const ledger = ledgerOf(user.country);
		const form = await request.formData();
		const amount = parseAmount(String(form.get('amount') ?? ''));
		if (!amount) return fail(400, { message: 'Введи сумму' });

		const from = await db.account.findFirst({
			where: { id: String(form.get('from') ?? ''), userId: user.id, archived: false }
		});
		if (!from || from.type === 'SAVINGS') return fail(400, { message: 'Выбери счёт' });
		const balance = (await accountBalances(db, user.id, ledger)).get(from.id) ?? 0;
		if (amount > balance) return fail(400, { message: 'На этом счёте столько нет' });

		const savings =
			(await db.account.findFirst({
				where: { userId: user.id, type: 'SAVINGS', archived: false },
				orderBy: { createdAt: 'asc' }
			})) ??
			(await db.account.create({
				data: {
					userId: user.id,
					name: 'Накопления',
					type: 'SAVINGS',
					icon: 'savings',
					country: ledger.country,
					currency: ledger.currency,
					sortOrder: await db.account.count({ where: { userId: user.id } })
				}
			}));

		const result = await saveTransaction(
			db,
			user.id,
			user.timezone,
			{
				type: 'TRANSFER',
				amount: String(form.get('amount') ?? ''),
				accountId: from.id,
				toAccountId: savings.id,
				occurredAt: toLocalInput(new Date(), user.timezone)
			},
			ledger
		);
		if (!result.ok) return fail(400, { message: result.message });
		return { transferId: result.id };
	},

	/** «Отменить» в тосте после «Отложить»: удаляет только этот перевод, и только свой. */
	unsave: async ({ request, locals }) => {
		const id = String((await request.formData()).get('id') ?? '');
		const { count } = await db.transaction.deleteMany({
			where: { id, userId: locals.user!.id, type: 'TRANSFER' }
		});
		if (!count) return fail(404, { message: 'Перевод уже удалён' });
		return { ok: true };
	}
};
