// 公開テーマのジャンル × 10問帯 × 出題状態フィルターの回帰テスト
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const base = path.join(__dirname, '..');
const themeFile = fs.readFileSync(path.join(base, 'theme.js'), 'utf8');
const obj = JSON.parse(fs.readFileSync(path.join(base, 'data/theme-2026-toyotomi.json'), 'utf8'));
const progressKey = 'kk2-theme-2026-toyotomi-progress-v1';
const id = 'theme-2026-toyotomi';
const docNodes = new Map();
const panel = {
  id: `${id}-panel`,
  querySelectorAll(query) {
    const match = query.match(/input\[name="([^"]+)"\](?::checked)?/);
    if (!match) return [];
    const all = selected.get(match[1]) || [];
    return query.includes(':checked') ? all.filter(x => x.checked) : all;
  },
  querySelector(query) {
    const match = query.match(/input\[name="([^"]+)"\]:checked/);
    if (match) return (selected.get(match[1]) || []).find(x => x.checked) || null;
    if (!docNodes.has(query)) docNodes.set(query, {textContent:'',style:{},disabled:false,setAttribute(){}});
    return docNodes.get(query);
  },
  addEventListener() {},
  setAttribute() {},
};
const selected = new Map();
const createInputs = (group, values) => selected.set(`${id}-${group}`, values.map(value => ({value:String(value),checked:true,disabled:false})));
createInputs('genre', [...new Set(obj.questions.map(q => q.category))]);
createInputs('range', Array.from({length:10},(_,i)=>`${i*10+1}-${i*10+10}`));
createInputs('stage',['new','miss','hit','double','triple']);
createInputs('count',['10','20','50','100','all']);
selected.get(`${id}-count`).forEach(x=>x.checked=x.value==='10');
const doc = {
  getElementById(key) {if(key===panel.id)return panel;const selector=`#${key}`;if(!docNodes.has(selector))docNodes.set(selector,{textContent:'',disabled:false,hidden:false,setAttribute(){},style:{}});return docNodes.get(selector);},
  createElement() {return {innerHTML:'',querySelector:()=>({addEventListener(){}}),querySelectorAll:()=>[],addEventListener(){},setAttribute(){}};}
};
const ctx=vm.createContext({ console,URLSearchParams,document:doc,window:{location:{search:"",hash:""},addEventListener(){}},localStorage:{getItem(){return null},setItem(){}},MAX_STREAK:3,shuffle:a=>[...a].reverse(),showScreen(){},renderQuestion(){},scrollPageTopImmediately(){},state:{}});
vm.runInContext(themeFile,ctx,{filename:'theme.js'});
// テスト環境にも本体app.jsの抽出・ソート関数を移植して同じ実装を検証。
const appSrc=fs.readFileSync(path.join(base,'app.js'),'utf8');
const funcStart=appSrc.indexOf('function selectSessionQuestions(');
const funcEnd=appSrc.indexOf('// =======================\n// 出題対象の抽出',funcStart);
vm.runInContext(appSrc.slice(funcStart,funcEnd),ctx);

