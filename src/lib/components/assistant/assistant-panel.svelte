<script lang="ts">
	/**
	 * Помощник справа. Часть страницы:
	 * на всю высоту, тот же фон, без тени и скруглений, от страницы отделён
	 * линией 1 px. Ширина 380 px, уже 900 px — на весь экран. Закрывается
	 * крестиком, Escape или той же иконкой в хедере; разговор сохраняется.
	 *
	 * Начало — приветствие и четыре вопроса (порядок зависит от страницы).
	 * Поле ввода — как в Claude: прямоугольник со скруглением 14, слева «+»
	 * (меню с готовыми вопросами), справа микрофон и отправка. Enter отправляет,
	 * Shift + Enter переносит строку; пока идёт ответ, вместо отправки —
	 * «Остановить». Микрофон — голосовой ввод: продиктованное появляется в поле,
	 * отправляет человек сам. Пролистал разговор вверх — над полем появляется
	 * стрелка, она возвращает вниз.
	 *
	 * Ширина — тянется за левый край (как Resizable в shadcn-svelte): навёл —
	 * курсор «⇹», линия подсвечивается цветом primary, посередине ручка. От 340 до 560 px и не
	 * больше 45 % окна; двойной щелчок по краю — снова 380. С клавиатуры: Tab
	 * на край, стрелки — шире или уже. Ширина запоминается в браузере.
	 *
	 * Размеры: верх 44, текст 15/21, готовые вопросы 36, поле 44. На телефоне
	 * всё, во что попадают пальцем, — 44, текст в поле — 16.
	 */
	import { page } from '$app/state';
	import { onMount, tick } from 'svelte';
	import { ASSISTANT_WIDTH, clampWidth, useAssistant } from '$lib/assistant.svelte';
	import { MAX_QUESTION, pagePresets, presetText, type Preset } from '$lib/assistant';
	import { Dictation } from '$lib/dictation.svelte';
	import { DropdownMenu } from 'bits-ui';
	import { menuContent, menuItem } from '$lib/ui';
	import * as Marker from '$lib/components/ui/marker/index.js';
	import AnswerView from './answer-view.svelte';

	let {
		name,
		month
	}: {
		/** имя для приветствия — только здесь, в браузере; ИИ его не получает */
		name: string | null;
		/** месяц, который открыт на странице: «Подведи итог декабря» */
		month: string;
	} = $props();

	const assistant = useAssistant();
	const dictation = new Dictation();

	let draft = $state('');
	let field = $state<HTMLTextAreaElement | null>(null);
	let log = $state<HTMLElement | null>(null);
	let feed = $state<HTMLElement | null>(null);
	let panel = $state<HTMLElement | null>(null);
	/** стрелка «вниз» над полем: разговор пролистан вверх */
	let away = $state(false);
	/** пока разговор сам едет вниз, стрелку не показываем — иначе она мигнёт */
	let followUntil = 0;

	// ── Ширина: тянут за левый край ─────────────────────────────────────
	let viewport = $state(1440);
	const width = $derived(clampWidth(assistant.width, viewport));
	const maxWidth = $derived(clampWidth(ASSISTANT_WIDTH.max, viewport));
	let drag: { x: number; from: number } | null = null;

	function startResize(event: PointerEvent) {
		if (event.button !== 0) return;
		event.preventDefault();
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		drag = { x: event.clientX, from: width };
		assistant.resizing = true;
		document.documentElement.classList.add('col-resizing');
	}

	function moveResize(event: PointerEvent) {
		// чат справа: тянут влево — шире
		if (drag) assistant.width = clampWidth(drag.from + drag.x - event.clientX, viewport);
	}

	function endResize() {
		if (!drag) return;
		drag = null;
		assistant.resizing = false;
		document.documentElement.classList.remove('col-resizing');
		assistant.saveWidth();
	}

	function resizeKey(event: KeyboardEvent) {
		const step = event.shiftKey ? 60 : 20;
		const next =
			event.key === 'ArrowLeft'
				? width + step
				: event.key === 'ArrowRight'
					? width - step
					: event.key === 'Home'
						? ASSISTANT_WIDTH.min
						: event.key === 'End'
							? maxWidth
							: event.key === 'Enter'
								? ASSISTANT_WIDTH.base
								: null;
		if (next === null) return;
		event.preventDefault();
		assistant.width = clampWidth(next, viewport);
		assistant.saveWidth();
	}

	onMount(() => {
		dictation.detect();
		// ответ вырос (раскрыли «Как посчитано») или поле стало выше — пересчитать
		const resize = new ResizeObserver(() => measure());
		if (log) resize.observe(log);
		if (feed) resize.observe(feed);
		return () => resize.disconnect();
	});

	const presets = $derived(pagePresets(page.url.pathname));
	const ready = $derived(draft.trim().length > 0);
	const desktop = () => matchMedia('(min-width: 900px)').matches;

	const ICONS: Record<Preset, string> = {
		summary: 'M6 3.5h12v17l-3-2-3 2-3-2-3 2zM9.5 8.5h5M9.5 12.5h5',
		days: 'M5 20v-7M12 20V5M19 20v-10',
		top: 'M12 3a9 9 0 1 0 9 9h-9zM15.5 3.7a9 9 0 0 1 4.8 4.8h-4.8z',
		left: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7.5V12l3 2',
		report: 'M7 3.5h7l4 4v13H7zM14 3.5v4h4M10 16.5v-3M13 16.5v-6M16 16.5v-1.5'
	};

	function ask(text: string, preset?: Preset) {
		dictation.abort();
		assistant.ask({ text, preset, month: preset ? month : undefined });
	}

	function submit(event?: SubmitEvent) {
		event?.preventDefault();
		if (!ready || assistant.busy) return;
		ask(draft);
		draft = '';
		void tick().then(grow);
	}

	function onkeydown(event: KeyboardEvent) {
		if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
		event.preventDefault();
		submit();
	}

	/** Поле растёт вместе с текстом — до шести строк, дальше прокрутка. */
	function grow() {
		if (!field) return;
		field.style.height = 'auto';
		field.style.height = `${Math.min(field.scrollHeight, 140)}px`;
	}

	/** Далеко ли до конца разговора: дальше 80 px — показываем стрелку. */
	function measure() {
		if (!log) return;
		const gap = log.scrollHeight - log.scrollTop - log.clientHeight;
		away = gap > 80 && performance.now() > followUntil;
	}

	/** Вниз, к последнему сообщению; плавно, если человек не просил меньше движения. */
	function toBottom() {
		if (!log) return;
		const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
		followUntil = performance.now() + 700;
		away = false;
		log.scrollTo({ top: log.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
		setTimeout(measure, 720);
	}

	/** Микрофон: первое нажатие — слушаем, второе — заканчиваем. */
	function toggleVoice() {
		if (dictation.listening) {
			dictation.stop();
			return;
		}
		dictation.start(
			draft,
			(text) => {
				draft = text;
				void tick().then(grow);
			},
			// договорили — можно сразу поправить текст или нажать Enter
			() => {
				if (desktop()) field?.focus();
			}
		);
	}

	function newChat() {
		dictation.abort();
		assistant.reset();
		draft = '';
		void tick().then(() => {
			grow();
			field?.focus();
		});
	}

	// новое сообщение или «думаю» — листаем вниз
	$effect(() => {
		void assistant.messages.length;
		void assistant.busy;
		void tick().then(toBottom);
	});

	// открыли — сразу можно печатать (на компьютере; на телефоне клавиатура не выскакивает сама);
	// закрыли — микрофон выключаем, фокус обратно на кнопку в хедере
	let wasOpen = false;
	$effect(() => {
		const open = assistant.open;
		if (open === wasOpen) return;
		wasOpen = open;
		if (open) {
			if (desktop()) setTimeout(() => field?.focus(), 60);
		} else {
			dictation.abort();
			if (panel?.contains(document.activeElement))
				document.querySelector<HTMLElement>('[aria-controls="assistant"]')?.focus();
		}
	});

	function onWindowKey(event: KeyboardEvent) {
		if (!assistant.open || event.key !== 'Escape' || event.defaultPrevented) return;
		// Escape во время диктовки заканчивает её, а не закрывает чат
		if (dictation.listening) {
			event.preventDefault();
			dictation.stop();
			return;
		}
		// Escape внутри окна или меню закрывает их, а не чат
		if (
			document.querySelector('[role="dialog"][data-state="open"], [role="menu"][data-state="open"]')
		)
			return;
		assistant.close();
	}

	/** Кнопка вверху: видно кружок 28, нажать можно на 36 (на телефоне 44). */
	const round =
		'grid size-9 shrink-0 place-items-center text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:[&>span]:ring-2 focus-visible:[&>span]:ring-ring/50 max-sm:size-11';
	const roundInner =
		'grid size-7 place-items-center rounded-full bg-fill transition-transform active:scale-95';
	/** Кнопка в поле: кружок 32 в зоне 36 (на телефоне 44). */
	const fieldButton =
		'grid size-9 shrink-0 place-items-center outline-none disabled:cursor-default focus-visible:[&>span]:ring-2 focus-visible:[&>span]:ring-ring/50 max-sm:size-11';
	const fieldInner =
		'grid size-8 place-items-center rounded-full transition-[transform,background-color,color] active:scale-95';
	/** «+» и микрофон: светлая иконка без подложки, подложка — при наведении */
	const fieldPlain = `${fieldInner} text-foreground hover:bg-foreground/[0.07]`;
</script>

<svelte:window onkeydown={onWindowKey} bind:innerWidth={viewport} />

{#if assistant.open}
	<!-- край чата: тянуть влево — шире, вправо — уже. Полоса 9 px по всей высоте
	     (видна линия 1 px), навёл — линия ярче и ручка посередине -->
	<div class="relative hidden w-0 shrink-0 min-[900px]:block">
		<!-- разделитель с фокусом и aria-valuenow — шаблон WAI-ARIA «Window Splitter», он интерактивный -->
		<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
		<div
			role="separator"
			aria-orientation="vertical"
			aria-label="Ширина Помощника"
			aria-controls="assistant"
			aria-valuenow={width}
			aria-valuemin={ASSISTANT_WIDTH.min}
			aria-valuemax={maxWidth}
			tabindex="0"
			title="Потяни, чтобы изменить ширину. Двойной щелчок — как было"
			class="group/edge absolute inset-y-0 -left-[4px] z-30 w-[9px] cursor-col-resize touch-none outline-none"
			onpointerdown={startResize}
			onpointermove={moveResize}
			onpointerup={endResize}
			onpointercancel={endResize}
			onlostpointercapture={endResize}
			ondblclick={() => {
				assistant.width = ASSISTANT_WIDTH.base;
				assistant.saveWidth();
			}}
			onkeydown={resizeKey}
		>
			<span
				class="absolute inset-y-0 left-[4px] w-px transition-[background-color,width,left] duration-150 group-hover/edge:left-[3.5px] group-hover/edge:w-[2px] group-hover/edge:bg-primary group-hover/edge:delay-100 group-focus-visible/edge:left-[3px] group-focus-visible/edge:w-[3px] group-focus-visible/edge:bg-ring {assistant.resizing
					? 'left-[3.5px]! w-[2px]! bg-primary!'
					: ''}"
			></span>
			<span
				class="absolute top-1/2 left-[4.5px] h-9 w-[5px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-background bg-primary opacity-0 transition-opacity duration-150 group-hover/edge:opacity-100 group-hover/edge:delay-100 group-focus-visible/edge:opacity-100 {assistant.resizing
					? 'opacity-100!'
					: ''}"
			></span>
		</div>
	</div>
{/if}

<aside
	bind:this={panel}
	id="assistant"
	class="assistant"
	data-open={assistant.open}
	aria-label="Помощник"
	inert={!assistant.open}
	data-resizing={assistant.resizing || undefined}
	style:--assistant-width="{width}px"
>
	<section
		class="flex h-full w-full flex-col bg-background text-[15px] leading-[21px] min-[900px]:w-(--assistant-width) min-[900px]:border-l min-[900px]:border-border"
	>
		<!-- верх 44 px, на одном уровне с хедером (на телефоне кнопки 44) -->
		<div
			class="grid h-11 shrink-0 grid-cols-[36px_1fr_36px] items-center px-1.5 max-sm:h-13 max-sm:grid-cols-[44px_1fr_44px]"
		>
			<span>
				{#if assistant.messages.length}
					<button
						type="button"
						class={round}
						aria-label="Новый разговор"
						title="Новый разговор"
						onclick={newChat}
					>
						<span class={roundInner}>
							<svg
								aria-hidden="true"
								width="15"
								height="15"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
								stroke-linecap="round"
								stroke-linejoin="round"
							>
								<path
									d="M12.5 5H7a2.5 2.5 0 0 0-2.5 2.5V17A2.5 2.5 0 0 0 7 19.5h9.5A2.5 2.5 0 0 0 19 17v-5.5M10 14l.6-2.6L18 4a1.4 1.4 0 0 1 2 2l-7.4 7.4z"
								/>
							</svg>
						</span>
					</button>
				{/if}
			</span>
			<h2 class="m-0 text-center text-[14px] leading-5 font-semibold">Помощник</h2>
			<button
				type="button"
				class={round}
				aria-label="Закрыть"
				title="Закрыть"
				onclick={() => assistant.close()}
			>
				<span class={roundInner}>
					<svg
						aria-hidden="true"
						width="15"
						height="15"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
					>
						<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
					</svg>
				</span>
			</button>
		</div>

		<div class="relative flex min-h-0 flex-1 flex-col">
			<div
				bind:this={log}
				role="log"
				aria-live="polite"
				onscroll={measure}
				class="flex min-h-0 flex-1 [scrollbar-width:thin] flex-col overflow-y-auto overscroll-contain"
			>
				<div bind:this={feed} class="flex shrink-0 grow flex-col gap-[18px] px-4 pt-2 pb-4">
					{#if !assistant.messages.length}
						<!-- начало: приветствие и четыре вопроса -->
						<div class="assistant-in my-auto flex flex-col gap-3">
							<h3 class="m-0 text-[20px] leading-[25px] font-semibold tracking-[-0.025em]">
								<span class="text-soft">{name ? `Привет, ${name}.` : 'Привет.'}</span><br />Что
								посмотрим?
							</h3>
							<div class="overflow-hidden rounded-[12px] bg-block">
								{#each presets as preset, i (preset)}
									<button
										type="button"
										class="flex min-h-9 w-full items-center gap-2.5 px-3 text-left text-[14px] leading-5 transition-colors outline-none hover:bg-fill focus-visible:bg-fill max-sm:min-h-11"
										onclick={() => ask(presetText(preset, month), preset)}
									>
										<svg
											aria-hidden="true"
											width="16"
											height="16"
											viewBox="0 0 24 24"
											fill="none"
											stroke="currentColor"
											stroke-width="1.7"
											stroke-linecap="round"
											stroke-linejoin="round"
											class="shrink-0 text-muted-foreground"
										>
											<path d={ICONS[preset]} />
										</svg>
										<span
											class="flex min-h-9 flex-1 items-center max-sm:min-h-11 {i
												? 'shadow-[inset_0_1px_0_var(--border)]'
												: ''}"
										>
											{presetText(preset, month)}
										</span>
									</button>
								{/each}
							</div>
						</div>
					{/if}

					{#each assistant.messages as message (message.id)}
						{#if message.kind === 'question'}
							<p
								class="assistant-in m-0 max-w-[85%] self-end rounded-[17px] bg-fill px-3 py-1.5 [overflow-wrap:anywhere] whitespace-pre-wrap"
							>
								{message.text}
							</p>
						{:else if message.kind === 'answer'}
							<AnswerView
								answer={message.answer}
								disabled={assistant.busy}
								onask={(text) => ask(text)}
							/>
						{:else if message.kind === 'error'}
							<div
								class="assistant-in flex flex-col items-start gap-1 rounded-[12px] bg-block px-3 py-2.5"
							>
								<p class="m-0 text-[14px] leading-5 text-pretty">{message.text}</p>
								<button
									type="button"
									class="-mb-1.5 inline-flex min-h-8 items-center text-[15px] font-medium text-link transition-opacity outline-none hover:opacity-80 focus-visible:underline disabled:opacity-50 max-sm:min-h-11"
									disabled={assistant.busy}
									onclick={() => assistant.retry(message.id)}
								>
									Повторить
								</button>
							</div>
						{:else}
							<!-- ответ остановлен — пометка в разговоре (Marker) -->
							<Marker.Root class="assistant-in">
								<Marker.Icon>
									<svg
										viewBox="0 0 24 24"
										fill="none"
										stroke="currentColor"
										stroke-width="2"
										stroke-linecap="round"
										stroke-linejoin="round"
									>
										<rect x="6.5" y="6.5" width="11" height="11" rx="2" />
									</svg>
								</Marker.Icon>
								<Marker.Content>Ответ остановлен</Marker.Content>
							</Marker.Root>
						{/if}
					{/each}

					{#if assistant.busy}
						<!-- идёт ответ: точки и бегущая по тексту волна (Marker со статусом) -->
						<Marker.Root role="status">
							<Marker.Icon class="gap-1">
								<span class="assistant-dot size-1.5 rounded-full bg-current"></span>
								<span class="assistant-dot size-1.5 rounded-full bg-current [animation-delay:.15s]"
								></span>
								<span class="assistant-dot size-1.5 rounded-full bg-current [animation-delay:.3s]"
								></span>
							</Marker.Icon>
							<Marker.Content class="shimmer">{assistant.status}</Marker.Content>
						</Marker.Root>
					{/if}
				</div>
			</div>

			<!-- пролистал вверх — стрелка над полем: кружок 36 (нажать можно на 44) -->
			<button
				type="button"
				class="absolute bottom-2 left-1/2 grid size-9 -translate-x-1/2 place-items-center rounded-full bg-popover text-foreground shadow-[0_4px_14px_rgba(0,0,0,0.12)] ring-1 ring-black/[0.08] transition-[opacity,translate] duration-200 outline-none after:absolute after:-inset-1 focus-visible:ring-2 focus-visible:ring-ring/50 motion-reduce:transition-none dark:shadow-[0_4px_14px_rgba(0,0,0,0.45)] dark:ring-white/[0.07] {away
					? ''
					: 'pointer-events-none translate-y-1.5 opacity-0'}"
				inert={!away}
				aria-label="Пролистать вниз"
				title="Пролистать вниз"
				onclick={() => {
					toBottom();
					if (desktop()) field?.focus({ preventScroll: true });
				}}
			>
				<svg
					aria-hidden="true"
					width="16"
					height="16"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					<path d="M12 5v14M6 13l6 6 6-6" />
				</svg>
			</button>
		</div>

		<form
			class="flex shrink-0 flex-col gap-1.5 px-2.5 pt-1 pb-[max(10px,env(safe-area-inset-bottom))]"
			onsubmit={submit}
		>
			<!-- поле как в Claude: 44 px, скругление 14; рамка светлеет в фокусе -->
			<div
				class="flex min-h-11 items-end rounded-[14px] border bg-composer p-[3px] shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-colors max-sm:min-h-12 max-sm:rounded-[16px] max-sm:p-px {dictation.listening
					? 'border-foreground/50'
					: 'border-composer-line has-[textarea:focus-visible]:border-composer-focus'}"
			>
				<!-- «+» — готовые вопросы в любой момент разговора -->
				<DropdownMenu.Root>
					<DropdownMenu.Trigger
						class="group/plus {fieldButton}"
						aria-label="Готовые вопросы"
						title="Готовые вопросы"
						disabled={assistant.busy}
					>
						<span
							class="{fieldPlain} group-disabled/plus:opacity-40 group-data-[state=open]/plus:bg-foreground/[0.07]"
						>
							<svg
								aria-hidden="true"
								width="20"
								height="20"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="1.8"
								stroke-linecap="round"
							>
								<path d="M12 4.5v15M4.5 12h15" />
							</svg>
						</span>
					</DropdownMenu.Trigger>
					<DropdownMenu.Portal>
						<DropdownMenu.Content
							side="top"
							align="start"
							sideOffset={8}
							class="{menuContent} w-[min(280px,calc(100vw-24px))]"
						>
							{#each presets as preset (preset)}
								<DropdownMenu.Item
									class={menuItem}
									onSelect={() => ask(presetText(preset, month), preset)}
								>
									<svg
										aria-hidden="true"
										viewBox="0 0 24 24"
										fill="none"
										stroke="currentColor"
										stroke-width="1.7"
										stroke-linecap="round"
										stroke-linejoin="round"
									>
										<path d={ICONS[preset]} />
									</svg>
									{presetText(preset, month)}
								</DropdownMenu.Item>
							{/each}
						</DropdownMenu.Content>
					</DropdownMenu.Portal>
				</DropdownMenu.Root>

				<textarea
					bind:this={field}
					bind:value={draft}
					oninput={grow}
					{onkeydown}
					rows="1"
					maxlength={MAX_QUESTION}
					readonly={dictation.listening}
					aria-label="Вопрос помощнику"
					placeholder={dictation.listening
						? 'Говори — текст появится здесь'
						: 'Спроси о своих деньгах'}
					class="h-9 min-w-0 flex-1 resize-none border-0 bg-transparent py-2 pr-1 pl-[5px] text-[14px] leading-5 text-foreground outline-none placeholder:text-soft max-sm:h-11 max-sm:py-3 max-sm:text-[16px]"
				></textarea>

				{#if dictation.supported}
					<!-- голосовой ввод: нажал — слушаем, ещё раз — готово -->
					<button
						type="button"
						class={fieldButton}
						aria-label="Голосовой ввод"
						aria-pressed={dictation.listening}
						title={dictation.listening ? 'Закончить диктовку' : 'Голосовой ввод'}
						onclick={toggleVoice}
					>
						<span
							class={dictation.listening
								? `${fieldInner} assistant-listen bg-foreground text-background`
								: fieldPlain}
						>
							<svg
								aria-hidden="true"
								width="18"
								height="18"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="1.8"
								stroke-linecap="round"
								stroke-linejoin="round"
							>
								{#if dictation.listening}
									<path d="M8.5 8.5h7v7h-7z" />
								{:else}
									<path
										d="M12 3.5a3 3 0 0 0-3 3V12a3 3 0 0 0 6 0V6.5a3 3 0 0 0-3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5v3"
									/>
								{/if}
							</svg>
						</span>
					</button>
				{/if}

				{#if assistant.busy}
					<button
						type="button"
						class="{fieldButton} assistant-pop"
						aria-label="Остановить"
						title="Остановить"
						onclick={() => assistant.stop()}
					>
						<span class="{fieldInner} bg-foreground text-background">
							<svg
								aria-hidden="true"
								width="16"
								height="16"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="2.4"
								stroke-linecap="round"
								stroke-linejoin="round"
							>
								<path d="M8 8h8v8H8z" />
							</svg>
						</span>
					</button>
				{:else}
					<!-- пустое поле — серая стрелка, есть текст — белый кружок -->
					<button
						type="submit"
						class={fieldButton}
						aria-label="Отправить"
						title="Отправить"
						disabled={!ready || dictation.listening}
					>
						<span
							class="{fieldInner} {ready && !dictation.listening
								? 'bg-foreground text-background'
								: 'text-soft'}"
						>
							<svg
								aria-hidden="true"
								width="16"
								height="16"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="2.4"
								stroke-linecap="round"
								stroke-linejoin="round"
							>
								<path d="M12 19V5M6 11l6-6 6 6" />
							</svg>
						</span>
					</button>
				{/if}
			</div>
			<p
				class="m-0 text-center text-[12px] leading-4 {dictation.error
					? 'text-warn'
					: 'text-muted-foreground'}"
				aria-live="polite"
			>
				{#if dictation.error}
					{dictation.error}
				{:else if dictation.listening}
					Слушаю. Нажми на кнопку ещё раз, когда договоришь
				{:else}
					Может ошибаться, сверяй важные суммы
				{/if}
			</p>
		</form>
	</section>
</aside>
