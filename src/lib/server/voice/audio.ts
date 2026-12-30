import { OggOpusDecoder } from 'ogg-opus-decoder';

/** Распознавание слушает моно 16 кГц, отсчёты в [-1, 1]. */
export const ASR_RATE = 16_000;

/** Голосовое Telegram (OGG/Opus, 48 кГц) → моно 16 кГц для распознавания. */
export async function decodeVoice(ogg: Uint8Array): Promise<Float32Array> {
	const decoder = new OggOpusDecoder();
	await decoder.ready;
	try {
		const { channelData, sampleRate, samplesDecoded } = await decoder.decodeFile(ogg);
		if (!samplesDecoded || channelData.length === 0) return new Float32Array(0);
		return resample(mono(channelData), sampleRate, ASR_RATE);
	} finally {
		decoder.free();
	}
}

/** Каналы → один: среднее. */
export function mono(channels: Float32Array[]): Float32Array {
	if (channels.length === 1) return channels[0];
	const out = new Float32Array(channels[0].length);
	for (const channel of channels) for (let i = 0; i < out.length; i++) out[i] += channel[i];
	for (let i = 0; i < out.length; i++) out[i] /= channels.length;
	return out;
}

/** Половина длины фильтра в «периодах» среза: больше — круче срез, дольше счёт. */
const LOBES = 6;

/**
 * Смена частоты дискретизации фильтром sinc с окном Блэкмана: перед понижением
 * срезает всё выше новой частоты Найквиста, иначе высокие звуки «заворачиваются»
 * в речевую полосу шумом. Для целого шага (48 → 16 кГц) ядро считается один раз.
 */
export function resample(pcm: Float32Array, from: number, to: number): Float32Array {
	if (from === to || pcm.length === 0) return pcm;
	const step = from / to; // входных отсчётов на один выходной
	const cutoff = Math.min(1, to / from) * 0.94; // доля частоты Найквиста входа, с запасом
	const radius = Math.ceil(LOBES / cutoff);
	const out = new Float32Array(Math.floor(pcm.length / step));

	const coef = (d: number) => {
		const x = Math.PI * d * cutoff;
		const sinc = x === 0 ? 1 : Math.sin(x) / x;
		const t = (Math.PI * d) / radius;
		return sinc * (0.42 + 0.5 * Math.cos(t) + 0.08 * Math.cos(2 * t));
	};
	const kernel = Number.isInteger(step)
		? Float32Array.from({ length: 2 * radius + 1 }, (_, j) => coef(j - radius))
		: null;

	for (let i = 0; i < out.length; i++) {
		const center = i * step;
		const lo = Math.max(0, Math.ceil(center - radius));
		const hi = Math.min(pcm.length - 1, Math.floor(center + radius));
		let sum = 0;
		let weight = 0;
		for (let k = lo; k <= hi; k++) {
			const c = kernel ? kernel[k - center + radius] : coef(k - center);
			sum += pcm[k] * c;
			weight += c;
		}
		// делим на сумму весов: у краёв записи ядро обрезано, громкость не проседает
		out[i] = weight ? sum / weight : 0;
	}
	return out;
}
