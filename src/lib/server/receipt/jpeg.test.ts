import { describe, expect, it } from 'vitest';
import { isJpeg, stripJpegMetadata } from './jpeg.ts';

/** Блок JPEG: маркер и данные, длина считается сама. */
const seg = (marker: number, ...data: number[]) => [
	0xff,
	marker,
	(data.length + 2) >> 8,
	(data.length + 2) & 0xff,
	...data
];
const text = (s: string) => [...new TextEncoder().encode(s)];

const SOI = [0xff, 0xd8];
const EOI = [0xff, 0xd9];
const JFIF = seg(0xe0, ...text('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0);
const EXIF = seg(0xe1, ...text('Exif\0\0GPS 50.45N 30.52E iPhone'));
const XMP = seg(0xe1, ...text('http://ns.adobe.com/xap/1.0/'));
const ICC = seg(0xe2, ...text('ICC_PROFILE'));
const ADOBE = seg(0xee, ...text('Adobe'), 0, 100, 0, 0, 0, 0, 1);
const COMMENT = seg(0xfe, ...text('снято в Киеве'));
const DQT = seg(0xdb, 0, ...Array(64).fill(1));
const SOF = seg(0xc0, 8, 0, 16, 0, 16, 1, 1, 0x11, 0);
const SOS = seg(0xda, 1, 1, 0, 0, 63, 0);
// сжатые данные: 0xFF 0x00 — экранированный байт, RST0 — маркер внутри данных
const DATA = [0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56];

const bytes = (...parts: number[][]) => new Uint8Array(parts.flat());

describe('stripJpegMetadata', () => {
	it('вырезает EXIF, XMP, ICC и комментарии, картинку не трогает', () => {
		const photo = bytes(SOI, JFIF, EXIF, XMP, ICC, COMMENT, DQT, SOF, SOS, DATA, EOI);
		expect([...stripJpegMetadata(photo)!]).toEqual([...bytes(SOI, JFIF, DQT, SOF, SOS, DATA, EOI)]);
	});

	it('в результате нет ни координат, ни модели телефона', () => {
		const clean = stripJpegMetadata(bytes(SOI, EXIF, DQT, SOF, SOS, DATA, EOI))!;
		const asText = new TextDecoder('latin1').decode(clean);
		expect(asText).not.toContain('GPS');
		expect(asText).not.toContain('iPhone');
	});

	it('APP14 Adobe оставляет: без него цвета некоторых файлов раскодируются неверно', () => {
		const photo = bytes(SOI, ADOBE, DQT, SOF, SOS, DATA, EOI);
		expect([...stripJpegMetadata(photo)!]).toEqual([...photo]);
	});

	it('без метаданных — файл как был', () => {
		const photo = bytes(SOI, JFIF, DQT, SOF, SOS, DATA, EOI);
		expect([...stripJpegMetadata(photo)!]).toEqual([...photo]);
	});

	it('заполняющие 0xFF между блоками пропускает', () => {
		const photo = bytes(SOI, [0xff, 0xff], EXIF, DQT, SOF, SOS, DATA, EOI);
		expect([...stripJpegMetadata(photo)!]).toEqual([...bytes(SOI, DQT, SOF, SOS, DATA, EOI)]);
	});

	it('не JPEG — null', () => {
		expect(stripJpegMetadata(new TextEncoder().encode('<svg onload=alert(1)>'))).toBeNull();
		expect(stripJpegMetadata(bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]))).toBeNull(); // PNG
		expect(stripJpegMetadata(new Uint8Array())).toBeNull();
	});

	it('битый файл — null, а не исключение или чтение за концом', () => {
		// длина блока больше, чем осталось байтов
		expect(stripJpegMetadata(bytes(SOI, [0xff, 0xe1, 0xff, 0xff, 1, 2, 3]))).toBeNull();
		// длина меньше двух
		expect(stripJpegMetadata(bytes(SOI, [0xff, 0xe1, 0x00, 0x01], SOS, DATA))).toBeNull();
		// мусор вместо маркера
		expect(stripJpegMetadata(bytes(SOI, [0x00, 0x11, 0x22, 0x33]))).toBeNull();
		// оборвался до начала данных
		expect(stripJpegMetadata(bytes(SOI, JFIF, DQT))).toBeNull();
	});

	it('isJpeg — по первым байтам, не по имени или типу', () => {
		expect(isJpeg(bytes(SOI, JFIF))).toBe(true);
		expect(isJpeg(bytes([0xff, 0xd8]))).toBe(false);
	});
});
