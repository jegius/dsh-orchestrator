/** lookup_info HTML→text contract: raw-text/template scanning, O(n) entities, malformed numeric refs, dropped-element scope. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { HTML_INPUT_LIMIT_CHARS, HTML_OUTPUT_LIMIT_CHARS, htmlToText } from '../src/core/lookup-html.ts'

await test('raw-text script/style: < inside JS/CSS does not swallow the closing tag or following text', () => {
  assert.equal(htmlToText('<script>if (a<b) f()</script>tail'), 'tail')
  assert.equal(htmlToText('<script>if (a < b) f()</script>after'), 'after')
  assert.equal(htmlToText('<script>var s = "<div>"; x()</script>after'), 'after')
  assert.equal(htmlToText('<script>var s = "</style>"; x()</script>after'), 'after')
  assert.equal(htmlToText('<style>.a{content:"<"}</style>after'), 'after')
  assert.equal(htmlToText('<script type="text/javascript">if (a<b) x()</script>ok'), 'ok')
  assert.equal(htmlToText('<script>if (a<b) x()</script><p>Body</p>'), 'Body')
})

await test('template: stray <, nested <template>, raw script inside and deep nesting (6000) keep following text without stack overflow', () => {
  assert.equal(htmlToText('<template>a < b</template>after'), 'after')
  assert.equal(htmlToText('<template>1<2</template>after'), 'after')
  assert.equal(htmlToText('<template>a<template>b</template>c</template>after'), 'after')
  assert.equal(htmlToText('<template><script>var s="</template>";</script>ok</template>after'), 'after')
  assert.equal(htmlToText('<template><!-- </template> -->inner</template>after'), 'after')
  const deep = '<template>'.repeat(6000) + 'x' + '</template>'.repeat(6000) + 'tail'
  const started = Date.now()
  assert.equal(htmlToText(deep), 'tail')
  assert.ok(Date.now() - started < 500, 'deep nested templates are handled iteratively in linear time')
  assert.equal(htmlToText('<template><b>bold</b>text</template>after'), 'after')
})

await test('malformed numeric entities stay literal without throwing; zero/surrogates/out-of-range become separators; valid refs decode', () => {
  assert.equal(htmlToText('a&#-1;b'), 'a&#-1;b')
  assert.equal(htmlToText('a&#;b'), 'a&#;b')
  assert.equal(htmlToText('a&#x;b'), 'a&#x;b')
  assert.equal(htmlToText('a&#xZZ;b'), 'a&#xZZ;b')
  assert.equal(htmlToText('a&#12abc;b'), 'a&#12abc;b')
  assert.equal(htmlToText('a&#999999999999;b'), 'a&#999999999999;b')
  assert.equal(htmlToText('a&#0;b'), 'a b')
  assert.equal(htmlToText('a&#xD800;b'), 'a b')
  assert.equal(htmlToText('a&#x110000;b'), 'a b')
  assert.equal(htmlToText('A&#65; &#x1F600;'), 'AA 😀')
  assert.equal(htmlToText('a&amp;b&lt;c&gt;d&quot;e&apos;f'), 'a&b<c>d"e\'f')
  assert.equal(htmlToText('a&unknown;b &amp c'), 'a&unknown;b &amp c')
  assert.equal(htmlToText('a&nbsp;b'), 'a\u00A0b')
})

await test('only script/style/template subtrees and comments are dropped: head/nav/footer/form/select/button text is kept; unclosed <head> does not erase the document', () => {
  assert.equal(htmlToText('<head><body>Main'), 'Main')
  assert.equal(htmlToText('<head><title>Hi</title></head><body>Body</body>'), 'Hi Body')
  assert.equal(htmlToText('<head>Hidden text'), 'Hidden text')
  assert.equal(htmlToText('<nav>Menu</nav><footer>Foot</footer><form>Form</form><button>Btn</button>'), 'Menu Foot Form Btn')
  assert.equal(htmlToText('<select><option>Opt</option></select><noscript>No</noscript><svg><text>SVG</text></svg>'), 'Opt No SVG')
  assert.equal(htmlToText('a<!-- <script>x</script> -->b'), 'a b')
  assert.equal(htmlToText('<!doctype html><p>Hi</p>'), 'Hi')
})

await test('O(n) on &: 128 KiB of &/mixed refs is fast and bounded; no hidden rescans', () => {
  const heavy = '&'.repeat(HTML_INPUT_LIMIT_CHARS)
  const started = Date.now()
  const out = htmlToText(heavy)
  const elapsed = Date.now() - started
  assert.equal(out.length, HTML_OUTPUT_LIMIT_CHARS)
  assert.equal(out.replaceAll('&', ''), '')
  assert.ok(elapsed < 500, '128 KiB of & should finish in linear time (was ~11 s with unbounded entity scan), got ' + String(elapsed) + 'ms')
  const mixed = '&a;'.repeat(40000)
  const mixedStart = Date.now()
  assert.equal(htmlToText(mixed).length, HTML_OUTPUT_LIMIT_CHARS)
  assert.ok(Date.now() - mixedStart < 500)
})

await test('whitespace/blocks/comments, limits, determinism and stray <', () => {
  assert.equal(htmlToText(''), '')
  assert.equal(htmlToText('  a   b  \n\t c  '), 'a b c')
  assert.equal(htmlToText('<p>One</p><p>Two</p>'), 'One\nTwo')
  assert.equal(htmlToText('a<br>b'), 'a\nb')
  assert.equal(htmlToText('1<2 and a < b end'), '1<2 and a < b end')
  assert.equal(htmlToText('a & b'), 'a & b')
  const long = 'a'.repeat(HTML_OUTPUT_LIMIT_CHARS + 500)
  assert.equal(htmlToText(long).length, HTML_OUTPUT_LIMIT_CHARS)
  const clippedInput = 'a'.repeat(HTML_INPUT_LIMIT_CHARS) + 'tail'
  assert.equal(htmlToText(clippedInput).length, HTML_OUTPUT_LIMIT_CHARS)
  assert.equal(htmlToText('<script>unclosed <tail'), '')
  const sample = '<h1>Title</h1><script>var x=1<2;</script><p>Text &amp; more</p>'
  assert.equal(htmlToText(sample), htmlToText(sample))
  assert.equal(htmlToText(sample), 'Title\nText & more')
})
