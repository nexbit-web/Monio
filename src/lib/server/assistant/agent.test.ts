import { describe, expect, it, vi } from 'vitest';
import { NO_AI_TEXT, TOOLS, answer, cleanText, systemPrompt, type AgentInput } from './agent';
import type { Card } from './cards';
import type { Chat, ChatReply, ChatRequest } from './deepseek';

const input = (patch: Partial<AgentInput> = {}): AgentInput => ({
	question: 'Подведи итог декабря',
	month: '2026-12',
	page: '/reports',
	history: [],
	thisMonth: '2026-12',
	today: 'четверг, 31 декабря 2026 г.',
	currency: 'EUR',
	...patch
});

const summary: Card = {
	answer: {
		label: 'Сэкономлено в декабре',
		value: 17865,
		rows: [{ label: 'Доходы', value: '200 €' }],
		text: 'Запасная фраза.',
		basis: 'По 6 операциям'
	},
	facts: { saved: '178,65 €' }
};

const runner = (card: Card | null = summary) => vi.fn(async () => card);

/** ИИ по сценарию: каждый вызов — следующий ответ. */
function scripted(...replies: ChatReply[]) {
	const requests: ChatRequest[] = [];
	const chat: Chat = async (request) => {
		requests.push(structuredClone(request));
		const reply = replies.shift();
		if (!reply) throw new Error('лишний запрос к ИИ');
		return reply;
	};
	return { chat, requests };
}

const call = (name: string, args: unknown, id = `id_${name}`) => ({
	id,
	type: 'function' as const,
	function: { name, arguments: JSON.stringify(args) }
});

const deps = (patch: Partial<Parameters<typeof answer>[1]> = {}) => ({
	run: runner(),
	chat: null,
	userId: 'hash',
	signal: new AbortController().signal,
	...patch
});

describe('готовый вопрос', () => {
	it('без ИИ — карточка с сервера, запасная фраза и следующие вопросы из макета', async () => {
		const run = runner();
		const a = await answer(input(), deps({ run }));
		expect(run).toHaveBeenCalledWith('month_summary', { month: '2026-12' });
		expect(a.value).toBe(17865);
		expect(a.text).toBe('Запасная фраза.');
		expect(a.followups).toEqual(['Покажи траты по дням', 'Сколько ещё можно потратить?']);
	});

	it('итог другого месяца понимает из текста', async () => {
		const run = runner();
		await answer(input({ question: 'подведи итог ноября' }), deps({ run }));
		expect(run).toHaveBeenCalledWith('month_summary', { month: '2026-11' });
	});

	it('с ИИ — один запрос: числа уже посчитаны, ИИ пишет только фразу', async () => {
		const { chat, requests } = scripted({
			content: null,
			toolCalls: [call('answer', { text: 'Спокойный **месяц**.', followups: ['а?', 'б?'] })]
		});
		const a = await answer(input({ preset: 'summary' }), deps({ chat }));
		expect(requests).toHaveLength(1);
		expect(requests[0].tool_choice).toEqual({ type: 'function', function: { name: 'answer' } });
		// результат подсчёта ИИ видит как ответ инструмента
		const tool = requests[0].messages.find((m) => m.role === 'tool');
		expect(tool?.content).toBe(JSON.stringify({ saved: '178,65 €' }));
		expect(a.text).toBe('Спокойный месяц.');
		expect(a.value).toBe(17865);
		// следующие вопросы у готовых — всегда готовые: на них ответ есть и без ИИ
		expect(a.followups).toEqual(['Покажи траты по дням', 'Сколько ещё можно потратить?']);
	});

	it('ИИ не ответил — всё равно ответ, с запасной фразой', async () => {
		const chat: Chat = async () => {
			throw new Error('402 Insufficient Balance');
		};
		const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
		const a = await answer(input({ preset: 'summary' }), deps({ chat }));
		spy.mockRestore();
		expect(a.text).toBe('Запасная фраза.');
		expect(a.value).toBe(17865);
	});

	it('пустой месяц — ИИ не тревожим', async () => {
		const chat = vi.fn<Chat>();
		const a = await answer(
			input({ preset: 'summary' }),
			deps({ chat, run: runner({ answer: { text: 'В декабре пока пусто.' }, facts: {} }) })
		);
		expect(chat).not.toHaveBeenCalled();
		expect(a.text).toBe('В декабре пока пусто.');
	});
});

