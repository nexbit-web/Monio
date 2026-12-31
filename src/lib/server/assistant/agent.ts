/**
 * Как Помощник отвечает. Без базы, сети и env: подсчёты (run) и ИИ (chat)
 * передают снаружи — так это проверяется тестами.
 *
 * Готовый вопрос: сервер сам считает нужную карточку, ИИ только пишет фразу
 * (один запрос). Не ответил ИИ — остаётся запасная фраза, ответ всё равно есть.
 *
 * Просьба об отчёте с понятным периодом («Отчёт за прошлую неделю», «сводка
 * за ноябрь») — так же, как готовый вопрос: работает и без ИИ.
 *
 * Свободный вопрос: ИИ выбирает подсчёты (инструменты), сервер их выполняет и
 * отдаёт числа словами, ИИ заканчивает вызовом answer — фраза и два вопроса.
 * Карточку показываем по последнему подсчёту: числа в ней — с сервера.
 *
 * Язык фразы — язык человека: на чём пишет или о чём попросил. Карточка
 * (подписи, суммы) остаётся по-русски, как весь сайт.
 */
import {
	AI_STEP,
	NEXT,
	PRESET_REPORT,
	matchPreset,
	pagePresets,
	presetText,
	stepFor,
	type Answer,
	type Preset,
	type Step
} from '../../assistant.ts';
import { PERIODS, matchReport, type PeriodArgs } from '../../report-period.ts';
import type { Card } from './cards.ts';
import type { Chat, ChatMessage, ToolCall, ToolSpec } from './deepseek.ts';

export type ToolName =
	| 'month_summary'
	| 'spending_by_day'
	| 'top_categories'
	| 'spend_left'
	| 'find_transactions'
	| 'period_report';

/** Выполнить подсчёт; null — такого инструмента нет. */
export type RunTool = (name: string, args: Record<string, unknown>) => Promise<Card | null>;

export const PRESET_TOOL: Record<Preset, ToolName> = {
	summary: 'month_summary',
	days: 'spending_by_day',
	top: 'top_categories',
	left: 'spend_left',
	report: 'period_report'
};

const MONTH = {
	type: 'string',
	description: 'Месяц в формате YYYY-MM. Не указан — текущий.'
};

export const TOOLS: ToolSpec[] = [
	{
		type: 'function',
		function: {
			name: 'month_summary',
			description:
				'Итог месяца: доходы, расходы, сколько сэкономлено и какой это процент дохода, главные категории трат, итоги прошлого месяца для сравнения.',
			parameters: { type: 'object', properties: { month: MONTH } }
		}
	},
	{
		type: 'function',
		function: {
			name: 'spending_by_day',
			description:
				'Расходы по дням за последние до десяти дней месяца: самый дорогой день и что в него купили, дни без трат, сколько покупок за месяц.',
			parameters: { type: 'object', properties: { month: MONTH } }
		}
	},
	{
		type: 'function',
		function: {
			name: 'top_categories',
			description:
				'Категории за месяц по сумме: на что ушло больше всего денег (EXPENSE) или откуда пришли доходы (INCOME), с долей каждой.',
			parameters: {
				type: 'object',
				properties: {
					month: MONTH,
					kind: { type: 'string', enum: ['EXPENSE', 'INCOME'], description: 'По умолчанию EXPENSE' }
				}
			}
		}
	},
	{
		type: 'function',
		function: {
			name: 'spend_left',
			description:
				'Сколько ещё можно потратить до конца текущего месяца и в день, чтобы выполнить цель накоплений; сколько уже отложено на цель.',
			parameters: { type: 'object', properties: {} }
		}
	},
	{
		type: 'function',
		function: {
			name: 'period_report',
			description:
				'Отчёт за любой период: сегодня, вчера, эта или прошлая неделя, месяц, квартал, год, последние N дней или свои даты. Доходы, расходы, сколько сэкономлено, сравнение с таким же периодом раньше, траты по дням (длинный период — по месяцам), главные категории, самая крупная трата. Для просьб «сделай отчёт», «итоги недели», «сколько ушло за 14 дней».',
			parameters: {
				type: 'object',
				properties: {
					period: {
						type: 'string',
						enum: [...PERIODS],
						description:
							'month — нужен month; last_days — нужен days; custom — нужны from и to. Неделя — с понедельника, текущий период — до сегодня.'
					},
					days: {
						type: 'integer',
						description: 'Для last_days: сколько последних дней, включая сегодня (1–366)'
					},
					month: { type: 'string', description: 'Для month: YYYY-MM' },
					from: { type: 'string', description: 'Для custom: первый день, YYYY-MM-DD' },
					to: {
						type: 'string',
						description: 'Для custom: последний день, YYYY-MM-DD, включительно'
					}
				},
				required: ['period']
			}
		}
	},
	{
		type: 'function',
		function: {
			name: 'find_transactions',
			description:
				'Найти доходы и расходы по слову в комментарии или в названии категории (например «кофе», «Lidl», «такси»): сколько их, на какую сумму, последние операции.',
			parameters: {
				type: 'object',
				properties: {
					text: { type: 'string', description: 'Одно слово или короткая фраза для поиска' },
					month: {
						type: 'string',
						description: 'Месяц YYYY-MM; не указан — за всё время'
					}
				},
				required: ['text']
			}
		}
	}
];

