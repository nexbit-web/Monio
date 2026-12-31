/**
 * Страны и их валюты. FinTrack ведёт учёт «по стране»: выбрал страну в
 * настройках (или в боте) — и сайт, и бот показывают только записи этой
 * страны в её валюте. Гривна, злотый или евро из других поездок не смешиваются
 * и не пересчитываются; сравнить страны можно в Аналитике.
 *
 * Названия стран и валют и число знаков после запятой берём из Intl — он
 * есть и в Node, и в браузере. Свои — только таблица «страна → валюта» и
 * короткие значки валют, которые Intl по-русски часто не знает.
 */

/** Учёт ведётся в паре «страна + её валюта». */
export type Ledger = { country: string; currency: string };

export type Lang = 'ru' | 'uk' | 'en';

export const DEFAULT_COUNTRY = 'UA';

/**
 * ISO 3166-1 (страна) → ISO 4217 (валюта). Только действующие валюты; где
 * в ходу доллар наравне со своей валютой (Панама, Зимбабве) — доллар.
 * Болгария — евро с 2026 года.
 */
const TABLE =
	'AD EUR,AE AED,AF AFN,AG XCD,AL ALL,AM AMD,AO AOA,AR ARS,AT EUR,AU AUD,AW AWG,AZ AZN,' +
	'BA BAM,BB BBD,BD BDT,BE EUR,BF XOF,BG EUR,BH BHD,BI BIF,BJ XOF,BM BMD,BN BND,BO BOB,' +
	'BR BRL,BS BSD,BT BTN,BW BWP,BY BYN,BZ BZD,CA CAD,CD CDF,CF XAF,CG XAF,CH CHF,CI XOF,' +
	'CL CLP,CM XAF,CN CNY,CO COP,CR CRC,CU CUP,CV CVE,CY EUR,CZ CZK,DE EUR,DJ DJF,DK DKK,' +
	'DM XCD,DO DOP,DZ DZD,EC USD,EE EUR,EG EGP,ER ERN,ES EUR,ET ETB,FI EUR,FJ FJD,FM USD,' +
	'FR EUR,GA XAF,GB GBP,GD XCD,GE GEL,GH GHS,GI GIP,GM GMD,GN GNF,GQ XAF,GR EUR,GT GTQ,' +
	'GW XOF,GY GYD,HK HKD,HN HNL,HR EUR,HT HTG,HU HUF,ID IDR,IE EUR,IL ILS,IN INR,IQ IQD,' +
	'IR IRR,IS ISK,IT EUR,JM JMD,JO JOD,JP JPY,KE KES,KG KGS,KH KHR,KI AUD,KM KMF,KN XCD,' +
	'KP KPW,KR KRW,KW KWD,KY KYD,KZ KZT,LA LAK,LB LBP,LC XCD,LI CHF,LK LKR,LR LRD,LS LSL,' +
	'LT EUR,LU EUR,LV EUR,LY LYD,MA MAD,MC EUR,MD MDL,ME EUR,MG MGA,MH USD,MK MKD,ML XOF,' +
	'MM MMK,MN MNT,MO MOP,MR MRU,MT EUR,MU MUR,MV MVR,MW MWK,MX MXN,MY MYR,MZ MZN,NA NAD,' +
	'NE XOF,NG NGN,NI NIO,NL EUR,NO NOK,NP NPR,NR AUD,NZ NZD,OM OMR,PA USD,PE PEN,PG PGK,' +
	'PH PHP,PK PKR,PL PLN,PR USD,PS ILS,PT EUR,PW USD,PY PYG,QA QAR,RO RON,RS RSD,RU RUB,' +
	'RW RWF,SA SAR,SB SBD,SC SCR,SD SDG,SE SEK,SG SGD,SI EUR,SK EUR,SL SLE,SM EUR,SN XOF,' +
	'SO SOS,SR SRD,SS SSP,ST STN,SV USD,SY SYP,SZ SZL,TD XAF,TG XOF,TH THB,TJ TJS,TL USD,' +
	'TM TMT,TN TND,TO TOP,TR TRY,TT TTD,TV AUD,TW TWD,TZ TZS,UA UAH,UG UGX,US USD,UY UYU,' +
	'UZ UZS,VA EUR,VC XCD,VE VES,VN VND,VU VUV,WS WST,XK EUR,YE YER,ZA ZAR,ZM ZMW,ZW USD';

