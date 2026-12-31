/**
 * Голосовой ввод в чат Помощника — встроенное распознавание речи браузера
 * (Web Speech API). Есть в Chrome, Edge и Safari; в Firefox его нет, и
 * кнопку микрофона там не показываем.
 *
 * Речь распознаёт сам браузер (Chrome — серверами Google). К нам на сервер
 * и в ИИ уходит только готовый текст — и только когда человек нажмёт
 * «Отправить»: продиктованное сначала появляется в поле, его можно поправить.
 */
import { MAX_QUESTION } from './assistant.ts';

type Alternative = { transcript: string };
type Result = ArrayLike<Alternative> & { isFinal: boolean };
type ResultEvent = { results: ArrayLike<Result> };

type Recognition = {
	lang: string;
	continuous: boolean;
	interimResults: boolean;
	maxAlternatives: number;
	start(): void;
	stop(): void;
	abort(): void;
	onresult: ((event: ResultEvent) => void) | null;
	onerror: ((event: { error: string }) => void) | null;
	onend: (() => void) | null;
};

function recognitionClass(): (new () => Recognition) | null {
	if (typeof window === 'undefined') return null;
	const w = window as unknown as Record<string, unknown>;
	return (w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null) as
		(new () => Recognition) | null;
}

/** Ошибки распознавания — понятным текстом. aborted — мы сами остановили, молчим. */
const ERRORS: Record<string, string> = {
	'not-allowed': 'Нет доступа к микрофону — разреши его в настройках браузера',
	'service-not-allowed': 'Нет доступа к микрофону — разреши его в настройках браузера',
	'no-speech': 'Ничего не слышно — попробуй ещё раз',
	'audio-capture': 'Микрофон не найден',
	network: 'Распознавание речи сейчас недоступно',
	'language-not-supported': 'Браузер не распознаёт русскую речь'
};

/**
 * Текст в поле: что было набрано до диктовки, плюс услышанное. Услышанное
 * без лишних пробелов, с большой буквы, если поле было пустым; не длиннее
 * вопроса (500).
 */
export function withSpeech(before: string, heard: string): string {
	const said = heard.replace(/\s+/g, ' ').trim();
	if (!said) return before;
	const head = before.replace(/\s+$/, '');
	const text = head ? `${head} ${said}` : said.charAt(0).toLocaleUpperCase('ru') + said.slice(1);
	return text.slice(0, MAX_QUESTION);
}

export class Dictation {
	/** браузер умеет распознавать речь — решаем в браузере, на сервере false */
	supported = $state(false);
	listening = $state(false);
	/** почему не получилось — показываем под полем */
	error = $state('');

	#rec: Recognition | null = null;

	/** Проверить поддержку — после загрузки страницы (onMount). */
	detect() {
		this.supported = recognitionClass() !== null;
	}

	/**
	 * Начать диктовку. before — текст в поле сейчас: услышанное допишется
	 * после него. ontext получает весь текст поля по мере распознавания.
	 */
	start(before: string, ontext: (text: string) => void, onend?: () => void) {
		const Ctor = recognitionClass();
		if (!Ctor || this.listening) return;
		this.error = '';

		const rec = new Ctor();
		rec.lang = 'ru-RU';
		rec.continuous = true;
		rec.interimResults = true;
		rec.maxAlternatives = 1;

		rec.onresult = (event) => {
			let heard = '';
			for (let i = 0; i < event.results.length; i++) heard += event.results[i][0]?.transcript ?? '';
			ontext(withSpeech(before, heard));
		};
		rec.onerror = (event) => {
			if (event.error === 'aborted') return;
			this.error = ERRORS[event.error] ?? 'Не получилось распознать речь';
		};
		rec.onend = () => {
			if (this.#rec !== rec) return;
			this.#rec = null;
			this.listening = false;
			onend?.();
		};

		try {
			rec.start();
			this.#rec = rec;
			this.listening = true;
		} catch {
			this.error = 'Не получилось включить микрофон';
		}
	}

	/** Закончить: браузер дораспознает последнюю фразу и допишет её. */
	stop() {
		this.#rec?.stop();
	}

	/** Бросить сразу, без последней фразы: закрыли чат, отправили вопрос. */
	abort() {
		const rec = this.#rec;
		if (!rec) return;
		this.#rec = null;
		this.listening = false;
		rec.abort();
	}

	clearError() {
		this.error = '';
	}
}
