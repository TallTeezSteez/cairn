// Shapes shared by the site (src/) and the API (api/).

export const STATUSES = ['inbox', 'later', 'archive'] as const;
export type Status = (typeof STATUSES)[number];

/** One saved thing. `content` (the article text, markdown) only comes with GET /api/items?id=. */
export interface Item {
  id: string;
  url: string;
  title: string;
  site: string;
  author: string;
  published: string;
  saved_at: string;
  status: Status;
  /** 'article' = has readable text, 'bookmark' = just the link. */
  kind: 'article' | 'bookmark';
  favorite: boolean;
  collection_id: string | null;
  tags: string[];
  cover: string;
  excerpt: string;
  words: number;
  progress: number;
  note: string;
  remind_on: string | null;
  link_state: string | null;
  source: string;
  updated_at: string;
  deleted_at: string | null;
  content?: string;
}

export interface Collection {
  id: string;
  parent_id: string | null;
  name: string;
  color: string;
  sort: number;
  updated_at: string;
  deleted_at: string | null;
}

export interface Highlight {
  id: string;
  item_id: string | null;
  quote: string;
  note: string;
  color: string;
  source: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

/** One row of an import file (Raindrop CSV or a browser bookmarks file). */
export interface ImportRow {
  url: string;
  title: string;
  note?: string;
  excerpt?: string;
  cover?: string;
  /** Folder path, parts split by " / " or "/". Empty or "Unsorted" = Inbox. */
  folder?: string;
  tags?: string[];
  created?: string;
  favorite?: boolean;
  highlights?: { text: string; note?: string }[];
}

export interface SyncData {
  now: string;
  items: Item[];
  collections: Collection[];
  highlights: Highlight[];
  /** Hand-picked orders, one per list: "favorites", "inbox", "c:<collection id>", "tag:<tag>"… each a list of item ids, top first. */
  orders: Record<string, string[]>;
}

/** What the user may change on an item. */
export interface ItemPatch {
  status?: Status;
  favorite?: boolean;
  collection_id?: string | null;
  tags?: string[];
  title?: string;
  note?: string;
  remind_on?: string | null;
  progress?: number;
  deleted?: boolean;
}

export const cleanTags = (tags: unknown): string[] => {
  const list = Array.isArray(tags) ? tags : String(tags ?? '').split(',');
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const t = String(raw).trim().replace(/^#/, '').replace(/\s+/g, ' ').slice(0, 60);
    const k = t.toLowerCase();
    if (t && !seen.has(k)) { seen.add(k); out.push(t); }
  }
  return out.slice(0, 30);
};