describe('свободный вопрос', () => {
	it('без ИИ — честно говорим и предлагаем готовые', async () => {
		const a = await answer(input({ question: 'Сколько я трачу на кофе?' }), deps());
		expect(a.text).toBe(NO_AI_TEXT);
		expect(a.followups).toEqual(['Подведи итог декабря', 'Отчёт за прошлую неделю']);
	});

	it('ИИ зовёт подсчёт, потом отвечает; карточка — с сервера', async () => {
		const run = runner();
		const { chat, requests } = scripted(
			{ content: null, toolCalls: [call('find_transactions', { text: 'кофе' })] },
			{
				content: null,
				toolCalls: [
					call('answer', {
						text: 'Кофе — почти каждый день.',
						followups: ['А в ноябре?', 'А кафе?']
					})
				]
			}
		);
		const a = await answer(input({ question: 'Сколько я трачу на кофе?' }), deps({ run, chat }));
		expect(run).toHaveBeenCalledWith('find_transactions', { text: 'кофе' });
		expect(requests[0].tool_choice).toBe('required');
		expect(requests[0].tools.map((t) => t.function.name)).toEqual([
			...TOOLS.map((t) => t.function.name),
			'answer'
		]);
		// на каждый вызов — ответ инструмента с тем же id
		expect(requests[1].messages.at(-1)).toMatchObject({
			role: 'tool',
			tool_call_id: 'id_find_transactions'
		});
		expect(a).toMatchObject({
			label: 'Сэкономлено в декабре',
			value: 17865,
			text: 'Кофе — почти каждый день.',
			followups: ['А в ноябре?', 'А кафе?']
		});
	});

	it('answer вместе с подсчётом — рано: ждём данные', async () => {
		const { chat, requests } = scripted(
			{
				content: null,
				toolCalls: [call('month_summary', {}), call('answer', { text: 'наугад', followups: [] })]
			},
			{ content: null, toolCalls: [call('answer', { text: 'По данным.', followups: [] })] }
		);
		const a = await answer(input({ question: 'Как дела с деньгами?' }), deps({ chat }));
		expect(requests).toHaveLength(2);
		expect(requests[1].messages.filter((m) => m.role === 'tool')).toHaveLength(2);
		expect(a.text).toBe('По данным.');
		// своих вопросов ИИ не дал — добираем готовыми
		expect(a.followups).toEqual(['Подведи итог декабря', 'Отчёт за прошлую неделю']);
	});

	it('без данных — просто фраза (например, вопрос не о деньгах)', async () => {
		const { chat } = scripted({
			content: null,
			toolCalls: [call('answer', { text: 'Я помогаю только с деньгами.', followups: ['x', 'y'] })]
		});
		const a = await answer(input({ question: 'Какая погода?' }), deps({ chat }));
		expect(a.value).toBeUndefined();
		expect(a.text).toBe('Я помогаю только с деньгами.');
	});

	it('сбой ИИ — ошибка: в чате «Не получилось ответить»', async () => {
		const chat: Chat = async () => {
			throw new Error('503');
		};
		await expect(answer(input({ question: 'Что-то новое?' }), deps({ chat }))).rejects.toThrow();
	});

	it('не больше четырёх запросов: в последнем ИИ обязан ответить', async () => {
		const loop = { content: null, toolCalls: [call('month_summary', {})] };
		const { chat, requests } = scripted(loop, loop, loop, {
			content: null,
			toolCalls: [call('answer', { text: 'Итог.', followups: [] })]
		});
		await answer(input({ question: 'Подробно про всё' }), deps({ chat }));
		expect(requests).toHaveLength(4);
		expect(requests[3].tool_choice).toEqual({ type: 'function', function: { name: 'answer' } });
	});
});

