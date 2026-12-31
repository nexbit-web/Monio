import { getContext, setContext } from 'svelte';
import { toLocalInput } from './date';
import { toInputAmount } from './money';
import type { TxSourceKind } from './tx-list';

/** DEPOSIT — внесение: деньги, которые просто есть; остаток растёт, но это не доход. */
export type TxType = 'EXPENSE' | 'INCOME' | 'TRANSFER' | 'DEPOSIT';

/** Знак перед суммой: доход и внесение — «+», расход — «−», перевод — без знака. */
export const signOf = (type: TxType) =>
	type === 'INCOME' || type === 'DEPOSIT' ? '+' : type === 'EXPENSE' ? '−' : '';

/** Что подставить в форму: пусто — новая операция, с id — редактирование. */
export type TxDraft = {
	id?: string;
	type?: TxType;
	amount?: number;
	categoryId?: string | null;
	accountId?: string;
	toAccountId?: string | null;
	occurredAt?: Date;
	note?: string | null;
	/** откуда запись — для подписи «Записано через Telegram в 12:09» */
	source?: TxSourceKind;
};

type Env = () => { tz: string; defaultAccountId: string | undefined };

/**
 * Состояние единого диалога «операция» — открыть его можно с любой страницы.
 * Живёт в контексте лейаута, а не в модуле: на сервере модуль общий для всех запросов.
 */
export class TxDialog {
	open = $state(false);
	id = $state<string | undefined>(undefined);
	type = $state<TxType>('EXPENSE');
	amount = $state('');
	categoryId = $state('');
	accountId = $state('');
	toAccountId = $state('');
	occurredAt = $state('');
	note = $state('');
	source = $state<TxSourceKind | undefined>(undefined);
	/** время записи, «12:09» — как было при открытии, правка даты его не меняет */
	time = $state('');

	#env: Env;

	constructor(env: Env) {
		this.#env = env;
	}

	show(d: TxDraft = {}) {
		const { tz, defaultAccountId } = this.#env();
		this.id = d.id;
		this.type = d.type ?? 'EXPENSE';
		this.amount = d.amount ? toInputAmount(d.amount) : '';
		this.categoryId = d.categoryId ?? '';
		this.accountId = d.accountId ?? defaultAccountId ?? '';
		this.toAccountId = d.toAccountId ?? '';
		this.occurredAt = toLocalInput(d.occurredAt ?? new Date(), tz);
		this.note = d.note ?? '';
		this.source = d.source;
		this.time = this.occurredAt.slice(11, 16);
		this.open = true;
	}
}

const KEY = Symbol('tx-dialog');

export const provideTxDialog = (env: Env) => setContext(KEY, new TxDialog(env));
export const useTxDialog = () => getContext<TxDialog>(KEY);