const CURRENCY_OF = new Map(TABLE.split(',').map((pair) => pair.split(' ') as [string, string]));

/** Чаще всего нужны — сверху списка в настройках и кнопками в боте. */
export const POPULAR_COUNTRIES = [
	'UA',
	'PL',
	'DE',
	'CZ',
	'SK',
	'HU',
	'RO',
	'MD',
	'AT',
	'IT',
	'ES',
	'FR',
	'NL',
	'PT',
	'GB',
	'US',
	'CA',
	'TR',
	'GE',
	'AE'
];

export const COUNTRY_CODES = [...CURRENCY_OF.keys()];

export const isCountry = (code: unknown): code is string =>
	typeof code === 'string' && CURRENCY_OF.has(code);

/** Валюта страны; неизвестная страна — гривна, как было до стран. */
export const currencyOf = (country: string): string => CURRENCY_OF.get(country) ?? 'UAH';

/** Страны с валютой code: популярные — первыми (евро → Германия, Словакия, Австрия…). */
export function countriesWithCurrency(code: string): string[] {
	const all = COUNTRY_CODES.filter((c) => CURRENCY_OF.get(c) === code);
	const popular = POPULAR_COUNTRIES.filter((c) => all.includes(c));
	return [...popular, ...all.filter((c) => !popular.includes(c))];
}

/**
 * Часовой пояс страны — для границ дня и месяца. Где поясов несколько
 * (США, Россия, Канада, Бразилия…) — пояс столицы; поменять можно в
 * настройках. Сменил страну — пояс ставится её.
 */
