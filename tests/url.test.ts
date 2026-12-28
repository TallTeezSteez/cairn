import { describe, expect, it } from 'vitest';
import { looksLikeUrl, normalizeUrl, ORDER_KEY, shortName, siteOf, urlKey } from '../shared/url.js';

describe('web addresses', () => {
  it('treats two spellings of one page as the same bookmark', () => {
    expect(urlKey('https://WWW.Example.com/a/?utm_source=x&b=2&a=1#top')).toBe('example.com/a?a=1&b=2');
    expect(urlKey('http://example.com/a')).toBe(urlKey('https://example.com/a/'));
    expect(urlKey('https://example.com/a?fbclid=123')).toBe('example.com/a');
    expect(urlKey('https://example.com/')).toBe('example.com');
  });
  it('keeps real differences apart', () => {
    expect(urlKey('https://example.com/a?id=1')).not.toBe(urlKey('https://example.com/a?id=2'));
    expect(urlKey('https://example.com/a')).not.toBe(urlKey('https://example.com/b'));
  });
  it('fills in a missing https://', () => {
    expect(normalizeUrl('example.com/a')).toBe('https://example.com/a');
    expect(normalizeUrl('  https://example.com  ')).toBe('https://example.com');
  });
  it('refuses things that are not web addresses', () => {
    for (const junk of ['not a link', '', 'javascript:alert(1)', 'file:///etc/passwd', 'mailto:a@b.com', 'https://user:pw@example.com', 'word'])
      expect(() => normalizeUrl(junk), junk).toThrow("That doesn't look like a web address.");
    expect(urlKey('not a link')).toBe('');
  });
  it('tells a link from search words', () => {
    expect(looksLikeUrl('hvacschool.com/defrost')).toBe(true);
    expect(looksLikeUrl('https://x.co')).toBe(true);
    expect(looksLikeUrl('heat pump defrost')).toBe(false);
    expect(looksLikeUrl('defrost')).toBe(false);
    expect(looksLikeUrl('v1.2')).toBe(false);
  });
  it('names the site', () => { expect(siteOf('https://www.gohunt.com/x')).toBe('gohunt.com'); });
  it('gives a short name to a page with no title', () => {
    expect(shortName('https://www.youtube.com/')).toBe('youtube.com');
    expect(shortName('https://mail.google.com/mail/u/0/?tab=rm#inbox')).toBe('mail.google.com/mail/u/0');
    expect(shortName('https://example.com/guides/set%20up/')).toBe('example.com/guides/set up');
  });
  it('knows which lists can have a hand-picked order', () => {
    for (const ok of ['favorites', 'inbox', 'all', 'c:0b9f7a52-6c1e-4d7e-9a53-3a1f0d2c4b5e', 'tag:heat pump']) expect(ORDER_KEY.test(ok), ok).toBe(true);
    for (const no of ['', 'trash', 'c:123', 'settings', 'tag:']) expect(ORDER_KEY.test(no), no).toBe(false);
  });
});
