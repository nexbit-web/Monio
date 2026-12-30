/**
 * Голосовые в боте: OGG/Opus из Telegram → текст. Распознаёт tinyasr прямо на
 * сервере (asr.ts), звук никуда не уходит.
 */
import { transcribe } from './asr.ts';
import { decodeVoice } from './audio.ts';

export { toEntryText, toNoteText } from './transcript.ts';

/** Голосовое → текст. hints — названия категорий и счетов: их модель узнаёт увереннее. */
export async function recognizeVoice(ogg: Uint8Array, hints: string[] = []): Promise<string> {
	const pcm = await decodeVoice(ogg);
	const { text } = await transcribe(pcm, { hints });
	return text;
}
