// Settings kept on this device (the look, how the list is shown). One place: localStorage "cairn-settings-v1".
// A setting this version doesn't know (saved by a newer one) is left alone, not wiped.
import themes from '../../theme/themes.json';

export interface Theme { id: string; name: string; mode: 'dark' | 'light'; about: string; swatch: Record<string, string> }
export const THEMES = themes as Theme[];
export const findTheme = (id: string): Theme => THEMES.find((t) => t.id === id) ?? THEMES[0];

export type View = 'list' | 'cards' | 'compact';
export type Sort = 'saved' | 'title' | 'site' | 'custom';
export type CardSize = 's' | 'm' | 'l';
export interface Prefs {
  theme: string; lastDark: string; lastLight: string; view: View; cardSize: CardSize;
  /** The sort used where a list has no pick of its own. */
  sort: Sort;
  /** Each list remembers its own sort (keys as in filter.ts routeKey). */
  sortBy: Record<string, Sort>;
  foldCollections: string[]; showAllTags: boolean;
}

const KEY = 'cairn-settings-v1';
const DEFAULTS: Prefs = { theme: 'mocha', lastDark: 'mocha', lastLight: 'latte', view: 'list', cardSize: 'm', sort: 'saved', sortBy: {}, foldCollections: [], showAllTags: false };

let current: Prefs & Record<string, unknown> = { ...DEFAULTS };
try { current = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { /* first start or blocked storage */ }

const listeners = new Set<() => void>();
export const getPrefs = (): Prefs => current;
export const onPrefs = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

export function setPrefs(patch: Partial<Prefs>): void {
  current = { ...current, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* storage full or blocked: keep going */ }
  listeners.forEach((fn) => fn());
}

/** Switches the look: sets data-theme and data-mode on <html>, and remembers it as the last dark or last light one. */
export function applyTheme(id: string, remember = true): void {
  const t = findTheme(id);
  const el = document.documentElement;
  el.dataset.theme = t.id;
  el.dataset.mode = t.mode;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.swatch.ground);
  if (remember) setPrefs(t.mode === 'dark' ? { theme: t.id, lastDark: t.id } : { theme: t.id, lastLight: t.id });
}

/** Ctrl+Shift+L: flip between the last dark and the last light theme. */
export function flipTheme(): void {
  applyTheme(findTheme(current.theme).mode === 'dark' ? current.lastLight : current.lastDark);
}
