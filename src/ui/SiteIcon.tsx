// The picture at the start of a bookmark: its cover if it has one, else the site's own icon, else the site's first letter.
// Icons come through Cairn's own /api/icon (which finds the sharpest one a site has). A small icon is shown small,
// never stretched. A site with no icon is remembered on this device for two weeks, so the list doesn't keep asking.
import { useEffect, useState } from 'react';
import type { Item } from '../../shared/types.js';

const KEY = 'cairn-icons-v2';
const RETRY_MS = 14 * 86_400_000;
let none: Record<string, number> = {};
try { none = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { /* first start or blocked storage */ }

function rememberNone(host: string): void {
  none[host] = Date.now();
  const keys = Object.keys(none);
  if (keys.length > 3000) for (const k of keys.slice(0, keys.length - 3000)) delete none[k];
  try { localStorage.setItem(KEY, JSON.stringify(none)); } catch { /* storage full: it just asks again next time */ }
}

const hostOf = (url: string): string => { try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? u.hostname.toLowerCase() : ''; } catch { return ''; } };
const hasIcon = (host: string): boolean => !!host && !(none[host] && Date.now() - none[host] < RETRY_MS);

export function SiteIcon({ item, size }: { item: Item; size: 'row' | 'card' | 'mini' }) {
  const host = hostOf(item.url);
  const start = (): 'cover' | 'site' | 'none' => (item.cover && size !== 'mini' ? 'cover' : hasIcon(host) ? 'site' : 'none');
  const [show, setShow] = useState(start);
  const [small, setSmall] = useState(false);
  useEffect(() => { setShow(start()); setSmall(false); }, [item.id, item.cover, host, size]);

  const failed = () => {
    if (show === 'cover') setShow(hasIcon(host) ? 'site' : 'none');
    else { rememberNone(host); setShow('none'); }
  };

  const letter = (item.site || item.title || '?').replace(/^www\./, '')[0]?.toUpperCase() ?? '?';
  return <div className={`thumb thumb-${size} ${show === 'cover' ? '' : 'thumb-site'} ${small ? 'icon-small' : ''}`} aria-hidden="true">
    {show === 'none' ? <span>{letter}</span>
      : <img key={show} src={show === 'cover' ? item.cover : `/api/icon?host=${encodeURIComponent(host)}`} alt="" loading="lazy" referrerPolicy="no-referrer" draggable={false}
          onError={failed} onLoad={(e) => { if (show === 'site') setSmall(e.currentTarget.naturalWidth < 48); }} />}
  </div>;
}
