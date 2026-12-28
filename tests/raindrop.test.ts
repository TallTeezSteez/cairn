import { describe, expect, it } from 'vitest';
import { fromCsv, parseCsv } from '../shared/raindrop.js';

const CSV = '﻿id,title,note,excerpt,url,folder,tags,created,cover,highlights,favorite\r\n'
  + '1,"Heat pumps, explained","He said ""wow""\nsecond line",,https://example.com/hp,Work / HVAC,"hvac, heat-pump",2025-03-01T10:00:00.000Z,https://example.com/c.jpg,"Highlight:Frost builds on the fins\nNote:remember this",true\r\n'
  + '2,Elk odds,,,https://example.com/elk,Unsorted,,2025-04-01T10:00:00.000Z,,,false\r\n';

describe('Raindrop CSV', () => {
  it('keeps commas, quotes and new lines inside a field in one row', () => {
    const rows = fromCsv(CSV);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      url: 'https://example.com/hp', title: 'Heat pumps, explained', note: 'He said "wow"\nsecond line', folder: 'Work / HVAC',
      tags: ['hvac', 'heat-pump'], favorite: true, cover: 'https://example.com/c.jpg',
      highlights: [{ text: 'Frost builds on the fins', note: 'remember this' }],
    });
    expect(rows[1]).toMatchObject({ url: 'https://example.com/elk', folder: 'Unsorted', tags: [], favorite: false });
  });
  it('says so plainly when the file is not a Raindrop CSV', () => {
    expect(() => fromCsv('name,link\nA,https://a.com\n')).toThrow('This doesn\'t look like a Raindrop CSV (no "url" column).');
  });
  it('handles a last row with no new line and blank lines', () => {
    expect(parseCsv('a,b\n\n1,2')).toEqual([['a', 'b'], ['1', '2']]);
  });
});
