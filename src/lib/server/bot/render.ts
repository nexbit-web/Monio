/**
 * Тексты бота — по-украински. Чистые функции: данные на входе — HTML для
 * Telegram на выходе, без базы и сети. Пользовательский текст (комментарии,
 * названия) всегда проходит через esc().
 *
 * Названия категорий и счетов приходят из CRM как есть. Разделы CRM
 * («Настройки», «Счета»…) называем так, как они подписаны на сайте, — чтобы
 * их было легко найти.
 */
import { formatMoney, percentChange } from '../../money.ts';
import {
	countryName,
	currencyName,
	currencyOf,
	currencySymbol,
	flag,
	ledgerOf,
	timezoneOf,
	type Ledger
} from '../../countries.ts';
import { dayKeyOf, dayRange, daysInMonth, formatTime, shiftMonth, utcOffset } from '../../date.ts';
import { iconEmoji } from '../../icon-keys.ts';
import { dayHeading, formatDay, formatWhen, monthGen, monthLoc, monthTitle } from './dates.ts';
import { ACTIONS, COMMAND_ORDER } from './ui.ts';
import { hasCategory, type Account, type Category, type Tx, type TxType } from './store.ts';

/** Предел Telegram на длину сообщения. */
export const MAX_TEXT = 4096;

export const esc = (s: string) =>
	s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** −250 ₴ / +30 000 ₴ (доход и внесение) / 5 000 ₴ (перевод) */
export function signed(type: TxType, amount: number, code = 'UAH'): string {
	if (type === 'INCOME' || type === 'DEPOSIT') return `+${formatMoney(amount, { code })}`;
	if (type === 'EXPENSE') return `−${formatMoney(amount, { code })}`;
	return formatMoney(amount, { code });
}

export const iconed = (x: { icon: string; name: string }) => `${iconEmoji(x.icon)} ${esc(x.name)}`;

/** Подпись для кнопки — без HTML: Telegram показывает текст кнопок как есть. */
export const plainIconed = (x: { icon: string; name: string }) => `${iconEmoji(x.icon)} ${x.name}`;

/** «🍏 Продукты» / «🐷 Відкладено → Накопления» / «🔄 Переказ → Карта» / «💰 Внесено» / «❓ без категорії» */
export function txLabel(tx: Pick<Tx, 'type' | 'category' | 'toAccount'>): string {
	if (tx.type === 'DEPOSIT') return '💰 Внесено';
	if (tx.type === 'TRANSFER')
		return tx.toAccount?.type === 'SAVINGS'
			? `🐷 Відкладено → ${esc(tx.toAccount.name)}`
			: `🔄 Переказ → ${esc(tx.toAccount?.name ?? '?')}`;
	if (tx.category) return iconed(tx.category);
	return '❓ <i>без категорії</i>';
}

/** Полоска лимита из 10 клеток: «▰▰▰▰▰▰▰▱▱▱ 69%». */
export function budgetBar(spent: number, budget: number): string {
	const pct = budget > 0 ? Math.round((spent / budget) * 100) : 0;
	const filled = Math.max(0, Math.min(10, Math.round(pct / 10)));
	return `${'▰'.repeat(filled)}${'▱'.repeat(10 - filled)} ${pct}%`;
}

/** Обрезает слишком длинное сообщение по границе строки. */
export function clip(text: string, max = MAX_TEXT): string {
	if (text.length <= max) return text;
	const cut = text.lastIndexOf('\n', max - 2);
	return `${text.slice(0, cut > 0 ? cut : max - 2)}\n…`;
}

// ── Карточка операции ───────────────────────────────────────────────────

export type CardExtra = {
	/** расходы категории за месяц операции, вместе с ней */
	spent?: number;
	monthKey?: string;
	/** просим выбрать категорию — с подсказкой, какое слово запомним */
	ask?: { hint: string | null; change: boolean };
	/** строка под карточкой: «Що змінити?», «Надішли нову суму…» (HTML) */
	footer?: string;
	/** запись из голосового — что бот услышал, строкой над карточкой */
	heard?: string;
	/** оплата Apple Pay — строкой над карточкой */
	applePay?: boolean;
	/** запись с фото чека — строкой над карточкой */
	receipt?: boolean;
};

