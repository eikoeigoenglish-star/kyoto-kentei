// 3モードの操作UI文言・パネル構造の静的回帰テスト
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const base = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(base, p), 'utf8');
const theme = read('theme.js');
const mock = read('mock.js');
const past = read('index.html');
const css = read('style.css');
let count=0;
function check(label, fn) { fn(); count++; console.log('PASS',label); }
check('past mode retains its single 開始する button', () => assert.match(past, /id="start-btn"[^>]*>開始する<\/button>/));
check('mock mode button is 開始する', () => assert.match(mock, /id="mock-start"[^>]*>開始する<\/button>/));
check('theme mode button is 開始する', () => assert.match(theme, /id="\$\{id\}-start"[^>]*>開始する<\/button>/));
check('theme redundant mock ten-button has been removed', () => {
  assert.doesNotMatch(theme, /選択条件から模擬10問/);
  assert.doesNotMatch(theme, /\$\{id\}-mock/);
});
check('theme has four independent .panel cards for conditions', () => assert.equal((theme.match(/<section class="panel theme-filter-card">/g)||[]).length, 4));
check('theme filter headings use shared .panel-title', () => assert.equal((theme.match(/class="panel-title">出題/g)||[]).length,5));
check('theme palette retains orange and mock palette retains teal', () => {
  assert.match(css, /--theme-accent:\s*#e0855c/);
  assert.match(css, /--mock-accent:\s*#96c8b9/);
  assert.match(css, /\.theme-start\s*\{/);
});
check('theme and mock selected-state colors remain distinct',()=>{
  assert.match(css, /\.theme-panel-root \.chip-group input:checked \+ \.chip/);
  assert.match(css, /#mode-mock-2026 \.chip-group input:checked/);
});
check('theme filter logic remains unchanged and uses progress key',()=>{
  assert.match(theme,/filterThemeQuestions\(theme, filters.genres, filters.ranges, filters.stages\)/);
  assert.match(read('data/themes.json'),/kk2-theme-2026-toyotomi-progress-v1/);
});
check('CSS and JS cache-busting is updated',()=>{
  assert.match(past,/style\.css\?v=5\.8\.0/);
  assert.match(past,/app\.js\?v=5\.8\.1/);
  assert.match(past,/theme\.js\?v=5\.7\.0/);
  assert.match(past,/mock\.js\?v=5\.7\.0/);
});
console.log('TOTAL',count);
