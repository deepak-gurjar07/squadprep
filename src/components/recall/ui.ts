/**
 * Shared class strings for the Recall page — kept in one place so the four
 * tabs stay visually identical. All values are the site's design tokens.
 *
 * OLIVE_TEXT: the brand olive (--secondary) is dark enough in dark mode that
 * small text needs a lifted variant to stay readable on the navy canvas.
 */
export const OLIVE_TEXT = 'text-secondary dark:text-[hsl(70_40%_52%)]';

export const PANEL = 'mb-4 rounded-xl border border-border bg-card p-5';
export const PANEL_H3 = 'font-heading text-lg font-semibold text-heading';
export const PANEL_SUB = 'mt-1 mb-4 text-[13px] leading-relaxed text-muted-foreground';

export const SELECT_CLS =
  'h-9 max-w-full rounded-md border border-input bg-card px-3 text-sm font-medium text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring';

export const FIELD_LABEL = 'mb-1.5 block text-xs font-bold tracking-wide text-heading';

export const NOTE = `rounded-lg border border-secondary/25 bg-secondary/10 px-3.5 py-3 text-[12.5px] leading-relaxed text-foreground [&_b]:text-heading`;

export const BADGE = `whitespace-nowrap rounded-md border border-secondary/25 bg-secondary/10 px-2.5 py-1 text-[11px] font-bold tracking-wide ${OLIVE_TEXT}`;

export const MINI = 'rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors';
export const MINI_DEFAULT = `${MINI} border-border bg-card text-foreground hover:border-secondary/50 hover:text-secondary dark:hover:text-[hsl(70_40%_52%)]`;
export const MINI_GO = `${MINI} border-transparent bg-primary text-primary-foreground hover:bg-primary/90`;
export const MINI_DANGER = `${MINI} border-border bg-card text-destructive hover:border-destructive`;

/** Inline styling for rich() output (strong/em/code) inside answers. */
export const RICH_BODY =
  '[&_strong]:font-bold [&_strong]:text-primary [&_em]:italic [&_em]:text-heading [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:font-mono [&_code]:text-[0.88em] [&_code]:text-heading';
export const RICH_NEUTRAL =
  '[&_strong]:font-bold [&_em]:italic [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:font-mono [&_code]:text-[0.88em]';