/** «🎙 «Купив продукти на 250 гривень»» — что бот услышал в голосовом. */
export const heardLine = (heard: string) => `🎙 <i>«${esc(heard)}»</i>`;

/** Над карточкой оплаты телефоном. */
export const APPLE_PAY_LINE = '📲 <i>Оплата Apple Pay</i>';

/** Над карточкой записи с фото чека. */
export const RECEIPT_LINE = '🧾 <i>З фото чека</i>';

export function cardText(tx: Tx, tz: string, extra: CardExtra = {}): string {
	const unsorted = hasCategory(tx.type) && !tx.category;
	const mark = unsorted ? '❓' : '✅';
	const head = unsorted
		? `${mark} <b>${signed(tx.type, tx.amount, tx.currency)}</b> · <i>без категорії</i>`
		: `${mark} <b>${signed(tx.type, tx.amount, tx.currency)}</b> · ${txLabel(tx)}`;

	const lines = [head, `${iconed(tx.account)} · ${formatWhen(tx.occurredAt, tz)}`];
	if (extra.heard) lines.unshift(heardLine(extra.heard), '');
	if (extra.applePay) lines.unshift(APPLE_PAY_LINE, '');
	if (extra.receipt) lines.unshift(RECEIPT_LINE, '');
	if (tx.note) lines.push(`📝 ${esc(tx.note)}`);

	const category = tx.category;
	if (category && tx.type === 'EXPENSE' && extra.spent !== undefined && extra.monthKey) {
		const budget = category.monthlyBudget;
		lines.push(
			'',
			`📊 У ${monthLoc(extra.monthKey)} на «${esc(category.name)}»: <b>${formatMoney(extra.spent, { code: tx.currency })}</b>${budget ? ` з ${formatMoney(budget, { code: tx.currency })}` : ''}`
		);
		if (budget) {
			lines.push(budgetBar(extra.spent, budget));
			if (extra.spent > budget)
				lines.push(
					`⚠️ Ліміт перевищено на ${formatMoney(extra.spent - budget, { code: tx.currency })}`
				);
		}
	}

	if (extra.ask) {
		const { hint, change } = extra.ask;
		lines.push(
			'',
			change
				? '👇 Обери нову категорію'
				: `👇 Обери категорію${hint ? ` — і я запам'ятаю слово «${esc(hint)}»` : ''}`
		);
	}
	if (extra.footer) lines.push('', extra.footer);
	return lines.join('\n');
}

export function deletedText(tx: Tx): string {
	return `❌ Видалено: <s>${signed(tx.type, tx.amount, tx.currency)}</s> · ${txLabel(tx)}${tx.note ? ` · ${esc(tx.note)}` : ''}`;
}

// ── Ввод кнопками ───────────────────────────────────────────────────────

/** «💰 Внести»: ждём сумму следующим сообщением. */
export function askDepositText(account: string | null): string {
	return [
		'💰 <b>Внести гроші</b> — скільки?',
		`Надішли суму${account ? ` — додам до залишку «${esc(account)}»` : ''}: <code>5000</code>`,
		'Інший рахунок — словом: <code>2000 готівка</code>',
		'',
		'Це не дохід: росте тільки залишок, у звітах і порадах не рахується.'
	].join('\n');
}

/** Под карточкой внесения: сколько теперь на счёте. */
export function depositFooter(account: string, balance: number, code: string): string {
	return [
		`💳 Тепер на «${esc(account)}»: <b>${formatMoney(balance, { code })}</b>`,
		'<i>Не дохід — у звітах не рахується.</i>'
	].join('\n');
}

export function askCategoryText(kind: 'EXPENSE' | 'INCOME'): string {
	return kind === 'EXPENSE'
		? '🔴 <b>Витрата</b> — на що?\nОбери категорію або одразу напиши: <code>250 продукти</code>'
		: '🟢 <b>Дохід</b> — звідки?\nОбери категорію або одразу напиши: <code>+30000 зарплата</code>';
}

