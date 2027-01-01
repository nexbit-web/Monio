/**
 * Классы дизайн-системы — одним местом, чтобы страницы не разъезжались.
 * Размеры — компактные: основной текст 14,
 * кнопка 32, поле 36, блок со скруглением 12.
 *
 * Телефон (уже 640 px) читает так же мелко, но нажимает крупно: всё, во что
 * попадают пальцем, — 44 px, текст в полях — 16 (иначе iPhone приближает
 * страницу). Поэтому базовые классы — телефонные, а `sm:` — компьютерные.
 */

/** Заголовок крупного экрана (вход, ошибка): 22 px, 600. */
export const h1 = 'text-[22px] leading-[1.25] font-semibold tracking-[-0.02em]';

/** Заголовок блока: 15 px, 600. */
export const h2 = 'text-[15px] leading-5 font-semibold';

/** Блок, таблица: серая подложка, скругление 12. */
export const block = 'rounded-[12px] bg-block';

/** Подпись под блоком или над ним: 13 px, второстепенный цвет. */
export const note = 'text-[13px] leading-5 text-muted-foreground';

const button =
	'inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full px-4 text-[14px] leading-5 whitespace-nowrap transition-colors outline-none select-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none sm:h-8 sm:px-3.5 [&_svg]:size-4 [&_svg]:shrink-0';

/** Главная кнопка — синяя. На странице не больше одной. */
export const primaryButton = `${button} bg-primary font-semibold text-primary-foreground hover:bg-primary-hover disabled:bg-fill disabled:text-muted-foreground`;

/** Серая кнопка. */
export const grayButton = `${button} bg-fill font-medium text-foreground hover:bg-fill-hover disabled:text-muted-foreground`;

/** Кнопка в окне: 36 px (на телефоне 44), 14/600, во всю ширину. */
export const dialogButton =
	'inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-primary px-4 text-[14px] leading-5 font-semibold text-primary-foreground transition-colors outline-none select-none hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-2 focus-visible:ring-offset-popover disabled:pointer-events-none disabled:bg-fill disabled:text-muted-foreground sm:h-9';

/** Ссылка-действие синим текстом: «Все операции», «Скачать CSV». */
export const linkButton =
	'inline-flex min-h-11 items-center text-[14px] text-link transition-opacity outline-none hover:opacity-80 focus-visible:underline sm:min-h-8';

/** Круглая кнопка-значок 32 × 32 (на телефоне 44): «⋯», крестик окна. */
export const iconButton =
	'grid size-11 shrink-0 place-items-center rounded-full text-foreground transition-colors outline-none hover:bg-fill focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-30 sm:size-8 [&_svg]:size-4';

/** Поле ввода: серое, скругление 8, 36 px (на телефоне 44 и текст 16). */
export const field =
	'h-11 w-full min-w-0 rounded-[8px] border-0 bg-fill px-2.5 text-[16px] text-foreground transition-shadow outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-60 aria-invalid:ring-2 aria-invalid:ring-warn/60 sm:h-9 sm:text-[14px]';

/**
 * Крупная сумма в окнах: 40 px, 600, −0,04em. Длинное число мельчает, чтобы
 * влезало целиком. Строка поля — постоянной высоты, окно не прыгает.
 * Высота строки 1,2: при 1,1 цифрам Inter не хватало 2 px по высоте, и
 * колёсико мыши прокручивало их внутри поля.
 */
export const bigAmount = (length: number) =>
	`leading-[1.2] font-semibold tracking-[-0.04em] tabular-nums ${
		length <= 7 ? 'text-[40px]' : length <= 10 ? 'text-[32px]' : 'text-[26px]'
	}`;
export const bigAmountRow = 'flex h-11 items-center justify-center gap-2';

/** Серая группа строк в окне (Категория, Счёт, Дата…), строки делит цвет окна. Скругление 10. */
export const fieldGroup = 'divide-y divide-popover overflow-hidden rounded-[10px] bg-fill';

/** Строка в такой группе: подпись слева, значение справа, 36 px (на телефоне 44). Правый отступ — свой: у списка 8, у поля 12. */
export const fieldRow =
	'flex min-h-11 items-center justify-between gap-4 pl-3 text-[14px] text-muted-foreground sm:min-h-9';

/** Пункт выпадающего меню: 32 px (на телефоне 44), скругление 8. */
export const menuItem =
	'flex min-h-11 cursor-default items-center gap-2.5 rounded-[8px] px-2.5 text-[14px] text-foreground outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 data-highlighted:bg-menu-hover sm:min-h-8 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground';

/** Само меню: 200 px, скругление 12, отступ внутри 4, мягкая тень. В тёмной теме #303030 с рамкой, как меню Claude. */
export const menuContent =
	'z-50 min-w-[200px] rounded-[12px] bg-menu p-1 text-popover-foreground shadow-[0_12px_40px_rgba(0,0,0,0.25)] outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 dark:ring-1 dark:ring-menu-line';

/** Плашка-заглушка, пока грузится. Скругление — своё у каждой. */
export const bone = 'animate-pulse bg-fill motion-reduce:animate-none';