describe('что видит ИИ', () => {
	it('в подсказке — дата, месяц, валюта и страница; без имени и почты', () => {
		const prompt = systemPrompt(input());
		expect(prompt).toContain('31 декабря 2026');
		expect(prompt).toContain('2026-12');
		expect(prompt).toContain('EUR');
		expect(prompt).toContain('«Аналитика»');
	});

	it('история разговора уходит парами', async () => {
		const { chat, requests } = scripted({
			content: null,
			toolCalls: [call('answer', { text: 'Ок.', followups: [] })]
		});
		await answer(
			input({
				question: 'А в ноябре?',
				history: [{ q: 'Итог декабря', a: 'Сэкономлено 178,65.' }]
			}),
			deps({ chat })
		);
		expect(requests[0].messages.slice(1).map((m) => [m.role, m.content])).toEqual([
			['user', 'Итог декабря'],
			['assistant', 'Сэкономлено 178,65.'],
			['user', 'А в ноябре?']
		]);
	});

	it('текст — без разметки и не длиннее предела', () => {
		expect(cleanText('**Жирно** и `код`')).toBe('Жирно и код');
		expect(cleanText(42)).toBe('');
		expect(cleanText(`${'а'.repeat(300)}. ${'б'.repeat(300)}`, 400)).toBe(`${'а'.repeat(300)}.`);
	});
});

describe('шаги «Как посчитано»', () => {
	it('готовый вопрос без ИИ — один подсчёт, без шага ИИ', async () => {
		const a = await answer(input(), deps());
		expect(a.steps).toEqual([{ kind: 'summary', title: 'Итоги месяца', detail: 'Декабрь 2026' }]);
	});

	it('фразу написал ИИ — так и сказано последним шагом', async () => {
		const { chat } = scripted({
			content: null,
			toolCalls: [call('answer', { text: 'Спокойный месяц.', followups: [] })]
		});
		const a = await answer(input({ preset: 'summary' }), deps({ chat }));
		expect(a.steps?.map((s) => s.kind)).toEqual(['summary', 'ai']);
	});

	it('свободный вопрос — каждый подсчёт по разу, потом ИИ', async () => {
		const { chat } = scripted(
			{
				content: null,
				toolCalls: [
					call('find_transactions', { text: 'кофе' }, 'a'),
					call('find_transactions', { text: 'кофе' }, 'b')
				]
			},
			{ content: null, toolCalls: [call('answer', { text: 'Кофе — 12 €.', followups: [] })] }
		);
		const a = await answer(input({ question: 'Сколько ушло на кофе?' }), deps({ chat }));
		expect(a.steps).toEqual([
			{ kind: 'search', title: 'Поиск «кофе»', detail: 'за всё время' },
			{ kind: 'ai', title: 'Фразу написал ИИ' }
		]);
	});
});

describe('отчёт за период', () => {
	it('кнопка «Отчёт за прошлую неделю» — считаем сами, без ИИ', async () => {
		const run = runner();
		const a = await answer(
			input({ question: 'Отчёт за прошлую неделю', preset: 'report' }),
			deps({ run })
		);
		expect(run).toHaveBeenCalledWith('period_report', { period: 'last_week' });
		expect(a.followups).toEqual(['Отчёт за прошлый месяц', 'На что ушло больше всего?']);
		expect(a.steps).toEqual([
			{ kind: 'report', title: 'Отчёт за период', detail: 'прошлая неделя' }
		]);
	});

	it('набранная просьба с понятным периодом — тоже без ИИ', async () => {
		const run = runner();
		const a = await answer(input({ question: 'Сделай сводку за ноябрь' }), deps({ run }));
		expect(run).toHaveBeenCalledWith('period_report', { period: 'month', month: '2026-11' });
		expect(a.followups).toEqual(['Отчёт за прошлую неделю', 'Покажи траты по дням']);
	});

	it('ИИ может сам позвать отчёт за свои даты', () => {
		const spec = TOOLS.find((t) => t.function.name === 'period_report');
		expect(spec?.function.parameters).toMatchObject({ required: ['period'] });
		expect(systemPrompt(input())).toContain('period_report');
	});
});

describe('язык ответа', () => {
	it('ИИ отвечает на языке человека, а не только по-русски', () => {
		const prompt = systemPrompt(input());
		expect(prompt).toContain('на том языке, на котором человек пишет');
		expect(prompt).not.toContain('text: по-русски');
	});
});
