'use strict';
const assert = require('assert');
const { resolveInput, describeUrl, realUrl } = require('../src/main/urls');

const E = 'duckduckgo';
const cases = [
  ['example.com', 'https://example.com'],
  ['github.com/foo/bar?x=1', 'https://github.com/foo/bar?x=1'],
  ['localhost:3000', 'http://localhost:3000'],
  ['127.0.0.1:8080/x', 'http://127.0.0.1:8080/x'],
  ['https://a.dev/p', 'https://a.dev/p'],
  ['hello world', 'https://duckduckgo.com/?q=hello%20world'],
  ['cats', 'https://duckduckgo.com/?q=cats'],
  ['a.b', 'https://duckduckgo.com/?q=a.b'],
  ['javascript:alert(1)', 'https://duckduckgo.com/?q=javascript%3Aalert(1)'],
  ['', 'pellucid://newtab'],
  ['pellucid://settings', 'pellucid://settings'],
  ['about:blank', 'about:blank'],
];
for (const [i, o] of cases) assert.strictEqual(resolveInput(i, E), o, `resolveInput(${i})`);

assert.strictEqual(realUrl('pellucid://error?url=https%3A%2F%2Fx.com%2F'), 'https://x.com/');
assert.deepStrictEqual(describeUrl('https://www.apple.com/mac'), { full: 'https://www.apple.com/mac', display: 'apple.com', security: 'secure' });
assert.strictEqual(describeUrl('pellucid://newtab').display, '');
console.log('url tests passed (' + (cases.length + 3) + ')');
