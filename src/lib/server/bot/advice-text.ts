/**
 * Тексты наставника в боте — по-украински: «🐷 Відкласти», «💡 Поради», отчёт
 * за неделю (по кнопке и в воскресенье сам) и итог месяца 1-го числа.
 * Цель одна — откладывать в месяц сколько-то в выбранной валюте («100 $»,
 * «5 000 ₴»); считается только то, что человек отложил сам («нз 1000»). Чистые функции: выводы наставника (advisor.ts,
 * week.ts) на входе — HTML для Telegram на выходе.
 */
import type { Advice, CategoryRef, Goal, GoalMonth, Reason } from '../../advisor.ts';
import { goalMoney, rateText, savedInGoal, toGoal, toGoalUp } from '../../goal.ts';
import { formatMoney } from '../../money.ts';
import type { WeekSummary } from '../../week.ts';
import { iconEmoji } from '../../icon-keys.ts';
import { monthGen, monthName, weekLabel, weekdayName, weekdayShort } from './dates.ts';
import { clip, esc } from './render.ts';

/** Сумма в валюте страны, где ведётся учёт: «250 ₴», «50 €». */
const money = (kop: number, code: string) => formatMoney(kop, { code });
const signedMoney = (kop: number, code: string) => formatMoney(kop, { sign: true, code });
const named = (c: CategoryRef) => `${iconEmoji(c.icon)} ${esc(c.name)}`;
/** «нз 3639» — целые единицы валюты, вверх, чтобы точно хватило до цели */
const nz = (kop: number) => `<code>нз ${Math.ceil(kop / 100)}</code>`;

// ── Отложено ────────────────────────────────────────────────────────────

/**
 * «🎯 Листопад: відкладено 20 $ з 100 $ — ще 3 639 ₴». Ціль у валюті обліку —
 * відкладене теж у ній: «відкладено 1 000 ₴ з 4 000 ₴».
 */
export function goalProgressText(key: string, saved: number, goal: Goal, code = 'UAH'): string {
	const name = monthName(key);
	const aim = goalMoney(goal);
	const done =
		goal.currency === code
			? money(Math.max(0, saved), code)
			: goalMoney({ value: savedInGoal(saved, goal), currency: goal.currency });
	if (saved >= goal.amount) return `✅ ${name}: відкладено ${done} — ціль ${aim} виконано!`;
	return `🎯 ${name}: відкладено <b>${done} з ${aim}</b> — ще ${money(goal.amount - Math.max(0, saved), code)}`;
}

/** Экран «🐷 Відкласти». rest — сколько осталось до цели (для кнопки). */
export function saveScreenText(p: {
	key: string;
	saved: number;
	/** цель этого месяца */
	goal: Goal;
	from: string | null;
	to: string | null;
	/** валюта страны, где ведётся учёт */
	code: string;
}): { text: string; rest: number; button: string } {
	const { code } = p;
	const rest = Math.max(0, p.goal.amount - p.saved);
	const route =
		p.from && p.to
			? ` — перекажу з «${esc(p.from)}» на «${esc(p.to)}»`
			: p.from
				? ` — перекажу з «${esc(p.from)}» на новий рахунок «Накопления»`
				: '';
	const text = [
		'🐷 <b>Відкласти</b>',
		goalProgressText(p.key, p.saved, p.goal, code),
		'',
		`Надішли суму${route}:`,
		`<code>нз 1000</code> або <code>відклав 1000</code>`,
		'До цілі рахується лише те, що відкладаєш сам.'
	].join('\n');
	return { text, rest, button: `🐷 Відкласти ${money(rest, code)} — до ${goalMoney(p.goal)}` };
}

// ── Причины ─────────────────────────────────────────────────────────────