const TIMEZONE_TABLE =
	'AD Europe/Andorra,AE Asia/Dubai,AF Asia/Kabul,AG America/Antigua,AL Europe/Tirane,' +
	'AM Asia/Yerevan,AO Africa/Luanda,AR America/Argentina/Buenos_Aires,AT Europe/Vienna,' +
	'AU Australia/Sydney,AW America/Aruba,AZ Asia/Baku,BA Europe/Sarajevo,' +
	'BB America/Barbados,BD Asia/Dhaka,BE Europe/Brussels,BF Africa/Ouagadougou,' +
	'BG Europe/Sofia,BH Asia/Bahrain,BI Africa/Bujumbura,BJ Africa/Porto-Novo,' +
	'BM Atlantic/Bermuda,BN Asia/Brunei,BO America/La_Paz,BR America/Sao_Paulo,' +
	'BS America/Nassau,BT Asia/Thimphu,BW Africa/Gaborone,BY Europe/Minsk,' +
	'BZ America/Belize,CA America/Toronto,CD Africa/Kinshasa,CF Africa/Bangui,' +
	'CG Africa/Brazzaville,CH Europe/Zurich,CI Africa/Abidjan,CL America/Santiago,' +
	'CM Africa/Douala,CN Asia/Shanghai,CO America/Bogota,CR America/Costa_Rica,' +
	'CU America/Havana,CV Atlantic/Cape_Verde,CY Asia/Nicosia,CZ Europe/Prague,' +
	'DE Europe/Berlin,DJ Africa/Djibouti,DK Europe/Copenhagen,DM America/Dominica,' +
	'DO America/Santo_Domingo,DZ Africa/Algiers,EC America/Guayaquil,EE Europe/Tallinn,' +
	'EG Africa/Cairo,ER Africa/Asmara,ES Europe/Madrid,ET Africa/Addis_Ababa,' +
	'FI Europe/Helsinki,FJ Pacific/Fiji,FM Pacific/Pohnpei,FR Europe/Paris,' +
	'GA Africa/Libreville,GB Europe/London,GD America/Grenada,GE Asia/Tbilisi,' +
	'GH Africa/Accra,GI Europe/Gibraltar,GM Africa/Banjul,GN Africa/Conakry,' +
	'GQ Africa/Malabo,GR Europe/Athens,GT America/Guatemala,GW Africa/Bissau,' +
	'GY America/Guyana,HK Asia/Hong_Kong,HN America/Tegucigalpa,HR Europe/Zagreb,' +
	'HT America/Port-au-Prince,HU Europe/Budapest,ID Asia/Jakarta,IE Europe/Dublin,' +
	'IL Asia/Jerusalem,IN Asia/Kolkata,IQ Asia/Baghdad,IR Asia/Tehran,' +
	'IS Atlantic/Reykjavik,IT Europe/Rome,JM America/Jamaica,JO Asia/Amman,JP Asia/Tokyo,' +
	'KE Africa/Nairobi,KG Asia/Bishkek,KH Asia/Phnom_Penh,KI Pacific/Tarawa,' +
	'KM Indian/Comoro,KN America/St_Kitts,KP Asia/Pyongyang,KR Asia/Seoul,KW Asia/Kuwait,' +
	'KY America/Cayman,KZ Asia/Almaty,LA Asia/Vientiane,LB Asia/Beirut,LC America/St_Lucia,' +
	'LI Europe/Vaduz,LK Asia/Colombo,LR Africa/Monrovia,LS Africa/Maseru,LT Europe/Vilnius,' +
	'LU Europe/Luxembourg,LV Europe/Riga,LY Africa/Tripoli,MA Africa/Casablanca,' +
	'MC Europe/Monaco,MD Europe/Chisinau,ME Europe/Podgorica,MG Indian/Antananarivo,' +
	'MH Pacific/Majuro,MK Europe/Skopje,ML Africa/Bamako,MM Asia/Yangon,' +
	'MN Asia/Ulaanbaatar,MO Asia/Macau,MR Africa/Nouakchott,MT Europe/Malta,' +
	'MU Indian/Mauritius,MV Indian/Maldives,MW Africa/Blantyre,MX America/Mexico_City,' +
	'MY Asia/Kuala_Lumpur,MZ Africa/Maputo,NA Africa/Windhoek,NE Africa/Niamey,' +
	'NG Africa/Lagos,NI America/Managua,NL Europe/Amsterdam,NO Europe/Oslo,' +
	'NP Asia/Kathmandu,NR Pacific/Nauru,NZ Pacific/Auckland,OM Asia/Muscat,' +
	'PA America/Panama,PE America/Lima,PG Pacific/Port_Moresby,PH Asia/Manila,' +
	'PK Asia/Karachi,PL Europe/Warsaw,PR America/Puerto_Rico,PS Asia/Hebron,' +
	'PT Europe/Lisbon,PW Pacific/Palau,PY America/Asuncion,QA Asia/Qatar,' +
	'RO Europe/Bucharest,RS Europe/Belgrade,RU Europe/Moscow,RW Africa/Kigali,' +
	'SA Asia/Riyadh,SB Pacific/Guadalcanal,SC Indian/Mahe,SD Africa/Khartoum,' +
	'SE Europe/Stockholm,SG Asia/Singapore,SI Europe/Ljubljana,SK Europe/Bratislava,' +
	'SL Africa/Freetown,SM Europe/San_Marino,SN Africa/Dakar,SO Africa/Mogadishu,' +
	'SR America/Paramaribo,SS Africa/Juba,ST Africa/Sao_Tome,SV America/El_Salvador,' +
	'SY Asia/Damascus,SZ Africa/Mbabane,TD Africa/Ndjamena,TG Africa/Lome,TH Asia/Bangkok,' +
	'TJ Asia/Dushanbe,TL Asia/Dili,TM Asia/Ashgabat,TN Africa/Tunis,TO Pacific/Tongatapu,' +
	'TR Europe/Istanbul,TT America/Port_of_Spain,TV Pacific/Funafuti,TW Asia/Taipei,' +
	'TZ Africa/Dar_es_Salaam,UA Europe/Kyiv,UG Africa/Kampala,US America/New_York,' +
	'UY America/Montevideo,UZ Asia/Tashkent,VA Europe/Vatican,VC America/St_Vincent,' +
	'VE America/Caracas,VN Asia/Ho_Chi_Minh,VU Pacific/Efate,WS Pacific/Apia,' +
	'XK Europe/Belgrade,YE Asia/Aden,ZA Africa/Johannesburg,ZM Africa/Lusaka,' +
	'ZW Africa/Harare';

const TIMEZONE_OF = new Map(
	TIMEZONE_TABLE.split(',').map((pair) => pair.split(' ') as [string, string])
);

export const timezoneOf = (country: string): string => TIMEZONE_OF.get(country) ?? 'Europe/Kyiv';