export function askAmountText(category: Category): string {
	const sample = category.kind === 'INCOME' ? '30000 аванс' : '250 хліб, молоко';
	return `${iconed(category)} — <b>скільки?</b>\nНадішли суму, можна з коментарем: <code>${sample}</code>`;
}

// ── Отчёты ──────────────────────────────────────────────────────────────

function txLine(t: Tx, when: string): string {
	return `${when} · ${txLabel(t)} — <b>${signed(t.type, t.amount, t.currency)}</b>${t.note ? ` · ${esc(t.note)}` : ''}`;
}

function sums(txs: Tx[]) {
	let expense = 0;
	let income = 0;
	for (const t of txs) {
		if (t.type === 'EXPENSE') expense += t.amount;
		else if (t.type === 'INCOME') income += t.amount;
	}
	return { expense, income };
}

/** «Сьогодні, 3 листопада» / «Вчора, 2 листопада» / «Неділя, 1 листопада» */
export function dayTitle(key: string, tz: string): string {
	const heading = dayHeading(key, tz);
	if (heading !== 'Сьогодні' && heading !== 'Вчора') return heading;
	return `${heading}, ${formatDay(dayRange(key, tz).start, tz)}`;
}

/** code — валюта страны, где сейчас ведётся учёт (все записи дня — в ней). */
export function dayText(key: string, tz: string, txs: Tx[], code = 'UAH'): string {
	const lines = [`📊 <b>${dayTitle(key, tz)}</b>`, ''];
	if (txs.length === 0) {
		lines.push(
			key === dayKeyOf(new Date(), tz)
				? 'Операцій поки немає. Напиши, наприклад: <code>250 продукти</code>'
				: 'Цього дня операцій не було.'
		);
		return lines.join('\n');
	}
	for (const t of txs) lines.push(txLine(t, formatTime(t.occurredAt, tz)));
	const { expense, income } = sums(txs);
	lines.push('', `🔴 Витрати: <b>${formatMoney(expense, { code })}</b>`);
	if (income) lines.push(`🟢 Доходи: <b>${formatMoney(income, { code })}</b>`);
	return clip(lines.join('\n'));
}

export type MonthData = {
	key: string;
	/** месяц ещё идёт — считаем «1–N листопада» и сравниваем с тем же периодом */
	current: boolean;
	/** последний учтённый день месяца (для текущего — сегодня) */
	day: number;
	totals: { income: number; expense: number };
	prevExpense: number;
	byCategory: Map<string | null, number>;
	categories: Category[];
	/** валюта страны, где ведётся учёт */
	currency: string;
};

export function monthText(m: MonthData): string {
	const net = m.totals.income - m.totals.expense;
	const money = (kop: number, sign = false) => formatMoney(kop, { code: m.currency, sign });
	const lines = [
		`📅 <b>${monthTitle(m.key)}</b>${m.current ? ` · 1–${m.day} ${monthGen(m.key)}` : ''}`,
		'',
		`🟢 Доходи: <b>${money(m.totals.income)}</b>`,
		`🔴 Витрати: <b>${money(m.totals.expense)}</b>`,
		`💰 Підсумок: <b>${money(net, true)}</b>`
	];

	const byId = new Map(m.categories.map((c) => [c.id, c]));
	const ranked = [...m.byCategory.entries()].filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]);

	if (ranked.length) {
		lines.push('', '<b>Куди пішли гроші</b>');
		for (const [id, sum] of ranked.slice(0, 10)) {
			const c = id ? byId.get(id) : null;
			const share = m.totals.expense ? Math.round((sum / m.totals.expense) * 100) : 0;
			lines.push(`${c ? iconed(c) : '❓ Без категорії'} — ${money(sum)} · ${share}%`);
		}
		if (ranked.length > 10) lines.push(`…і ще ${ranked.length - 10}`);
	} else if (!m.totals.income) {
		lines.push('', 'Операцій за цей місяць немає.');
	}

	const over = ranked
		.map(([id, sum]) => ({ c: id ? byId.get(id) : undefined, sum }))
		.filter(
			(x): x is { c: Category; sum: number } => !!x.c?.monthlyBudget && x.sum > x.c.monthlyBudget
		);
	if (over.length) {
		lines.push('', '⚠️ <b>Перевищено ліміти</b>');
		for (const { c, sum } of over)
			lines.push(`${iconed(c)}: ${money(sum)} з ${money(c.monthlyBudget!)}`);
	}

	const change = percentChange(m.totals.expense, m.prevExpense);
	if (change !== null) {
		const pct = Math.abs(Math.round(change));
		const word = change > 0 ? 'більше' : 'менше';
		const prevKey = shiftMonth(m.key, -1);
		// тот же период прошлого месяца: 30 березня → «за 1–28 лютого»
		const prev = m.current
			? `За 1–${Math.min(m.day, daysInMonth(prevKey))} ${monthGen(prevKey)}`
			: `У ${monthLoc(prevKey)}`;
		const now = m.current ? 'зараз' : `у ${monthLoc(m.key)}`;
		lines.push(
			'',
			pct === 0
				? `${prev} пішло стільки ж — ${money(m.prevExpense)}.`
				: `${prev} пішло ${money(m.prevExpense)} — ${now} на ${pct}% ${word}.`
		);
	}
	return clip(lines.join('\n'));
}

