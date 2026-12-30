/**
 * Распознанная фраза → строка, которую бот разберёт как обычное сообщение.
 * Речь длиннее и «грязнее» набранного текста:
 *   «Купил продукты на 250 гривен.»   → «продукты 250 гривен»
 *   «Кофе 65 гривен, 50 копеек.»      → «кофе 65,50»
 *   «Комуналка 2 тисячі.»             → «комуналка 2000»
 * Убираем знаки препинания, слова «купил / витратив» (это и так трата),
 * «на» и «за» перед суммой; копейки и тысячи словами — в число.
 */

/** «купил», «витратила», «заплатили»… — это и так трата, в описание не нужно. */
const SPENT = new Set(
	[
		'купил купила купили купив',
		'потратил потратила потратили',
		'витратив витратила витратили',
		'заплатил заплатила заплатили заплатив',
		'оплатил оплатила оплатили оплатив'
	].flatMap((group) => group.split(' '))
);

/** «на 250», «за 250» — предлог перед суммой. */
const BEFORE_AMOUNT = new Set(['на', 'за']);

const HRYVNIA = /^(грн|гривн|гривен|гривень|гривні|гривня)/;
const KOPECK = /^(коп|копійк|копійок)/;
const THOUSAND = /^(тыс|тис)/;

const isInt = (w: string) => /^\d+$/.test(w);

/** Кавычки и знаки препинания по краям слова; запятая внутри числа («65,50») остаётся. */
const bare = (w: string) => w.replace(/^[«"“„(]+/, '').replace(/[»"”).,!?…;:]+$/, '');

export function toEntryText(transcript: string): string {
	const words = transcript.split(/\s+/).map(bare).filter(Boolean);
	const out: string[] = [];

	for (let i = 0; i < words.length; i++) {
		const w = words[i];
		const lower = w.toLowerCase();
		const next = (k: number) => words[i + k]?.toLowerCase() ?? '';

		// «65 гривен 50 копеек» → «65,50»
		if (isInt(w) && HRYVNIA.test(next(1)) && isInt(next(2)) && KOPECK.test(next(3))) {
			out.push(`${w},${next(2).padStart(2, '0').slice(0, 2)}`);
			i += 3;
			continue;
		}
		// «2 тисячі» → «2000» (обычно модель сама пишет цифрами, но не всегда)
		if (isInt(w) && THOUSAND.test(next(1))) {
			out.push(String(Number(w) * 1000));
			i += 1;
			continue;
		}
		if (SPENT.has(lower)) continue;
		if (BEFORE_AMOUNT.has(lower) && /^[+\-−]?\d/.test(words[i + 1] ?? '')) continue;
		out.push(w);
	}

	// «Кофе» → «кофе», как пишут в чате; «АТБ» не трогаем
	if (out[0] && /^\p{Lu}\p{Ll}/u.test(out[0])) out[0] = out[0][0].toLowerCase() + out[0].slice(1);
	return out.join(' ');
}

/** Фраза для описания (правка «📝»): без точки в конце. */
export function toNoteText(transcript: string): string {
	return transcript.trim().replace(/[.!?…]+$/, '');
}
