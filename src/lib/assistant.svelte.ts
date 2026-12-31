/**
 * Помощник в браузере: открыт ли чат, разговор и отправка вопросов.
 * Один на всё приложение (контекст из +layout) — при переходах между
 * страницами и после закрытия разговор сохраняется, а на время вкладки —
 * и после перезагрузки (sessionStorage).
 */
import { getContext, onMount, setContext } from 'svelte';
import { FAILED, MAX_HISTORY, MAX_QUESTION, type Answer, type Preset } from './assistant.ts';

export type Question = { text: string; preset?: Preset; month?: string };

export type Message =
	| { id: number; kind: 'question'; text: string }
	| { id: number; kind: 'answer'; answer: Answer }
	| { id: number; kind: 'error'; text: string; question: Question }
	| { id: number; kind: 'stopped' };

/** Сообщение без номера — номер даёт сам разговор. */
type Draft<T> = T extends unknown ? Omit<T, 'id'> : never;

/** Где сейчас человек: страница и месяц на ней — порядок вопросов и «итог декабря». */
export type AssistantContext = () => { path: string; month: string };

const KEY = Symbol('assistant');
const STORE = 'fintrack:assistant';
const WIDTH_STORE = 'fintrack:assistant-width';

/**
 * Ширина чата рядом со страницей, px: человек тянет его за левый край.
 * Не уже 340 (иначе тесно графикам) и не шире 560, но и не больше 45 %
 * окна — странице слева должно остаться место.
 */
export const ASSISTANT_WIDTH = { min: 340, base: 380, max: 560 } as const;

export function clampWidth(px: number, viewport: number): number {
	const max = Math.max(ASSISTANT_WIDTH.min, Math.min(ASSISTANT_WIDTH.max, viewport * 0.45));
	return Math.round(Math.min(Math.max(px, ASSISTANT_WIDTH.min), max));
}
/** Пока ждём ответ — что происходит; меняется, если ответ задерживается. */
const STATUS: [number, string][] = [
	[0, 'Смотрю операции'],
	[2500, 'Считаю'],
	[7000, 'Пишу ответ']
];

export class Assistant {
	open = $state(false);
	messages = $state<Message[]>([]);
	busy = $state(false);
	status = $state('');
	/** ширина, которую выбрал человек (до ограничения окном) */
	width = $state<number>(ASSISTANT_WIDTH.base);
	/** тянут за край — ширина меняется без анимации */
	resizing = $state(false);

	#where: AssistantContext;
	#next = 1;
	#controller: AbortController | null = null;
	#timers: ReturnType<typeof setTimeout>[] = [];

	constructor(where: AssistantContext) {
		this.#where = where;
	}

	toggle() {
		this.open = !this.open;
	}

	close() {
		this.open = false;
	}

	/** Новый разговор: прошлый забываем, идущий ответ останавливаем. */
	reset() {
		this.#controller?.abort();
		this.messages = [];
	}

	stop() {
		if (!this.busy) return;
		this.#controller?.abort();
	}

	/** Повторить вопрос, на который не получилось ответить. */
	retry(id: number) {
		const failed = this.messages.find((m) => m.id === id);
		if (failed?.kind !== 'error' || this.busy) return;
		this.messages = this.messages.filter((m) => m.id !== id);
		void this.#send(failed.question);
	}

	ask(question: Question) {
		const text = question.text.trim().slice(0, MAX_QUESTION);
		if (!text || this.busy) return;
		this.#push({ kind: 'question', text });
		void this.#send({ ...question, text });
	}