/** Остатки в стране ledger — только её записи, в её валюте. */
export function balanceText(
	accounts: Account[],
	balances: Map<string, number>,
	ledger: Ledger = ledgerOf(null)
): string {
	if (accounts.length === 0)
		return '💳 Активних рахунків немає — створи рахунок у FinTrack → Счета.';
	const code = ledger.currency;
	const total = accounts.reduce((s, a) => s + (balances.get(a.id) ?? 0), 0);
	const lines = [
		`💳 <b>Рахунки</b> · ${flag(ledger.country)} ${countryName(ledger.country, 'uk')}`,
		''
	];
	for (const a of accounts)
		lines.push(`${iconed(a)} — <b>${formatMoney(balances.get(a.id) ?? 0, { code })}</b>`);
	lines.push('', `💰 Усього: <b>${formatMoney(total, { code })}</b>`);

	const main = accounts.find((a) => a.isDefault) ?? accounts[0];
	if (accounts.length > 1)
		lines.push(
			'',
			`Записи з чату йдуть на «${esc(main.name)}» — змінити можна кнопкою нижче.`,
			`Разово — словом у повідомленні: <code>250 кава готівка</code>`
		);
	return lines.join('\n');
}

// ── Страна ──────────────────────────────────────────────────────────────

/** «🇵🇱 Польща · zł польський злотий» */
export function countryLine(code: string): string {
	const cur = currencyOf(code);
	return `${flag(code)} ${esc(countryName(code, 'uk'))} · ${currencySymbol(cur)} ${esc(currencyName(cur, 'uk'))}`;
}

/** Экран «🌍 Країна»: где сейчас ведётся учёт и как сменить. */
export function countryText(code: string): string {
	return [
		`🌍 Зараз: <b>${countryLine(code)}</b>`,
		'Записи, звіти й поради — тільки цієї країни, у її валюті.',
		'',
		'Приїхав в іншу — обери її кнопкою або напиши: <code>країна Польща</code>'
	].join('\n');
}

export function countrySetText(code: string, now = new Date()): string {
	const tz = timezoneOf(code);
	return [
		`✅ Тепер: <b>${countryLine(code)}</b>`,
		`🕐 Місцевий час: <b>${formatTime(now, tz)}</b> (${utcOffset(tz, now)}) — за ним рахуємо дні й місяці.`,
		'Нові записи — у цій валюті. Звіти, поради й рахунки — тільки цієї країни; інші країни нікуди не зникли, порівняти їх можна в FinTrack → Аналитика.'
	].join('\n');
}

export const HISTORY_PAGE = 10;

export function historyText(txs: Tx[], skip: number, tz: string): string {
	if (txs.length === 0)
		return skip
			? '🧾 Далі операцій немає.'
			: '🧾 Операцій поки немає. Напиши, наприклад: <code>250 продукти</code>';
	const title = skip
		? `🧾 <b>Операції ${skip + 1}–${skip + txs.length}</b>`
		: '🧾 <b>Останні операції</b>';
	return clip([title, '', ...txs.map((t) => txLine(t, formatWhen(t.occurredAt, tz)))].join('\n'));
}