/** Старые имена поясов, которые ещё отдаёт Intl, → нынешние. */
const MODERN_ZONE: Record<string, string> = {
	'Europe/Kiev': 'Europe/Kyiv',
	'Asia/Calcutta': 'Asia/Kolkata',
	'Asia/Katmandu': 'Asia/Kathmandu',
	'Asia/Saigon': 'Asia/Ho_Chi_Minh',
	'Asia/Rangoon': 'Asia/Yangon',
	'Pacific/Ponape': 'Pacific/Pohnpei',
	'Pacific/Truk': 'Pacific/Chuuk',
	'America/Buenos_Aires': 'America/Argentina/Buenos_Aires',
	'America/Indianapolis': 'America/Indiana/Indianapolis',
	'America/Louisville': 'America/Kentucky/Louisville'
};

/**
 * Все пояса страны, первым — столичный. Список берём из Intl (Chrome, Safari,
 * Node его знают); где не знает — только столичный.
 */
export function timezonesOf(country: string): string[] {
	const main = timezoneOf(country);
	let all: string[] = [];
	try {
		const locale = new Intl.Locale(`und-${country}`) as Intl.Locale & {
			getTimeZones?: () => string[];
			timeZones?: string[];
		};
		all = locale.getTimeZones?.() ?? locale.timeZones ?? [];
	} catch {
		// старый браузер — обойдёмся столичным
	}
	const rest = all.map((zone) => MODERN_ZONE[zone] ?? zone).filter((zone) => zone !== main);
	return [main, ...new Set(rest)];
}

export const ledgerOf = (country: string | null | undefined): Ledger => {
	const code = country && isCountry(country) ? country : DEFAULT_COUNTRY;
	return { country: code, currency: currencyOf(code) };
};

// ── Названия ────────────────────────────────────────────────────────────

const LOCALE: Record<Lang, string> = { ru: 'ru-RU', uk: 'uk-UA', en: 'en-GB' };
const regionNames = new Map<Lang, Intl.DisplayNames>();
const currencyNames = new Map<Lang, Intl.DisplayNames>();

function displayNames(
	cache: Map<Lang, Intl.DisplayNames>,
	lang: Lang,
	type: 'region' | 'currency'
) {
	let names = cache.get(lang);
	if (!names) {
		names = new Intl.DisplayNames([LOCALE[lang]], { type, fallback: 'code' });
		cache.set(lang, names);
	}
	return names;
}

/** «Германия», «Німеччина», «Germany». */
export function countryName(code: string, lang: Lang = 'ru'): string {
	try {
		return displayNames(regionNames, lang, 'region').of(code) ?? code;
	} catch {
		return code;
	}
}

/** «евро», «польский злотый». */
export function currencyName(code: string, lang: Lang = 'ru'): string {
	try {
		return displayNames(currencyNames, lang, 'currency').of(code) ?? code;
	} catch {
		return code;
	}
}