/** Почему цель месяца не выполнена — без точки в конце. */
export function reasonText(r: Reason, code = 'UAH'): string {
	switch (r.id) {
		case 'not-saved':
			return `гроші були — наприкінці місяця лишилося вільних <b>${money(r.free, code)}</b>, але їх не відкладено`;
		case 'no-income':
			return 'доходів за місяць у записах немає — якщо вони були, запиши їх';
		case 'income-down':
			return `дохід менший, ніж зазвичай, на <b>${money(r.amount, code)}</b> (зазвичай ${money(r.usual, code)})`;
		case 'expense-up': {
			const top = r.top.map((g) => `${named(g)} +${money(g.delta, code)}`).join(', ');
			return `витрати більші, ніж зазвичай, на <b>${money(r.amount, code)}</b> (зазвичай ${money(r.usual, code)})${top ? ` — найбільше зросли ${top}` : ''}`;
		}
		case 'deficit':
			return `витрачено більше, ніж зароблено, — на <b>${money(r.amount, code)}</b>`;
		case 'expense-high':
			return `витрати забрали <b>${r.share}%</b> доходу — відкладати не було з чого`;
	}
}

// ── Блоки ───────────────────────────────────────────────────────────────

/**
 * «🎯 Ціль — 100 $ на місяць: 4 539 ₴ за курсом НБУ 45,39 ₴ за 1 $»; ціль у
 * валюті обліку — без курсу.
 */
function goalLine(a: Advice): string {
	const g = a.goal;
	const code = a.currency;
	const head = `🎯 Ціль — <b>${goalMoney(g)} на місяць</b>`;
	if (g.currency === code) return head;
	const source = code === 'UAH' && g.currency === 'USD' ? 'за курсом НБУ' : 'за курсом';
	return `${head}: ${money(g.amount, code)} ${source} ${rateText(g.rate, code, g.currency)}${g.rateDate ? '' : ' (приблизно — курс зараз недоступний)'}`;
}

/** Как идёт этот месяц: отложено, сколько ещё можно тратить. */
function monthStatus(a: Advice): string[] {
	const m = a.month;
	const g = a.goal;
	const code = a.currency;
	const goal = goalMoney(g);
	const lines = [
		`📅 <b>${monthName(m.key)}</b>: зароблено ${money(m.income, code)}, витрачено ${money(m.expense, code)}`,
		goalProgressText(m.key, m.saved, g, code)
	];
	switch (m.status) {
		case 'done':
			break;
		case 'ok':
			lines.push(
				`Щоб відкласти решту, до кінця місяця можна витратити ще ${money(m.left!, code)} — ≈ <b>${money(m.perDay!, code)} на день</b>.`
			);
			if (m.free >= m.remaining)
				lines.push(`💡 Вільні гроші вже є — відклади зараз: ${nz(m.remaining)}`);
			break;
		case 'pace': {
			const end = m.canSave ?? 0;
			lines.push(
				`⚠️ Витрачаєш швидше, ніж треба: за такого темпу ${end > 0 ? `наприкінці місяця вільних буде ≈ ${money(end, code)} — до ${goal} не вистачить` : 'наприкінці місяця нічого не залишиться'}. Тримайся в межах <b>${money(m.perDay!, code)} на день</b>.`
			);
			if (m.free >= m.remaining) lines.push(`💡 Поки гроші є — відклади зараз: ${nz(m.remaining)}`);
			break;
		}
		case 'short':
			lines.push(
				`❌ Щоб відкласти ще ${money(m.remaining, code)}, бракує <b>${money(-m.left!, code)}</b> — потрібен ще дохід або менше витрат.`
			);
			if (m.canSave)
				lines.push(
					`💡 За нинішнього темпу реально відкласти ≈ <b>${money(m.canSave, code)}</b>${g.currency === code ? '' : ` (${goalMoney({ value: toGoal(m.canSave, g.rate), currency: g.currency })})`} — краще їх, ніж нічого.`
				);
			break;
		case 'no-income':
			lines.push(
				'Доходів цього місяця ще немає — запиши їх, і я порахую, скільки можна витрачати.'
			);
			break;
	}
	return lines;
}