export function categoriesText(categories: Category[]): string {
	const block = (kind: 'EXPENSE' | 'INCOME') =>
		categories
			.filter((c) => c.kind === kind)
			.map((c) => {
				const words = c.keywords.slice(0, 6).join(', ');
				const more = c.keywords.length > 6 ? '…' : '';
				return `${iconEmoji(c.icon)} <b>${esc(c.name)}</b>${words ? ` — ${esc(words)}${more}` : ''}`;
			})
			.join('\n') || '—';
	return clip(
		[
			'🏷 <b>Категорії</b>',
			'',
			'<b>Витрати</b>',
			block('EXPENSE'),
			'',
			'<b>Доходи</b>',
			block('INCOME'),
			'',
			'Крім цих слів я знаю сотні товарів — яблука, хліб, шкарпетки, порошок, чай… Їх сюди дописувати не треба.',
			'',
			'Кому купив — важливіше за товар: «сестрі куртка», «мамі ліки», «татові 500» — це Семья.',
			'',
			"Слова-підказки можна змінити в FinTrack → Категории. А якщо я не впізнав слово — обери категорію кнопкою, і я сам його запам'ятаю."
		].join('\n')
	);
}

const { expense, income, settings } = ACTIONS;

export const HELP = [
	'<b>Як записувати</b>',
	'Пиши суму й на що — категорію я впізнаю сам:',
	'<code>250 продукти</code>',
	'<code>кава 65</code>',
	'<code>вчора таксі 180</code>',
	'<code>яблука 45</code>, <code>шкарпетки 150</code> — товари я знаю сам',
	'<code>сестрі куртка 2000</code>, <code>мамі ліки 450</code> — це Семья, а не Одежда чи Здоровье',
	'<code>+30000 зарплата</code> — плюс перед сумою = дохід',
	'<code>250 обід готівка</code> — слово рахунку («готівка», «картка») = з цього рахунку',
	'',
	"🎙 Або надішли голосове — своїми словами: «був в АТБ, купив хліб і молоко, сто двадцять», «вчора таксі сто вісімдесят», «отримав п'ять тисяч за проект». Сам знайду суму й категорію, в описі залишу головне. Розпізнаю на сервері FinTrack, запис нікуди не передаю.",
	'',
	'🧾 Або надішли фото чека — знайду підсумкову суму, магазин і дату й запишу витрату. Чек може бути будь-якою мовою. Рахунок можна вказати в підписі до фото: <code>готівка</code>. Фото читає ШІ DeepSeek; FinTrack його не зберігає, номер картки з чека не записує, а після запису прибирає фото з чату.',
	'',
	"Тільки сума — <code>250</code> — і категорію обереш кнопкою. Не впізнав слово — обери категорію, і я його запам'ятаю.",
	'Можна писати українською або російською.',
	'',
	'<b>Кнопки внизу</b>',
	`«${expense.label}» / «${income.label}» — обрати категорію й написати суму.`,
	`«${settings.label}» — усе інше: внести гроші, звіти, рахунки, історія, категорії.`,
	'',
	'<b>Внести гроші</b>',
	'<code>внести 5000</code> — гроші, які в тебе просто є: додаю до залишку основного рахунку. Це не дохід — у звітах не рахується. На інший рахунок: <code>внести 2000 готівка</code>.',
	'',
	'<b>Відкладати — ціль на місяць</b>',
	'<code>нз 1000</code> або <code>відклав 1000</code> — переказую на рахунок «Накопления». До цілі рахується лише те, що відклав сам. Суму й валюту цілі (100 $, 5 000 ₴, 100 CHF) змінюй на сайті, у Наставнику.',
	`«${ACTIONS.save.label}» — скільки вже відкладено цього місяця і скільки ще до цілі.`,
	'',
	'<b>Країна й валюта</b>',
	`«${ACTIONS.country.label}» або <code>країна Польща</code> — у поїздці: записи й звіти тільки цієї країни, у її валюті. Повернувся — <code>країна Україна</code>.`,
	'',
	'<b>Наставник</b>',
	`«${ACTIONS.advice.label}» — як іде місяць, чи вистачає доходів на ціль і скільки можна витрачати.`,
	`«${ACTIONS.week.label}» — звіт за тиждень. Щонеділі ввечері я надсилаю його сам, а 1-го числа — чи виконано ціль місяця.`,
	'Зникли кнопки — напиши <code>меню</code>, і я їх поверну.',
	'',
	'Під кожним записом: змінити категорію чи рахунок, «✏️ Змінити» — суму, опис або дату, видалити.'
].join('\n');