const ANSWER: ToolSpec = {
	type: 'function',
	function: {
		name: 'answer',
		description: 'Закончить ответ: одна фраза для человека и два следующих вопроса.',
		parameters: {
			type: 'object',
			properties: {
				text: {
					type: 'string',
					description: 'Одна-две короткие фразы на языке человека, неформально, без markdown'
				},
				followups: {
					type: 'array',
					items: { type: 'string' },
					description: 'Ровно два коротких следующих вопроса от лица человека, на том же языке'
				}
			},
			required: ['text', 'followups']
		}
	}
};

const answerChoice = { type: 'function' as const, function: { name: 'answer' } };

export type AgentInput = {
	question: string;
	preset?: Preset;
	/** месяц со страницы — уже проверен: не позже текущего */
	month: string;
	page: string;
	history: { q: string; a: string }[];
	thisMonth: string;
	/** «четверг, 31 декабря 2026» */
	today: string;
	currency: string;
};

export type AgentDeps = {
	run: RunTool;
	/** null — ИИ не подключён: только готовые вопросы */
	chat: Chat | null;
	userId: string;
	signal: AbortSignal;
};

const PAGE_TITLES: Record<string, string> = {
	'/': 'Обзор',
	'/transactions': 'Операции',
	'/categories': 'Категории',
	'/accounts': 'Счета',
	'/reports': 'Аналитика',
	'/advisor': 'Наставник'
};

/** Свободный вопрос без ИИ — честно говорим и предлагаем готовые. */
export const NO_AI_TEXT =
	'Свободные вопросы заработают, когда подключим ИИ. Пока выбери один из готовых.';

export function systemPrompt(input: AgentInput): string {
	const page =
		PAGE_TITLES[
			Object.keys(PAGE_TITLES).find(
				(p) => p !== '/' && (input.page === p || input.page.startsWith(`${p}/`))
			) ?? '/'
		];
	return [
		'Ты — Помощник в FinTrack, приложении для учёта личных доходов и расходов. Отвечаешь на вопросы человека о его деньгах.',
		`Сегодня ${input.today}. Текущий месяц — ${input.thisMonth}. Валюта учёта — ${input.currency}. Человек сейчас на странице «${page}».`,
		'',
		'Правила:',
		'- Числа бери только из результатов инструментов. Сам ничего не считай и не придумывай. Нужного числа нет — вызови инструмент или честно скажи, что этого не знаешь.',
		'- Сначала вызови нужные инструменты, потом обязательно закончи вызовом answer.',
		'- Просят отчёт, итоги или сводку за период (неделя, месяц, квартал, год, N дней, свои даты) — вызови period_report.',
		'- Язык: отвечай на том языке, на котором человек пишет тебе сам, или на том, о котором попросил (английский, китайский — любой). Готовые вопросы-кнопки и данные инструментов всегда по-русски: язык по ним не определяй. Отвечаешь не по-русски — переведи названия категорий и комментарии. Человек сам ничего не писал и не просил — пиши по-русски.',
		'- text: неформально, по-русски — на «ты», одна-две короткие фразы, до 220 символов. Без markdown, списков и эмодзи.',
		'- Главное число уже показано крупно над фразой — не повторяй его, а добавь смысл: что выделяется, с чем сравнить, что заметно.',
		'- Суммы бери из данных как есть, со знаком валюты, например «21,35 €»; на другом языке число можно записать по его правилам.',
		'- В языках с родом (русский, украинский и другие) не пиши о человеке глаголами в прошедшем времени с родом («потратил», «сохранила»). Пиши нейтрально: «ушло», «удалось сохранить», «трат не было».',
		'- followups: два коротких вопроса (до 40 символов) от лица человека, на том же языке, что text, — такие, на которые можно ответить по его учёту.',
		'- Вопрос не о деньгах человека — вежливо откажи одной фразой и предложи спросить о тратах.'
	].join('\n');
}

