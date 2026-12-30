import { describe, expect, it } from 'vitest';
import { parseEntry } from '../bot/parse.ts';
import { mono, resample } from './audio.ts';
import { toEntryText, toNoteText } from './transcript.ts';

/** Синус: частота hz, rate отсчётов в секунду, secs секунд. */
const sine = (hz: number, rate: number, secs = 0.5) =>
	Float32Array.from({ length: Math.round(rate * secs) }, (_, i) =>
		Math.sin((2 * Math.PI * hz * i) / rate)
	);

/** Громкость середины записи (края фильтр обрезает). */
function rms(pcm: Float32Array): number {
	const mid = pcm.subarray(pcm.length / 4, (pcm.length * 3) / 4);
	return Math.sqrt(mid.reduce((s, v) => s + v * v, 0) / mid.length);
}

describe('звук → 16 кГц', () => {
	it('48 → 16 кГц: длина втрое меньше, речь (1 кГц) проходит без потерь', () => {
		const out = resample(sine(1000, 48_000), 48_000, 16_000);
		expect(out.length).toBe(8000);
		expect(rms(out)).toBeCloseTo(Math.SQRT1_2, 2);
		// та же частота: синус 1 кГц при 16 кГц — 16 отсчётов на период
		const reference = sine(1000, 16_000);
		const mid = 4000;
		for (let i = mid; i < mid + 32; i++) expect(out[i]).toBeCloseTo(reference[i], 1);
	});

	it('выше 8 кГц срезается — не «заворачивается» шумом в речь', () => {
		const out = resample(sine(11_000, 48_000), 48_000, 16_000);
		expect(rms(out)).toBeLessThan(0.01);
	});

	it('нецелый шаг (44,1 → 16 кГц) тоже работает', () => {
		const out = resample(sine(500, 44_100), 44_100, 16_000);
		expect(out.length).toBe(Math.floor(22_050 / (44_100 / 16_000)));
		expect(rms(out)).toBeCloseTo(Math.SQRT1_2, 2);
	});

	it('та же частота и пустая запись — как есть', () => {
		const pcm = sine(440, 16_000);
		expect(resample(pcm, 16_000, 16_000)).toBe(pcm);
		expect(resample(new Float32Array(0), 48_000, 16_000)).toHaveLength(0);
	});

	it('стерео → моно: среднее каналов', () => {
		expect([...mono([Float32Array.of(1, 0.5), Float32Array.of(0, -0.5)])]).toEqual([0.5, 0]);
	});
});

describe('распознанная фраза → запись', () => {
	// слева — что выдала модель en-ru-uk на пробных фразах
	it.each([
		['Купил продукты на 250 гривен.', 'продукты 250 гривен'],
		['Вчера такси 180.', 'вчера такси 180'],
		['Продукти в АТБ 247 гривень.', 'продукти в АТБ 247 гривень'],
		['Відклав 1200 на машину.', 'відклав 1200 на машину'],
		['Обід 120+80.', 'обід 120+80'],
		['Кофе 65 гривен, 50 копеек.', 'кофе 65,50'],
		['Комуналка 2 тисячі.', 'комуналка 2000'],
		['Витратила за 300 на подарунок.', '300 на подарунок'],
		['АТБ 150.', 'АТБ 150']
	])('«%s» → «%s»', (heard, text) => {
		expect(toEntryText(heard)).toBe(text);
	});

	it.each([
		['Купил продукты на 250 гривен.', 25000],
		['Вчера такси 180.', 18000],
		['Обід 120+80.', 20000],
		['Кофе 65 гривен, 50 копеек.', 6550],
		['Комуналка 2 тисячі.', 200000]
	])('«%s» — сумма понимается', (heard, amount) => {
		expect(parseEntry(toEntryText(heard))?.amount).toBe(amount);
	});

	it('описание — без точки в конце', () => {
		expect(toNoteText(' Сільпо біля дому. ')).toBe('Сільпо біля дому');
		expect(toNoteText('Подарунок мамі!')).toBe('Подарунок мамі');
	});
});