export function commandsText(): string {
	return [
		'📋 <b>Усі команди</b>',
		'Тисни кнопку внизу або пиши команду просто в тексті:',
		'',
		...COMMAND_ORDER.map((id) => `/${ACTIONS[id].command} — ${ACTIONS[id].description}`)
	].join('\n');
}

export const MAIN_TEXT = '👌 Головні кнопки — внизу. Або просто напиши: <code>250 продукти</code>';

export const SETTINGS_TEXT = [
	`≡ <b>Налаштування</b> — обери розділ кнопкою внизу.`,
	`Записувати можна й тут — просто напиши: <code>250 продукти</code>. Назад — «${ACTIONS.main.label}».`
].join('\n');

export const NOT_LINKED = [
	'👋 Привіт! Це <b>FinTrack</b> — облік доходів і витрат.',
	'',
	"Щоб записувати витрати, прив'яжи акаунт: відкрий FinTrack → <b>Настройки</b> → <b>Telegram-бот</b> → «Подключить Telegram» і перейди за посиланням."
].join('\n');

export const LINKED = `✅ <b>Готово, акаунт прив'язано!</b>\n\n${HELP}`;

export const WELCOME_BACK = `👋 З поверненням!\n\n${HELP}`;

/** Предупреждение остальным привязанным Telegram о новом входе. */
export function newLinkAlert(who: { firstName: string | null; username: string | null }): string {
	const name = [who.firstName && esc(who.firstName), who.username && `@${esc(who.username)}`]
		.filter(Boolean)
		.join(' ');
	return [
		"🔐 <b>До твого FinTrack під'єднали ще один Telegram</b>",
		name ? `Хто: ${name}` : '',
		'',
		"Якщо це не ти — відкрий FinTrack → Настройки → Telegram-бот, відв'яжи його й зміни пароль у розділі «Вход и безопасность»."
	]
		.filter((l, i) => l || i === 2)
		.join('\n');
}

export const LINK_EXPIRED =
	'⛔ Посилання застаріло або вже використане. Отримай нове: FinTrack → Настройки → Telegram-бот.';

export const NO_AMOUNT = `🤔 Не знайшов суму. Напиши, наприклад: <code>250 продукти</code> або <code>+30000 зарплата</code>.\nУсі команди — кнопка «${settings.label}».`;

export const NO_ACCOUNTS = '💳 Немає жодного активного рахунку — створи його в FinTrack → Счета.';

export const ONLY_TEXT =
	'Я розумію текст, голосові й фото чеків: напиши або скажи суму й на що, наприклад <code>250 продукти</code>';

export const UNKNOWN_COMMAND = `🤔 Не знаю такої команди. Усі команди — кнопка «${settings.label}».`;

export const FAILED = '⚠️ Щось пішло не так — спробуй ще раз за кілька секунд.';

