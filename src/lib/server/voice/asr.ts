/**
 * Распознавание речи — tinyasr от Telegram (Apache-2.0,
 * https://github.com/dkaraush/tinyasr): модель en-ru-uk (~38 МБ) работает
 * прямо в нашей функции через WebAssembly, без платных API, и голос никуда не
 * уходит.
 *
 * Файлы (wasm, модель, Silero VAD, определитель языка tinylid) лежат в
 * репозитории, в models/tinyasr — откуда они и под какой лицензией, написано в
 * README рядом. Загруженная модель живёт в памяти процесса (~120 МБ): первый
 * раз после простоя — пара секунд, дальше — около секунды на сообщение.
 *
 * Язык — украинский или русский: tinylid выбирает по звуку, tinyasr слушает
 * ровно один язык.
 */
import { readFile } from 'node:fs/promises';

/**
 * Пути — от этого файла. В исходниках он лежит в src/lib/server/voice/, в сборке
 * — в .svelte-kit/output/server/chunks/ (модуль грузится через import(), а такие
 * всегда попадают в chunks/): и там и там корень проекта на четыре уровня выше.
 * По new URL(…, import.meta.url) сборщик Vercel (nft) находит файлы и кладёт их в
 * функцию рядом с кодом. От process.cwd() нельзя: nft при сборке считает его
 * корнем диска, и файлы в функцию не попадают.
 */
const readModelFiles = () =>
	Promise.all([
		readFile(new URL('../../../../models/tinyasr/tinyasr.wasm', import.meta.url)),
		readFile(new URL('../../../../models/tinyasr/en-ru-uk.tzf', import.meta.url)),
		readFile(new URL('../../../../models/tinyasr/silero_vad.onnx', import.meta.url)),
		readFile(new URL('../../../../models/tinyasr/tinylid.bin', import.meta.url))
	]);

/** Ширина поиска полного прохода: 4 — по умолчанию у tinyasr, точнее жадного. */
const BEAM = 4;

/** Функции tinyasr.wasm (C API из include/tinyasr.h и tinylid.h). Указатели — числа. */
type Exports = {
	memory: WebAssembly.Memory;
	tinyasr_alloc(n: number): number;
	tinyasr_dealloc(p: number, n: number): void;
	tinyasr_load(
		asr: number,
		asrLen: number,
		vad: number,
		vadLen: number,
		err: number,
		errLen: number
	): number;
	tinyasr_file_new(models: number, lang: number, beam: number, err: number, errLen: number): number;
	tinyasr_file_set_context(
		f: number,
		title: number,
		description: number,
		caption: number,
		score: number
	): void;
	tinyasr_file_push(f: number, pcm: number, n: number): void;
	tinyasr_file_finish(f: number): void;
	tinyasr_file_next(f: number): number;
	tinyasr_file_free(f: number): void;
	tinylid_load(model: number, len: number): number;
	tinylid_set_vad(m: number, vad: number, len: number): number;
	tinylid_detect(
		m: number,
		pcm: number,
		n: number,
		candidates: number,
		out: number,
		outLen: number,
		p: number
	): number;
};

class Engine {
	private readonly encoder = new TextEncoder();
	private readonly decoder = new TextDecoder();
	// без «параметров-свойств» в конструкторе: npm run bot запускает TypeScript
	// через node --experimental-strip-types, а он их не понимает
	private readonly x: Exports;
	/** указатели tinyasr_models и TinylidModel в памяти wasm */
	private models = 0;
	private lid = 0;

	private constructor(x: Exports) {
		this.x = x;
	}

	static async load(): Promise<Engine> {
		const started = performance.now();
		const [wasm, asr, vad, lid] = await readModelFiles();
		// копия — на своём ArrayBuffer: так TypeScript выбирает вариант «из байтов»
		const { instance } = await WebAssembly.instantiate(new Uint8Array(wasm), {
			env: { now: () => performance.now() / 1000 }
		});
		const x = instance.exports as unknown as Exports;
		const engine = new Engine(x);

		engine.models = engine.withBytes(asr, (a, aLen) =>
			engine.withBytes(vad, (v, vLen) =>
				engine.withError((err, errLen) => x.tinyasr_load(a, aLen, v, vLen, err, errLen))
			)
		);
		engine.lid = engine.withBytes(lid, (p, n) => x.tinylid_load(p, n));
		if (!engine.lid) throw new Error('tinylid: модель не загрузилась');
		engine.withBytes(vad, (v, n) => x.tinylid_set_vad(engine.lid, v, n));

		console.log(`[asr] модель загружена за ${Math.round(performance.now() - started)} мс`);
		return engine;
	}