/** Хватает ли доходов на цель в средний месяц и сколько тогда можно тратить. */
function planLines(a: Advice): string[] {
	const g = a.goal;
	const code = a.currency;
	const p = a.plan;
	const goal = goalMoney(g);
	if (a.mode === 'none')
		return [
			a.days
				? `Обліку поки ${a.days} дн. Записуй усе ще тиждень — і я скажу, чи вистачає доходів на ${goal} на місяць.`
				: `Записуй доходи й витрати — за тиждень скажу, чи вистачає на ${goal} на місяць.`
		];

	const lines = [
		`📊 У середньому за місяць${a.mode === 'estimate' ? ` (оцінка за ${a.days} дн.)` : ''}: дохід <b>${money(a.income, code)}</b>, витрати <b>${money(a.expense, code)}</b>` +
			(a.free >= 0
				? ` — залишається <b>${money(a.free, code)}</b>.`
				: ` — на ${money(-a.free, code)} більше, ніж приходить.`)
	];
	const limit =
		p.maxSpend > 0
			? `Щоб відкладати ${goal}, витрачай не більше <b>${money(p.maxSpend, code)}</b> на місяць.`
			: `Дохід поки менший за саму ціль — потрібен більший дохід.`;
	switch (p.kind) {
		case 'enough':
			lines.push(
				`✅ На ціль вистачає. Відкладай одразу в день зарплати — ${nz(g.amount)} — а живи на решту.`
			);
			break;
		case 'gap':
			lines.push(`До ${goal} бракує <b>${money(p.gap, code)}</b> на місяць. ${limit}`);
			break;
		case 'deficit':
			lines.push(`Спершу треба вийти в нуль, потім — відкладати. ${limit}`);
			break;
		case 'no-income':
			lines.push(
				'Доходів у записах немає — запиши їх (<code>+30000 зарплата</code>), і я порахую, чи вистачає на ціль.'
			);
			break;
	}
	return lines;
}

/**
 * Итог прошлого месяца по цели, которая тогда действовала: выполнена ли, на
 * сколько, а если нет — почему. Цель в валюте учёта — суммы только в ней.
 */
export function verdictLines(h: GoalMonth, code = 'UAH'): string[] {
	const t = h.target;
	const same = t.currency === code;
	const inGoal = (value: number) => goalMoney({ value, currency: t.currency });
	const saved = savedInGoal(h.saved, { value: t.value, rate: h.rate, amount: h.goal });
	const savedText = same ? money(h.saved, code) : `${inGoal(saved)} (${money(h.saved, code)})`;
	const name = monthName(h.key);
	const partial = h.partial ? ' <i>(облік був не весь місяць)</i>' : '';
	if (h.met) {
		const more = same
			? h.saved > h.goal
				? `, на ${money(h.saved - h.goal, code)} більше`
				: ''
			: saved > t.value
				? `, на ${inGoal(saved - t.value)} більше`
				: '';
		return [`✅ <b>${name}: ціль виконано</b> — відкладено ${savedText}${more}.${partial}`];
	}
	const short = same ? money(h.goal - h.saved, code) : inGoal(toGoalUp(h.goal - h.saved, h.rate));
	const lines = [
		h.saved > 0
			? `❌ <b>${name}: ціль не виконано</b> — відкладено ${savedText}, до ${goalMoney(t)} забракло ${short}.${partial}`
			: `❌ <b>${name}: нічого не відкладено.</b>${partial}`
	];
	if (h.reasons.length === 1) lines.push(`Причина: ${reasonText(h.reasons[0], code)}.`);
	else if (h.reasons.length)
		lines.push('Чому:', ...h.reasons.map((r) => `• ${reasonText(r, code)}`));
	return lines;
}

// ── «💡 Поради» ─────────────────────────────────────────────────────────

export function adviceText(a: Advice): string {
	const lines = [
		'💡 <b>Фінансовий наставник</b>',
		'',
		goalLine(a),
		'',
		...monthStatus(a),
		'',
		...planLines(a)
	];
	const last = a.history[0];
	if (last) lines.push('', ...verdictLines(last, a.currency));
	return clip(lines.join('\n'));
}

// ── Отчёт за неделю ─────────────────────────────────────────────────────

const change = (pct: number | null) =>
	pct === null || Math.abs(pct) < 15
		? ''
		: ` · ${pct > 0 ? '↑' : '↓'}${Math.abs(Math.round(pct))}%`;

