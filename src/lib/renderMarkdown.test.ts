import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderMarkdown } from './renderMarkdown.ts';

test('removes active content', () => {
  const attacks = [
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '<svg onload=alert(1)><script>alert(1)</script></svg>',
    '<iframe src="https://evil.example"></iframe>',
    '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
    '[x](javascript:alert(1))',
    '<a href="JaVa&#x09;script:alert(1)">x</a>',
    '<a href="data:text/html,<script>alert(1)</script>">x</a>',
    '![x](data:image/svg+xml;base64,PHN2Zz4=)',
    '<form action="https://evil.example"><input name=password><button>Go</button></form>',
    '<style>body{display:none}</style>',
    '<p style="position:fixed;inset:0" onclick="alert(1)">x</p>',
    '<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>',
    '<meta http-equiv="refresh" content="0;url=https://evil.example">',
  ];
  for (const attack of attacks) {
    const html = renderMarkdown(attack);
    assert.doesNotMatch(
      html,
      /<(script|svg|math|iframe|form|input|button|style|meta)|<[^>]*\s(on\w+|style|srcdoc)\s*=|(href|src)="\s*(javascript|data):/i,
      `${attack} -> ${html}`,
    );
  }
});

test('keeps ordinary markdown', () => {
  const html = renderMarkdown(
    [
      '# Title', '', '**bold** ~~gone~~ [link](https://example.com "t") [rel](/hire/) [jump](#title)', '',
      '![alt](https://example.com/a.png)', '', '```js', 'if (a < b) {}', '```', '',
      '| a | b |', '| :- | -: |', '| 1 | 2 |', '', '3. three', '', '- [x] done',
    ].join('\n'),
  );
  for (const expected of [
    '<h1 id="title">Title</h1>', '<strong>bold</strong>', '<del>gone</del>',
    '<a href="https://example.com" title="t">link</a>', '<a href="/hire/">rel</a>', '<a href="#title">jump</a>',
    '<img src="https://example.com/a.png" alt="alt" />', '<code class="language-js">if (a &lt; b) {}',
    '<th align="left">a</th>', '<td align="right">2</td>', '<ol start="3">', 'type="checkbox"',
  ]) {
    assert.ok(html.includes(expected), `missing ${expected} in ${html}`);
  }
});

test('handles empty content', () => {
  assert.equal(renderMarkdown(null), '');
  assert.equal(renderMarkdown(''), '');
});
