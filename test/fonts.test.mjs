import test from 'node:test';
import assert from 'node:assert/strict';
import { inlineFontCss, SHION_FONT_URL } from '../src/fonts.ts';

test('inlineFontCss resolves relative font URLs against the ZeoSeven stylesheet URL', () => {
  const css =
    '@font-face{font-family:"LXGW WenKai";src:local("LXGW WenKai"),url("./5142a2daac61df8f.woff2") format("woff2");}' +
    '@font-face{font-family:"Other";src:url(//cdn.example.com/font.woff2);}' +
    '@font-face{font-family:"Data";src:url("data:font/woff2;base64,AAAA");}' +
    '@font-face{font-family:"Abs";src:url("https://example.com/abs.woff2");}';
  const out = inlineFontCss(css, SHION_FONT_URL);
  assert.ok(
    out.includes('url("https://fontsapi.zeoseven.com/292/main/5142a2daac61df8f.woff2")'),
    'relative URL converted to absolute',
  );
  assert.ok(out.includes('url(//cdn.example.com/font.woff2)'), 'protocol-relative untouched');
  assert.ok(out.includes('url("data:font/woff2;base64,AAAA")'), 'data URL untouched');
  assert.ok(out.includes('url("https://example.com/abs.woff2")'), 'absolute URL untouched');
  assert.ok(out.includes('local("LXGW WenKai")'), 'local() source preserved');
});