/** Короткие надписи и ответы на нажатия (bot.ts). */
export const T = {
	keyboardUpdated: '✨ Оновив кнопки внизу.',
	voiceTooLong: (max: number) =>
		`🎙 Голосове задовге — до ${max} секунд. Скажи коротко: суму й на що.`,
	voiceEmpty: '🎙 Не розчув — спробуй ще раз, трохи ближче до мікрофона.',
	voiceFailed: '⚠️ Не вдалося розпізнати голосове — спробуй ще раз або напиши текстом.',
	voiceNoAmount: (heard: string) =>
		`${heardLine(heard)}\n\n🤔 Не почув суми. Скажи, наприклад: «кава шістдесят п'ять» або «таксі сто вісімдесят».`,
	receiptOff: '🧾 Фото чеків зараз не розпізнаю — напиши суму текстом: <code>250 продукти</code>',
	receiptAsPhoto: '🧾 Надішли чек як фото, а не файлом — тоді я його прочитаю.',
	receiptTooBig: '🧾 Фото завелике — надішли його звичайним фото, не файлом.',
	receiptTooMany: (wait: string) => `🧾 Забагато фото поспіль — спробуй ${wait}.`,
	receiptBadImage: '🧾 Не вдалося відкрити фото — надішли його ще раз.',
	receiptFailed: '⚠️ Не вдалося прочитати чек — спробуй ще раз або напиши суму текстом.',
	receiptNotReceipt: '🧾 Не схоже на чек. Сфотографуй чек цілком, щоб було видно підсумкову суму.',
	receiptNoTotal:
		'🧾 Не розгледів підсумкову суму. Сфотографуй ближче й рівніше або напиши суму текстом: <code>250 продукти</code>',
	receiptOtherCurrency: (total: string, currency: string, here: string) =>
		`🧾 На чеку <b>${total}</b> — ${esc(currency)}, а облік зараз ведеться в іншій валюті: ${here}.\nЗміни країну кнопкою «${ACTIONS.country.label}» й надішли фото ще раз — або запиши суму текстом.`,
	cancel: '✕ Скасувати',
	cancelled: 'Скасовано',
	otherCategory: '‹ Інша категорія',
	back: '‹ Назад',
	remove: '✕ Видалити',
	edit: '✏️ Змінити',
	editWhat: '✏️ <b>Що змінити?</b>',
	editAmount: '💰 Сума',
	editNote: '📝 Опис',
	dayEarlier: '⏪ −1 день',
	dayLater: '+1 день ⏩',
	clearNote: '🧹 Прибрати опис',
	askAmount: '💰 Надішли нову суму, наприклад: <code>320</code>',
	askNote: '📝 Надішли новий опис — я заміню ним старий',
	notAmount:
		'🤔 Не бачу суми. Надішли тільки число, наприклад <code>320</code>, або натисни «‹ Назад» під записом.',
	amountChanged: (amount: string) => `✅ Сума тепер <b>${amount}</b>`,
	noteChanged: (note: string) => `✅ Опис тепер: «${esc(note)}»`,
	noteCleared: 'Опис прибрано',
	toIncome: '↔️ Це дохід',
	toExpense: '↔️ Це витрата',
	category: '🏷 Категорія',
	account: '💳 Рахунок',
	nowIncome: 'Тепер це дохід',
	nowExpense: 'Тепер це витрата',
	movedEarlier: 'Переніс на день раніше',
	movedLater: 'Переніс на день пізніше',
	deleted: 'Видалено',
	alreadyDeleted: 'Уже видалено',
	categoryGone: 'Категорію не знайдено — обери заново',
	txGone: 'Операцію не знайдено — можливо, її видалили',
	txOrCategoryGone: 'Операцію або категорію не знайдено',
	txOrAccountGone: 'Операцію або рахунок не знайдено',
	accountGone: 'Рахунок не знайдено',
	nothingToUndo: 'Видаляти нічого — операцій поки немає.',
	askUndo: '↩️ <b>Видалити останній запис?</b>',
	yesDelete: '✕ Так, видалити',
	keep: 'Залишити',
	nextToday: 'Сьогодні ›',
	futureDay: 'Цей день ще не настав',
	futureMonth: 'Цей місяць ще не настав',
	futureWeek: 'Цей тиждень ще не настав',
	unknownCountry:
		'🤔 Не знайшов такої країни. Напиши, наприклад: <code>країна Польща</code> або <code>страна Германия</code>',
	noSourceAccount: 'Немає рахунку, з якого відкласти: додай картку чи готівку в FinTrack → Счета.',
	newer: '‹ Новіші',
	older: 'Старіші ›',
	staleButton: 'Кнопка застаріла — відкрий розділ заново',
	learned: (word: string, category: string) => `Запам'ятав: «${word}» → ${category}`,
	nowRecording: (account: string) => `Тепер записую на «${account}»`
} as const;