const exec=s=>vm.runInContext(s,ctx);
ctx.__input=obj;
exec(`themeState.themes.push({manifest:{id:'${id}',title:'豊臣家と京都',label:'2026公開テーマ',progressKey:'${progressKey}'},meta:{description:''},questions:__input.questions.map(q=>({...q,__themeId:'${id}'})),progress:{}});`);
ctx.__theme=exec('themeState.themes[0]');
const theme=ctx.__theme;
const stages=['new','miss','hit','double','triple'];
const check=(title,fn)=>{fn();console.log('PASS',title);checks++};let checks=0;
const choices=group=>selected.get(`${id}-${group}`);
const setOnly=(group,values)=>{const set=new Set(values);choices(group).forEach(x=>{x.checked=set.has(x.value)})};
const pool=()=>exec(`themeFilteredPool(themeState.themes[0],document.getElementById('${id}-panel'))`);
const num=x=>x.map(q=>q.questionNumber);
check('100 published theme questions loaded',()=>assert.equal(theme.questions.length,100));
check('six categories extracted from real data',()=>assert.equal(exec('themeCategories(themeState.themes[0]).length'),6));
check('default all categories, ranges and statuses matches 100',()=>assert.equal(pool().length,100));
check('first range only yields ten',()=>{setOnly('range',['1-10']);assert.deepEqual(num(pool()),[1,2,3,4,5,6,7,8,9,10])});
check('multiple ranges combine by OR',()=>{setOnly('range',['1-10','91-100']);assert.equal(pool().length,20)});
check('genre restricts independently of selected ranges',()=>{setOnly('genre',['人物・家族・側近']);assert.equal(pool().length,10)});
check('three filter groups intersect',()=>{setOnly('stage',['miss']);assert.equal(pool().length,0)});
check('existing progress records drive stages',()=>{theme.progress[theme.questions[0].id]=0;theme.progress[theme.questions[1].id]=1;theme.progress[theme.questions[2].id]=2;theme.progress[theme.questions[3].id]=3;assert.deepEqual(num(pool()),[1])});
check('hit uses streak 1',()=>{setOnly('stage',['hit']);assert.deepEqual(num(pool()),[2])});
check('double uses streak 2',()=>{setOnly('stage',['double']);assert.deepEqual(num(pool()),[3])});
check('triple uses streak 3',()=>{setOnly('stage',['triple']);assert.deepEqual(num(pool()),[4])});
check('miss + new multi-select',()=>{setOnly('stage',['new','miss']);assert.equal(pool().length,7)});
check('no genre selection yields zero',()=>{setOnly('genre',[]);assert.equal(pool().length,0)});
check('no range selection yields zero',()=>{setOnly('genre',['人物・家族・側近']);setOnly('range',[]);assert.equal(pool().length,0)});
check('no stage selection yields zero',()=>{setOnly('range',['1-10']);setOnly('stage',[]);assert.equal(pool().length,0)});
check('single selection session is properly filtered',()=>{
 setOnly('stage',['hit']);setOnly('genre',['人物・家族・側近']);setOnly('range',['1-10']);
 exec(`startTheme('${id}', {count:'all'})`);
 assert.deepEqual(num(ctx.state.questions),[2]);
 assert.equal(ctx.state.session.kind,'theme');
 assert.equal(ctx.state.questions[0].displayChoices.length,4);
});
check('random ten uses all selected filter groups',()=>{
 setOnly('stage',stages);setOnly('genre',['人物・家族・側近']);setOnly('range',['1-10','11-20']);
 exec(`startTheme('${id}', {count:'10'})`);
 assert.equal(ctx.state.questions.length,10);
 assert.ok(ctx.state.questions.every(q=>q.questionNumber<=20 && q.category==='人物・家族・側近'));
});
check('theme ordered mode samples randomly and sorts only the sample',()=>{
 setOnly('stage',stages);setOnly('range',['1-10','11-20']);setOnly('genre',['人物・家族・側近']);
 exec('shuffle = arr => [...arr].reverse()');
 const old=panel.querySelector.bind(panel);
 panel.querySelector=function(query){if(query.includes('-order"]:checked'))return {value:'number'};return old(query)};
 exec(`startTheme('${id}', {count:'10'})`);
 assert.deepEqual(JSON.parse(JSON.stringify(num(ctx.state.questions))),[11,12,13,14,15,16,17,18,19,20]);
 panel.querySelector=function(query){if(query.includes('-order"]:checked'))return {value:'random'};return old(query)};
 exec(`startTheme('${id}', {count:'10'})`);
 assert.deepEqual(JSON.parse(JSON.stringify(num(ctx.state.questions))),[20,19,18,17,16,15,14,13,12,11]);
 panel.querySelector=old;
});
check('start with fewer than requested does not replace prior session',()=>{
 setOnly('range',['1-10']);const before=ctx.state.questions.map(q=>q.id);
 exec(`startTheme('${id}', {count:'20'})`);assert.deepEqual(ctx.state.questions.map(q=>q.id),before);
});
check('existing progress storage key remains untouched',()=>{
 assert.match(fs.readFileSync(path.join(base,'data/themes.json'),'utf8'),/kk2-theme-2026-toyotomi-progress-v1/);
 assert.match(themeFile,/saveThemeProgress\(theme\)/);
});
check('HTML and selection controls present and accessible',()=>{
 const section=exec('createThemePanel(themeState.themes[0])');const html=section.innerHTML;
 assert.match(html,/出題ジャンル/);assert.match(html,/出題範囲/);assert.match(html,/出題状態/);
 assert.equal((html.match(/name="theme-2026-toyotomi-range"/g)||[]).length,10);
 assert.equal((html.match(/name="theme-2026-toyotomi-stage"/g)||[]).length,5);
 assert.equal((html.match(/name="theme-2026-toyotomi-genre"/g)||[]).length,6);
 assert.doesNotMatch(html,/選択条件から模擬10問/);
 assert.doesNotMatch(html,/選んだ条件で開始する/);
 assert.match(html,/id="theme-2026-toyotomi-start" class="btn-primary btn-block theme-start">開始する/);
 assert.equal((html.match(/class="panel theme-filter-card"/g)||[]).length,4);
 assert.match(html,/id="theme-2026-toyotomi-order-heading"/);
 assert.match(html,/name="theme-2026-toyotomi-order" value="number"/);
 assert.match(html,/name="theme-2026-toyotomi-order" value="random" checked/);
 assert.equal((html.match(/class="panel-head theme-filter-head"/g)||[]).length,3);
 assert.equal((html.match(/class="panel-title">出題/g)||[]).length,5);
 assert.doesNotMatch(html,/id="theme-2026-toyotomi-mock"/);
});
check('live available count reflects combined filters',()=>{
 setOnly('genre',['人物・家族・側近']);setOnly('range',['1-10']);setOnly('stage',['hit']);
 exec('updateThemePanel(themeState.themes[0])');
 assert.equal(panel.querySelector(`#${id}-available`).textContent,'選択条件に該当：1問');
 assert.equal(panel.querySelector(`#${id}-start`).disabled,false);

});
check('all-unchecked case disables the only start button',()=>{
 setOnly('genre',[]);exec('updateThemePanel(themeState.themes[0])');
 assert.equal(panel.querySelector(`#${id}-start`).disabled,true);

});
check('all-selected default preserves ten-question start option',()=>{
 setOnly('genre',[...new Set(obj.questions.map(q=>q.category))]);
 setOnly('range',Array.from({length:10},(_,i)=>`${i*10+1}-${i*10+10}`));
 setOnly('stage',stages);exec('updateThemePanel(themeState.themes[0])');
 assert.equal(panel.querySelector(`#${id}-available`).textContent,'選択条件に該当：100問');

});
check('theme script cache version updated',()=>assert.match(fs.readFileSync(path.join(base,'index.html'),'utf8'),/theme\.js\?v=5\.6\.0/));
console.log('TOTAL',checks);