	/** Распознать моно 16 кГц: язык — один из languages («uk,ru»), hints — слова-подсказки. */
	transcribe(pcm: Float32Array, languages: string, hints: string): { text: string; lang: string } {
		const { x } = this;
		return this.withPcm(pcm, (p) => {
			const lang = this.detect(p, pcm.length, languages);
			const file = this.withString(lang, (l) =>
				this.withError((err, errLen) => x.tinyasr_file_new(this.models, l, BEAM, err, errLen))
			);
			try {
				if (hints) this.withString(hints, (h) => x.tinyasr_file_set_context(file, 0, h, 0, 0));
				const words: string[] = [];
				const drain = () => {
					for (let r = x.tinyasr_file_next(file); r; r = x.tinyasr_file_next(file))
						for (const w of JSON.parse(this.string(r)) as { text: string }[]) words.push(w.text);
				};
				x.tinyasr_file_push(file, p, pcm.length);
				drain();
				x.tinyasr_file_finish(file);
				drain();
				return { text: words.join(' ').replace(/\s+/g, ' ').trim(), lang };
			} finally {
				x.tinyasr_file_free(file);
			}
		});
	}

	/** Язык по звуку из списка; речи не нашлось — первый из списка. */
	private detect(pcm: number, n: number, languages: string): string {
		const { x } = this;
		const fallback = languages.split(',')[0];
		const out = x.tinyasr_alloc(32);
		try {
			const found = this.withString(languages, (c) =>
				x.tinylid_detect(this.lid, pcm, n, c, out, 32, 0)
			);
			return found === 1 ? this.string(out) || fallback : fallback;
		} finally {
			x.tinyasr_dealloc(out, 32);
		}
	}

	// ── Память wasm: буферы живут только на время вызова ────────────────

	private bytes() {
		return new Uint8Array(this.x.memory.buffer);
	}

	private string(p: number): string {
		const mem = this.bytes();
		let end = p;
		while (mem[end]) end++;
		return this.decoder.decode(mem.subarray(p, end));
	}

	private withBytes<T>(data: Uint8Array, use: (p: number, n: number) => T): T {
		const p = this.x.tinyasr_alloc(data.length);
		this.bytes().set(data, p);
		try {
			return use(p, data.length);
		} finally {
			this.x.tinyasr_dealloc(p, data.length);
		}
	}

	private withString<T>(s: string, use: (p: number) => T): T {
		return this.withBytes(this.encoder.encode(`${s}\0`), (p) => use(p));
	}

	private withPcm<T>(pcm: Float32Array, use: (p: number) => T): T {
		const size = pcm.length * 4;
		const p = this.x.tinyasr_alloc(size);
		new Float32Array(this.x.memory.buffer, p, pcm.length).set(pcm);
		try {
			return use(p);
		} finally {
			this.x.tinyasr_dealloc(p, size);
		}
	}

	/** Вызов, который при неудаче возвращает 0 и пишет причину в err. */
	private withError(call: (err: number, errLen: number) => number): number {
		const size = 512;
		const err = this.x.tinyasr_alloc(size);
		this.bytes()[err] = 0;
		try {
			const result = call(err, size);
			if (!result) throw new Error(`tinyasr: ${this.string(err) || 'ошибка без описания'}`);
			return result;
		} finally {
			this.x.tinyasr_dealloc(err, size);
		}
	}
}

let engine: Promise<Engine> | null = null;

/** Одна модель на процесс; не загрузилась — следующая попытка начнёт заново. */
function getEngine(): Promise<Engine> {
	engine ??= Engine.load().catch((err) => {
		engine = null;
		throw err;
	});
	return engine;
}

/**
 * Текст из моно 16 кГц. hints — слова, которые стоит узнавать увереннее:
 * названия категорий и счетов человека («АТБ», «Комуналка»).
 */
export async function transcribe(
	pcm: Float32Array,
	{ languages = 'uk,ru', hints = [] as string[] } = {}
): Promise<{ text: string; lang: string }> {
	if (pcm.length === 0) return { text: '', lang: languages.split(',')[0] };
	return (await getEngine()).transcribe(pcm, languages, hints.join(', '));
}
