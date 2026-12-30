import { error } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import { prismaStore } from '$lib/server/bot/store';
import { RatesUnavailable } from '$lib/server/rates';
import { loadAdvice } from '$lib/advisor';
import { ledgerOf } from '$lib/countries';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const user = locals.user!;
	const [advice, links] = await Promise.all([
		loadAdvice(prismaStore(db), {
			id: user.id,
			tz: user.timezone,
			goalUsd: user.goalUsd,
			ledger: ledgerOf(user.country)
		}).catch((err) => {
			// цель $100 не перевести в валюту страны — честно говорим, а не «ошибка 500»
			if (err instanceof RatesUnavailable)
				error(503, 'Курс валюты сейчас недоступен — открой страницу через пару минут');
			throw err;
		}),
		db.telegramLink.count({ where: { userId: user.id } })
	]);

	return {
		advice,
		reports: {
			telegram: links > 0,
			weekly: user.weeklyReport,
			monthly: user.monthlyReport
		}
	};
};