/** code — валюта страны, где ведётся учёт (все суммы недели — в ней). */
export function weekText(s: WeekSummary, a: Advice | null, code = a?.currency ?? 'UAH'): string {
	const full = s.elapsed === 7;
	const lines = [
		`📈 <b>Тиждень ${weekLabel(s.key)}</b>${full ? '' : ` · поки ${s.elapsed} ${s.elapsed === 1 ? 'день' : s.elapsed < 5 ? 'дні' : 'днів'}`}`,
		''
	];

	if (s.count === 0) {
		lines.push(
			'Записів за цей тиждень немає.',
			'Записуй навіть дрібні витрати — так видно, куди насправді йдуть гроші.'
		);
	} else {
		lines.push(`🟢 Доходи: <b>${money(s.income, code)}</b>`);
		let spent = `🔴 Витрати: <b>${money(s.expense, code)}</b>`;
		// сравниваем, только когда неделя прошла целиком — иначе любая неделя «дешевле»
		if (full && s.usual && s.usual.expense > 0) {
			const diff = Math.round(((s.expense - s.usual.expense) / s.usual.expense) * 100);
			spent +=
				Math.abs(diff) < 5
					? ` · як зазвичай`
					: ` · на ${Math.abs(diff)}% ${diff > 0 ? 'більше' : 'менше'}, ніж зазвичай (${money(s.usual.expense, code)})`;
		}
		lines.push(spent);
		// без доходов «залишок −342 ₴» только пугает — это просто расходы
		if (s.income > 0)
			lines.push(
				`💰 Залишок: <b>${signedMoney(s.net, code)}</b>${s.rate !== null && s.rate > 0 ? ` · ${s.rate}% доходу` : ''}`
			);
		if (s.toSavings) lines.push(`🐷 Відкладено: <b>${money(s.toSavings, code)}</b>`);

		if (s.categories.length) {
			lines.push('', '<b>Куди пішли гроші</b>');
			for (const c of s.categories.slice(0, 8))
				lines.push(
					`${named(c)} — ${money(c.amount, code)} · ${c.share}%${full ? change(c.change) : ''}`
				);
			if (s.categories.length > 8) lines.push(`…і ще ${s.categories.length - 8}`);
		}

		if (s.food.total)
			lines.push(
				'',
				`🥗 На їжу: ${money(s.food.total, code)}${s.food.groceries && s.food.eatingOut ? ` — продукти ${money(s.food.groceries, code)}, кафе ${money(s.food.eatingOut, code)}` : ''}`
			);

		if (s.biggest.length) {
			lines.push('', '🧾 <b>Найбільші витрати</b>');
			for (const b of s.biggest)
				lines.push(
					`${money(b.amount, code)} · ${named(b)}${b.note ? ` · ${esc(b.note)}` : ''} · ${weekdayShort(b.day)}`
				);
		}
		if (s.topDay)
			lines.push(
				`📆 Найдорожчий день — ${weekdayName(s.topDay.day)}, ${money(s.topDay.amount, code)}`
			);
		if (s.uncategorized)
			lines.push(
				`❓ Без категорії ${money(s.uncategorized, code)} — розклади, щоб звіти були точнішими.`
			);
	}

	if (a) lines.push('', goalLine(a), ...monthStatus(a));
	return clip(lines.join('\n'));
}

// ── Итог месяца (1-го числа) ────────────────────────────────────────────

/** Хвост к итогам месяца key: выполнена ли цель и что делать в новом месяце. */
export function monthAdviceBlock(key: string, a: Advice): string {
	const code = a.currency;
	const lines = [''];
	const h = a.history.find((x) => x.key === key);
	if (h) lines.push(...verdictLines(h, code));
	const g = a.goal;
	lines.push(
		'',
		`💡 <b>На новий місяць</b> — ціль ${goalMoney(g)}${g.currency === code ? '' : ` (${money(g.amount, code)})`}. Відклади одразу, щойно прийде дохід: ${nz(g.amount)}`
	);
	return lines.join('\n');
}

export const monthReportTitle = (key: string) => `🗓 <b>Підсумки ${monthGen(key)}</b>`;
