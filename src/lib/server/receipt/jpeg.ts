/**
 * Фото чека перед отправкой в ИИ: только JPEG и без метаданных.
 *
 * Telegram пережимает фото и сам убирает EXIF, но полагаться на это не
 * будем: в EXIF бывают координаты съёмки, модель телефона, время. Вырезаем
 * служебные блоки, саму картинку (таблицы, кадр, сжатые данные) копируем
 * байт в байт — перекодировать ничего не нужно.
 */

export const isJpeg = (b: Uint8Array) =>
	b.length > 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

/**
 * APP1–APP13 и APP15 (EXIF, XMP, ICC, IPTC…) и комментарии COM — долой.
 * APP0 (JFIF) и APP14 (Adobe: как раскодировать цвета) оставляем: личного в
 * них нет, а без APP14 часть файлов раскодируется с неверными цветами.
 */
const dropped = (marker: number) =>
	(marker >= 0xe1 && marker <= 0xed) || marker === 0xef || marker === 0xfe;

/** JPEG без метаданных; не JPEG или битый файл — null. */
export function stripJpegMetadata(b: Uint8Array): Uint8Array | null {
	if (!isJpeg(b)) return null;
	const parts: Uint8Array[] = [b.subarray(0, 2)];
	let i = 2;
	while (i + 1 < b.length) {
		if (b[i] !== 0xff) return null;
		const marker = b[i + 1];
		// заполняющие 0xFF между блоками
		if (marker === 0xff) {
			i++;
			continue;
		}
		// блоки без длины: TEM и RST0–RST7
		if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
			parts.push(b.subarray(i, i + 2));
			i += 2;
			continue;
		}
		if (marker === 0xd9) return join([...parts, b.subarray(i, i + 2)]);
		if (i + 4 > b.length) return null;
		const length = (b[i + 2] << 8) | b[i + 3];
		const end = i + 2 + length;
		if (length < 2 || end > b.length) return null;
		if (!dropped(marker)) parts.push(b.subarray(i, end));
		// начало сжатых данных: дальше — картинка до конца файла, как есть
		if (marker === 0xda) return join([...parts, b.subarray(end)]);
		i = end;
	}
	return null;
}

function join(parts: Uint8Array[]): Uint8Array {
	const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
	let at = 0;
	for (const p of parts) {
		out.set(p, at);
		at += p.length;
	}
	return out;
}