/** Текст для человека: обычный, без разметки, не длиннее max. */
export function cleanText(value: unknown, max = 400): string {
	if (typeof value !== 'string') return '';
	let text = value
		.replace(/[*_`#]+/g, '')
		.replace(/\s+/g, ' ')
		.trim();
	if (text.length > max) {
		const cut = text.slice(0, max);
		const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('.'));
		text = end > max / 3 ? cut.slice(0, end + 1) : `${cut.trimEnd()}…`;
	}
	return text;
}

function cleanFollowups(value: unknown, question: string): string[] {
	if (!Array.isArray(value)) return [];
	const seen = new Set([question.trim().toLowerCase()]);
	const out: string[] = [];
	for (const item of value) {
		const text = cleanText(item, 60);
		if (!text || seen.has(text.toLowerCase())) continue;
		seen.add(text.toLowerCase());
		out.push(text);
		if (out.length === 2) break;
	}
	return out;
}

function parseArgs(call: ToolCall): Record<string, unknown> {
	try {
		const args = JSON.parse(call.function.arguments || '{}');
		return args && typeof args === 'object' && !Array.isArray(args) ? args : {};
	} catch {
		return {};
	}
}

function baseMessages(input: AgentInput): ChatMessage[] {
	const messages: ChatMessage[] = [{ role: 'system', content: systemPrompt(input) }];
	for (const h of input.history) {
		messages.push({ role: 'user', content: h.q }, { role: 'assistant', content: h.a });
	}
	messages.push({ role: 'user', content: input.question });
	return messages;
}

export async function answer(input: AgentInput, deps: AgentDeps): Promise<Answer> {
	// итог — за месяц из вопроса («итог ноября»), остальное — за месяц со страницы
	const matched = input.preset
		? { preset: input.preset, month: input.month }
		: matchPreset(input.question, input.thisMonth);
	if (matched?.preset === 'report') return reportAnswer(input, deps, PRESET_REPORT);
	if (matched) {
		const { preset } = matched;
		const month = preset === 'summary' ? matched.month : input.month;
		const args: Record<string, unknown> =
			preset === 'left' ? {} : preset === 'top' ? { month, kind: 'EXPENSE' } : { month };
		return presetAnswer(
			input,
			deps,
			PRESET_TOOL[preset],
			args,
			NEXT[preset].map((p) => presetText(p, month))
		);
	}

	// «отчёт за прошлую неделю», «сводка за ноябрь» — считаем сами, без ИИ
	const report = matchReport(input.question, input.thisMonth);
	if (report) return reportAnswer(input, deps, report);

	if (!deps.chat)
		return {
			text: NO_AI_TEXT,
			followups: pagePresets(input.page)
				.slice(0, 2)
				.map((p) => presetText(p, input.month))
		};
	return freeAnswer(input, deps, deps.chat);
}

/** Следующие вопросы после отчёта: после недели — месяц, после месяца — неделя. */
export function reportFollowups(args: PeriodArgs): string[] {
	const kind = args.period;
	if (kind === 'this_month' || kind === 'last_month' || kind === 'month')
		return ['Отчёт за прошлую неделю', 'Покажи траты по дням'];
	if (kind === 'this_week' || kind === 'last_week' || kind === 'today' || kind === 'yesterday')
		return ['Отчёт за прошлый месяц', 'На что ушло больше всего?'];
	return ['Отчёт за этот месяц', 'На что ушло больше всего?'];
}

function reportAnswer(input: AgentInput, deps: AgentDeps, args: PeriodArgs): Promise<Answer> {
	return presetAnswer(
		input,
		deps,
		'period_report',
		args as Record<string, unknown>,
		reportFollowups(args)
	);
}

/** Подсчёт выбран без ИИ (готовый вопрос или отчёт): ИИ, если есть, пишет только фразу. */
async function presetAnswer(
	input: AgentInput,
	deps: AgentDeps,
	tool: ToolName,
	args: Record<string, unknown>,
	followups: string[]
): Promise<Answer> {
	const card = await deps.run(tool, args);
	if (!card) throw new Error(`Нет инструмента ${tool}`);
	const steps = [stepFor(tool, args, input.thisMonth)].filter((s): s is Step => s !== null);

	// пустой месяц — запасной фразы достаточно, ИИ не тревожим
	if (!deps.chat || card.answer.value === undefined) return { ...card.answer, followups, steps };

	try {
		const messages = baseMessages(input);
		messages.push(
			{
				role: 'assistant',
				content: '',
				tool_calls: [
					{
						id: 'call_0',
						type: 'function',
						function: { name: tool, arguments: JSON.stringify(args) }
					}
				]
			},
			{ role: 'tool', tool_call_id: 'call_0', content: JSON.stringify(card.facts) }
		);
		const reply = await deps.chat(
			{ messages, tools: [...TOOLS, ANSWER], tool_choice: answerChoice, userId: deps.userId },
			deps.signal
		);
		const call = reply.toolCalls.find((c) => c.function.name === 'answer');
		const text = cleanText(call ? parseArgs(call).text : reply.content);
		if (!text) return { ...card.answer, followups, steps };
		return { ...card.answer, text, followups, steps: [...steps, AI_STEP] };
	} catch (err) {
		if (deps.signal.aborted) throw err;
		// ИИ не ответил — числа уже есть, отвечаем запасной фразой
		console.error('[assistant] фраза для готового вопроса:', err);
		return { ...card.answer, followups, steps };
	}
}

/** Сколько раз ИИ может позвать подсчёты, прежде чем обязан ответить. */
const ROUNDS = 4;

async function freeAnswer(input: AgentInput, deps: AgentDeps, chat: Chat): Promise<Answer> {
	const messages = baseMessages(input);
	let shown: Card | null = null;
	let text = '';
	let followups: string[] = [];
	/** сделанные подсчёты по порядку, без повторов — для «Как посчитано» */
	const steps: Step[] = [];
	const addStep = (step: Step | null) => {
		if (step && !steps.some((s) => s.title === step.title && s.detail === step.detail))
			steps.push(step);
	};

	for (let round = 0; round < ROUNDS; round++) {
		const reply = await chat(
			{
				messages,
				tools: [...TOOLS, ANSWER],
				tool_choice: round === ROUNDS - 1 ? answerChoice : 'required',
				userId: deps.userId
			},
			deps.signal
		);

		if (!reply.toolCalls.length) {
			text = cleanText(reply.content);
			break;
		}
		messages.push({ role: 'assistant', content: reply.content ?? '', tool_calls: reply.toolCalls });

		const data = reply.toolCalls.filter((c) => c.function.name !== 'answer');
		if (!data.length) {
			const args = parseArgs(reply.toolCalls[0]);
			text = cleanText(args.text);
			followups = cleanFollowups(args.followups, input.question);
			break;
		}

		// на каждый вызов — свой ответ, иначе API откажет
		for (const call of reply.toolCalls) {
			if (call.function.name === 'answer') {
				messages.push({
					role: 'tool',
					tool_call_id: call.id,
					content: JSON.stringify({ error: 'Сначала дождись данных, потом ответь' })
				});
				continue;
			}
			const args = parseArgs(call);
			const card = await deps.run(call.function.name, args);
			if (card) addStep(stepFor(call.function.name, args, input.thisMonth));
			if (
				card?.answer.value !== undefined ||
				card?.answer.rows ||
				card?.answer.visual ||
				card?.answer.shares
			)
				shown = card;
			messages.push({
				role: 'tool',
				tool_call_id: call.id,
				content: JSON.stringify(card ? card.facts : { error: 'Такого инструмента нет' })
			});
		}
	}

	// фраза от ИИ — так и пишем в шагах; нет — запасная из подсчёта
	if (text) steps.push(AI_STEP);
	else text = shown?.answer.text ?? '';
	if (!text) throw new Error('ИИ не дал ответа');
	if (followups.length < 2) {
		const extra = pagePresets(input.page)
			.map((p) => presetText(p, input.month))
			.filter((q) => !followups.includes(q) && q !== input.question);
		followups = [...followups, ...extra].slice(0, 2);
	}
	return { ...(shown?.answer ?? {}), text, followups, ...(steps.length ? { steps } : {}) };
}