/** Флаг из кода страны: «DE» → 🇩🇪 (буквы-индикаторы регионов). */
export function flag(code: string): string {
	if (!/^[A-Z]{2}$/.test(code)) return '🏳️';
	return String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

/**
 * Короткий значок валюты после суммы: «250 ₴», «50 €», «20 $», «100 zł».
 * Чужие доллары — с буквой страны (C$, A$), чтобы не спутать с американским.
 * Нет в списке — код валюты: «250 AED».
 */
const SYMBOLS: Record<string, string> = {
	UAH: '₴',
	USD: '$',
	EUR: '€',
	GBP: '£',
	PLN: 'zł',
	CZK: 'Kč',
	HUF: 'Ft',
	RON: 'lei',
	MDL: 'L',
	CHF: 'CHF',
	SEK: 'kr',
	NOK: 'kr',
	DKK: 'kr',
	ISK: 'kr',
	JPY: '¥',
	CNY: '¥',
	KRW: '₩',
	INR: '₹',
	TRY: '₺',
	GEL: '₾',
	KZT: '₸',
	ILS: '₪',
	THB: '฿',
	VND: '₫',
	PHP: '₱',
	NGN: '₦',
	RUB: '₽',
	BYN: 'Br',
	AZN: '₼',
	AMD: '֏',
	RSD: 'дин.',
	KGS: 'сом',
	UZS: 'сўм',
	CAD: 'C$',
	AUD: 'A$',
	NZD: 'NZ$',
	HKD: 'HK$',
	SGD: 'S$',
	TWD: 'NT$',
	MXN: 'MX$',
	BRL: 'R$',
	ZAR: 'R',
	EGP: 'E£'
};

export const currencySymbol = (code: string): string => SYMBOLS[code] ?? code;

const digitsCache = new Map<string, number>();

/** Сколько знаков после запятой у валюты: у иены и воны — 0, у гривны — 2. */
export function currencyDigits(code: string): number {
	let digits = digitsCache.get(code);
	if (digits === undefined) {
		try {
			digits = new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions()
				.maximumFractionDigits as number;
		} catch {
			digits = 2;
		}
		digitsCache.set(code, digits);
	}
	return digits;
}

/** Все страны по алфавиту на языке lang. */
export function countriesSorted(lang: Lang = 'ru'): string[] {
	const collator = new Intl.Collator(LOCALE[lang]);
	return [...COUNTRY_CODES].sort((a, b) =>
		collator.compare(countryName(a, lang), countryName(b, lang))
	);
}

// ── Поиск по названию — для бота: «країна Польща», «страна германия» ────

const bare = (s: string) =>
	s
		.toLowerCase()
		.replace(/ё/g, 'е')
		.replace(/[ії]/g, 'и')
		.replace(/є/g, 'е')
		.replace(/ґ/g, 'г')
		.replace(/[^\p{L}\s]/gu, '')
		.trim();

/** Как называют в разговоре, а не по-официальному. */
const ALIASES: Record<string, string> = {
	сша: 'US',
	америка: 'US',
	штаты: 'US',
	usa: 'US',
	// после bare(): «Англія» → «англия», «Британія» → «британия»
	англия: 'GB',
	британия: 'GB',
	великобритания: 'GB',
	uk: 'GB',
	оаэ: 'AE',
	оае: 'AE',
	эмираты: 'AE',
	емирати: 'AE',
	дубай: 'AE',
	белоруссия: 'BY',
	голландия: 'NL',
	молдавия: 'MD',
	киргизия: 'KG',
	чехия: 'CZ'
};

/**
 * Страна по названию на любом из трёх языков или по коду («PL», «pl»).
 * Сначала — точное совпадение, потом — начало названия («герм» → Германия).
 */
export function findCountry(query: string): string | null {
	const q = bare(query);
	if (!q) return null;
	if (ALIASES[q]) return ALIASES[q];
	const upper = query.trim().toUpperCase();
	if (/^[A-Z]{2}$/.test(upper) && isCountry(upper)) return upper;
	const names = COUNTRY_CODES.map((code) => ({
		code,
		names: (['ru', 'uk', 'en'] as Lang[]).map((l) => bare(countryName(code, l)))
	}));
	const exact = names.find((c) => c.names.includes(q));
	if (exact) return exact.code;
	if (q.length < 3) return null;
	return names.find((c) => c.names.some((n) => n.startsWith(q)))?.code ?? null;
}

// ── Поиск для выпадающего списка в настройках: «укр», «герм», «eur», «доллар» ──

type SearchEntry = { code: string; currency: string; names: string[]; money: string[] };
let searchIndex: SearchEntry[] | null = null;

/** Названия на трёх языках — один раз, по алфавиту русских названий. */
function index(): SearchEntry[] {
	searchIndex ??= countriesSorted('ru').map((code) => {
		const currency = currencyOf(code);
		const langs: Lang[] = ['ru', 'uk', 'en'];
		return {
			code,
			currency,
			names: langs.map((l) => bare(countryName(code, l))),
			money: langs.map((l) => bare(currencyName(currency, l)))
		};
	});
	return searchIndex;
}

/** Слово внутри названия: «корея» найдёт «Южная Корея». */
const hasWord = (name: string, q: string) => name.split(/\s+/).some((w) => w.startsWith(q));

/**
 * Страны под запрос, самые точные — первыми: начало названия на любом из
 * трёх языков, разговорное имя («сша»), код страны или валюты, начало слова
 * в названии, название валюты («евро», «доллар» — все страны с этой валютой).
 * Пустой запрос — пустой список.
 */
export function searchCountries(query: string): string[] {
	const q = bare(query);
	const upper = query.trim().toUpperCase();
	const latin = /^[A-Z]{2,3}$/.test(upper);
	if (!q && !latin) return [];

	const alias = new Set(
		Object.entries(ALIASES)
			.filter(([name]) => q.length > 1 && name.startsWith(q))
			.map(([, code]) => code)
	);

	const ranked: { code: string; rank: number }[] = [];
	for (const c of index()) {
		let rank = -1;
		if (c.code === upper || alias.has(c.code) || c.names.some((n) => n.startsWith(q))) rank = 0;
		else if (latin && c.currency.startsWith(upper)) rank = 1;
		else if (c.names.some((n) => hasWord(n, q))) rank = 2;
		else if (q.length > 2 && c.money.some((m) => hasWord(m, q))) rank = 3;
		if (rank >= 0) ranked.push({ code: c.code, rank });
	}
	// sort стабильный — внутри одного ранга остаётся алфавит
	return ranked.sort((a, b) => a.rank - b.rank).map((r) => r.code);
}

// ── Валюты — для цели Наставника: «откладывать 100 CHF в месяц» ─────────

/** Все валюты стран из таблицы, без повторов. */
export const CURRENCY_CODES: readonly string[] = [...new Set(CURRENCY_OF.values())];
const CURRENCY_SET = new Set(CURRENCY_CODES);

export const isCurrency = (code: unknown): code is string =>
	typeof code === 'string' && CURRENCY_SET.has(code);

/** «Евро», «Польский злотый» — с большой буквы, для списков. */
export function currencyTitle(code: string, lang: Lang = 'ru'): string {
	const name = currencyName(code, lang);
	return name.charAt(0).toLocaleUpperCase(LOCALE[lang]) + name.slice(1);
}

/** Валюты codes по алфавиту названий на языке lang. */
export function currenciesSorted(codes: readonly string[] = CURRENCY_CODES, lang: Lang = 'ru') {
	const collator = new Intl.Collator(LOCALE[lang]);
	return [...codes].sort((a, b) => collator.compare(currencyName(a, lang), currencyName(b, lang)));
}

/** Ходовые валюты — в поиске выше экзотических: «франк» → сначала швейцарский. */
const POPULAR_CURRENCIES = [
	...new Set(['USD', 'EUR', 'UAH', 'CHF', 'GBP', ...POPULAR_COUNTRIES.map(currencyOf)])
];
const popularity = (code: string) => {
	const i = POPULAR_CURRENCIES.indexOf(code);
	return i < 0 ? POPULAR_CURRENCIES.length : i;
};

/**
 * Валюты под запрос, самые точные — первыми: код или значок («chf», «€»),
 * название или слово в нём на любом из трёх языков («франк», «злот»,
 * «dollar»), страна («швейцария» → франк, «германия» → евро). Внутри одного
 * уровня — сначала ходовые, потом по алфавиту. Пустой запрос — пустой список.
 */
export function searchCurrencies(query: string, codes: readonly string[] = CURRENCY_CODES) {
	const raw = query.trim();
	const q = bare(query);
	const upper = raw.toUpperCase();
	const latin = /^[A-Z]{1,3}$/.test(upper);
	if (!q && !raw) return [];

	const byCountry = new Map<string, number>();
	if (q.length > 1)
		searchCountries(query).forEach((country, i) => {
			const cur = currencyOf(country);
			if (!byCountry.has(cur)) byCountry.set(cur, i);
		});

	const ranked: { code: string; rank: number }[] = [];
	for (const code of currenciesSorted(codes)) {
		const names = (['ru', 'uk', 'en'] as Lang[]).map((l) => bare(currencyName(code, l)));
		let rank = -1;
		if (code === upper || currencySymbol(code).toUpperCase() === upper) rank = 0;
		else if (
			(latin && code.startsWith(upper)) ||
			(q && names.some((n) => n.startsWith(q) || (q.length > 1 && hasWord(n, q))))
		)
			rank = 1;
		else if (byCountry.has(code)) rank = 2;
		if (rank >= 0) ranked.push({ code, rank });
	}
	// sort стабильный — внутри уровня и ходовых остаётся алфавит
	return ranked
		.sort((a, b) => a.rank - b.rank || popularity(a.code) - popularity(b.code))
		.map((r) => r.code);
}