	/** Прошлые пары «вопрос — ответ» коротким текстом: ИИ поймёт «а в ноябре?». */
	#history(): { q: string; a: string }[] {
		const out: { q: string; a: string }[] = [];
		let q: string | null = null;
		for (const m of this.messages) {
			if (m.kind === 'question') q = m.text;
			else if (m.kind === 'answer' && q) {
				const a = m.answer;
				const head = a.label && a.value !== undefined ? `${a.label}: ${a.value / 100}. ` : '';
				out.push({ q, a: `${head}${a.text}`.slice(0, 600) });
				q = null;
			}
		}
		return out.slice(-MAX_HISTORY);
	}

	async #send(question: Question) {
		const where = this.#where();
		// история — без последнего вопроса: он уходит отдельно
		const history = this.#history();
		const controller = new AbortController();
		this.#controller = controller;
		this.busy = true;
		this.#startStatus();
		try {
			const res = await fetch('/api/assistant', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					question: question.text,
					preset: question.preset,
					month: question.month ?? where.month,
					page: where.path,
					history
				}),
				signal: controller.signal
			});
			const body = (await res.json().catch(() => null)) as {
				answer?: Answer;
				message?: string;
			} | null;
			if (!res.ok || !body?.answer) {
				this.#push({ kind: 'error', text: body?.message ?? FAILED, question });
				return;
			}
			this.#push({ kind: 'answer', answer: body.answer });
		} catch (err) {
			if (controller.signal.aborted) {
				// «Новый разговор» тоже останавливает ответ — тогда сообщать не о чем
				if (this.messages.length) this.#push({ kind: 'stopped' });
			} else {
				console.error('[assistant]', err);
				this.#push({ kind: 'error', text: FAILED, question });
			}
		} finally {
			if (this.#controller === controller) {
				this.#controller = null;
				this.busy = false;
				this.#stopStatus();
			}
		}
	}

	#push(message: Draft<Message>) {
		this.messages = [...this.messages, { ...message, id: this.#next++ } as Message];
	}

	#startStatus() {
		this.#stopStatus();
		for (const [delay, text] of STATUS)
			this.#timers.push(setTimeout(() => (this.status = text), delay));
		this.status = STATUS[0][1];
	}

	#stopStatus() {
		for (const t of this.#timers) clearTimeout(t);
		this.#timers = [];
		this.status = '';
	}

	/** Ширина запоминается насовсем — в этом браузере. */
	saveWidth() {
		try {
			if (this.width === ASSISTANT_WIDTH.base) localStorage.removeItem(WIDTH_STORE);
			else localStorage.setItem(WIDTH_STORE, String(this.width));
		} catch {
			// хранилище запрещено — ширина живёт до перезагрузки
		}
	}

	/** Разговор на время вкладки: после перезагрузки страницы он на месте. */
	restore() {
		try {
			const width = Number(localStorage.getItem(WIDTH_STORE));
			if (width >= ASSISTANT_WIDTH.min && width <= ASSISTANT_WIDTH.max) this.width = width;
		} catch {
			// ширина по умолчанию
		}
		try {
			const saved = JSON.parse(sessionStorage.getItem(STORE) ?? 'null') as {
				messages?: Message[];
			} | null;
			if (!Array.isArray(saved?.messages)) return;
			// ошибки и «остановлено» не храним — только вопросы и ответы
			this.messages = saved.messages.filter((m) => m.kind === 'question' || m.kind === 'answer');
			this.#next = Math.max(0, ...this.messages.map((m) => m.id)) + 1;
		} catch {
			sessionStorage.removeItem(STORE);
		}
	}

	persist() {
		try {
			const messages = this.messages.filter((m) => m.kind === 'question' || m.kind === 'answer');
			if (messages.length) sessionStorage.setItem(STORE, JSON.stringify({ messages }));
			else sessionStorage.removeItem(STORE);
		} catch {
			// хранилище переполнено или запрещено — разговор живёт до перезагрузки
		}
	}
}

export function provideAssistant(where: AssistantContext): Assistant {
	const assistant = new Assistant(where);
	onMount(() => assistant.restore());
	$effect(() => {
		void assistant.messages;
		assistant.persist();
	});
	return setContext(KEY, assistant);
}

export function useAssistant(): Assistant {
	return getContext<Assistant>(KEY);
}
