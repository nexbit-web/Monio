/**
 * Оплата Apple Pay → запись расхода. Команда на iPhone присылает ID операции,
 * сумму строкой, магазин, карту и время (см. /api/transactions). Здесь:
 *   — та же операция второй раз не записывается: отвечаем, что она уже есть;
 *   — сумма и валюта из строки; другая валюта — в страну этой валюты;
 *   — счёт по названию карты в Wallet, иначе основная карта;
 *   — категория по магазину (merchant.ts); не узнали — без категории;
 *   — карточка в Telegram с теми же кнопками, что у записи из бота.
 * Хранилище — то же, что у бота (BotStore): в тестах оно в памяти.
 */
import type { Api } from 'grammy';
import { monthKeyOf, monthRange } from '../../date.ts';
import { ledgerOf, type Ledger } from '../../countries.ts';
import { learnableWord } from '../finance/categorize.ts';
import { cardKeyboard } from '../bot/bot.ts';
import { extractAccount } from '../bot/parse.ts';
import { cardText, countryLine, type CardExtra } from '../bot/render.ts';
import type { Account, BotStore, Category, Tx } from '../bot/store.ts';
import { parsePayAmount, paymentLedger } from './amount.ts';
import { matchMerchant, merchantNote, translit } from './merchant.ts';

export type Payment = {
	/** ID операции с телефона: по нему узнаём повтор */
	id: string;
	/** как прислал iPhone: «₴75.00», «75,00 ₴» — или число */
	amount: string | number;
	merchant?: string;
	/** название карты в Wallet */
	card?: string;
	/** время оплаты; нет — сейчас */
	date?: Date;
};

/** Чей токен: часовой пояс и страна — для записи, Telegram — для карточки. */
export type Payer = { id: string; tz: string; country: string; telegramIds: bigint[] };

export type PaymentResult =
	{ ok: true; tx: Tx; duplicate: boolean } | { ok: false; status: number; message: string };

/** Счёт по названию карты («Privat», «Mono Black»), иначе основной, если это карта. */
export function cardAccount(card: string | undefined, accounts: Account[]): Account {
	// транслит первым: «Privat Card» → «приват» найдёт счёт «Приват» раньше, чем «card» — любую карту
	const named = card?.trim() ? extractAccount(`${translit(card)} ${card}`, accounts).account : null;
	if (named) return named;
	const main = accounts.find((a) => a.isDefault);
	if (main?.type === 'CARD') return main;
	return accounts.find((a) => a.type === 'CARD') ?? main ?? accounts[0];
}

const sameLedger = (a: Ledger, b: Ledger) => a.country === b.country && a.currency === b.currency;

export async function recordPayment(
	store: BotStore,
	api: Api | null,
	payer: Payer,
	p: Payment
): Promise<PaymentResult> {
	const known = await store.txByExternalId(payer.id, p.id);
	if (known) return { ok: true, tx: known, duplicate: true };

	const current = ledgerOf(payer.country);
	const money = parsePayAmount(p.amount, current.currency);
	if (!money) return { ok: false, status: 422, message: `Не понял сумму «${String(p.amount)}»` };

	const [categories, accounts, used] = await Promise.all([
		store.categories(payer.id),
		store.accounts(payer.id),
		money.currency === current.currency ? null : store.lastCountryWith(payer.id, money.currency)
	]);
	if (!accounts.length)
		return {
			ok: false,
			status: 422,
			message: 'Нет активного счёта — создай его в FinTrack → Счета'
		};

	const ledger = paymentLedger(money.currency, current, used);
	const merchant = p.merchant?.trim() ?? '';
	const category = merchant
		? matchMerchant(
				merchant,
				categories.filter((c) => c.kind === 'EXPENSE')
			)
		: null;

	let tx: Tx;
	try {
		tx = await store.createTx({
			userId: payer.id,
			type: 'EXPENSE',
			amount: money.amount,
			occurredAt: p.date ?? new Date(),
			accountId: cardAccount(p.card, accounts).id,
			categoryId: category?.id ?? null,
			note: merchantNote(merchant) || null,
			ledger,
			source: 'APPLE_PAY',
			externalId: p.id
		});
	} catch (err) {
		// та же операция пришла дважды одновременно — вторая упёрлась в уникальный индекс
		const twin = await store.txByExternalId(payer.id, p.id);
		if (twin) return { ok: true, tx: twin, duplicate: true };
		throw err;
	}

	if (api) await notify(store, api, payer, tx, categories, !sameLedger(ledger, current));
	return { ok: true, tx, duplicate: false };
}

/**
 * Карточка в каждый привязанный Telegram. Не дошла — не беда: запись уже
 * есть, команда на телефоне получит «ок», а операция видна в CRM.
 */
async function notify(
	store: BotStore,
	api: Api,
	payer: Payer,
	tx: Tx,
	categories: Category[],
	moved: boolean
) {
	if (!payer.telegramIds.length) return;
	const extra: CardExtra = { applePay: true };
	if (tx.category) {
		const monthKey = monthKeyOf(tx.occurredAt, payer.tz);
		const spent = await store.spentByCategory(payer.id, monthRange(monthKey, payer.tz), {
			country: tx.country,
			currency: tx.currency
		});
		extra.spent = spent.get(tx.category.id) ?? tx.amount;
		extra.monthKey = monthKey;
	} else {
		extra.ask = { hint: learnableWord(tx.note, categories), change: false };
	}
	if (moved) extra.footer = `🌍 Записав у країну, де платив: ${countryLine(tx.country)}`;

	const text = cardText(tx, payer.tz, extra);
	const reply_markup = cardKeyboard(tx, categories);
	await Promise.all(
		payer.telegramIds.map((chat) =>
			api
				.sendMessage(Number(chat), text, { parse_mode: 'HTML', reply_markup })
				.catch((err) => console.error('[apple-pay] карточка не ушла в Telegram', err))
		)
	);
}
