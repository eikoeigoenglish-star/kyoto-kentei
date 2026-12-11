// 採点後の生成AI学習相談プロンプト: 3モード、集計、未回答、正答情報、UIの回帰検証。
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('node:assert/strict');
const base=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(base,p),'utf8');
const nodes={};
function node(id){return nodes[id] ||= {id,disabled:false,textContent:'',onclick:null,hidden:false};}
const document={getElementById:node,querySelector(selector){return selector==='.session-ai-panel'?node('session-ai-panel'):null;},addEventListener(){}};
const context=vm.createContext({document,console,navigator:{},window:{addEventListener(){}},localStorage:{},setTimeout(){} });
vm.runInContext(read('app.js'),context);
const run=x=>vm.runInContext(x,context);
let count=0;function check(name,fn){fn();count++;console.log('PASS',name)}
const qs=[
 {id:'a',exam:12,questionNumber:1,category:'歴史・史跡',question:'平安京に都を移した年は?',choices:['794','784','710','800'],correct:'794',explanation:'794年'},
 {id:'b',exam:12,questionNumber:2,category:'歴史・史跡',question:'長岡京の遷都年は?',correct:'784',explanation:'784年'},
 {id:'c',exam:12,questionNumber:3,category:'寺社',question:'清水寺の本尊は?',correct:'千手観音',explanation:'観音信仰'}
];
context.sample=qs;
run('sampleEntries=[{question:sample[0],answer:"794",isCorrect:true},{question:sample[1],answer:"794",isCorrect:false},{question:sample[2],answer:undefined,isCorrect:false}]');
const prompt=run('buildSessionAiConsultPrompt(sampleEntries,{kind:"past"})');
check('score and grouped rates',()=>{assert.match(prompt,/1\/3問（33%）/);assert.match(prompt,/歴史・史跡：1\/2問（50%）/);assert.match(prompt,/寺社：0\/1問（0%）/)});
check('wrong answers and unanswered',()=>{assert.match(prompt,/自分の回答：794/);assert.match(prompt,/自分の回答：未回答/);assert.match(prompt,/正答：千手観音/)});
check('right question included without leaking answer',()=>{assert.match(prompt,/平安京に都を移した年は/);assert.doesNotMatch(prompt,/正答：794/)});
check('balanced AI advice and small sample caveat',()=>{assert.match(prompt,/試験直前/);assert.match(prompt,/1〜2問だけの分野/);assert.match(prompt,/学習計画/)});
check('modes named',()=>{assert.match(run('buildSessionAiConsultPrompt(sampleEntries,{kind:"mock"})'),/2026年度模試/);assert.match(run('buildSessionAiConsultPrompt(sampleEntries,{kind:"theme"})'),/2026公開テーマ対策/)});
check('empty set does not cause division by zero',()=>assert.match(run('buildSessionAiConsultPrompt([],{kind:"past"})'),/0\/0問（0%）/));
check('result screen contains copy button and accessible status',()=>{const h=read('index.html');assert.match(h,/id="session-ai-copy-btn"/);assert.match(h,/id="session-ai-copy-status"[^>]*aria-live="polite"/);});
check('old per-question AI buttons remain',()=>assert.match(read('app.js'),/createAiPromptCopyButton\(question, answer\)/));
check('progress keys remain unchanged',()=>{assert.match(read('app.js'),/kk2-progress-v1/);assert.match(read('mock.js'),/kk2-mock-2026-progress-v1/)});
check('result AI section hidden by default',()=>assert.match(read('index.html'),/class="panel session-ai-panel"[^>]*hidden/));
check('copy button visibility for 0, 1, 9, 10, 100 and 101 questions',()=>{
  for (const n of [0,1,9,10,100,101]) {
    context.boundaryEntries=Array.from({length:n},(_,i)=>({question:qs[i%qs.length],answer:'794',isCorrect:false}));
    run('setupSessionAiConsult(boundaryEntries)');
    const eligible=n>=10 && n<=100;
    assert.equal(node('session-ai-panel').hidden,!eligible,`panel n=${n}`);
    assert.equal(node('session-ai-copy-btn').disabled,!eligible,`button n=${n}`);
    assert.equal(typeof node('session-ai-copy-btn').onclick,eligible?'function':'object',`handler n=${n}`);
  }
});
check('previous eligible session handler cleared on subsequent ineligible session',()=>{
  context.boundaryEntries=Array.from({length:10},()=>({question:qs[0],answer:"794",isCorrect:true}));
  run('setupSessionAiConsult(boundaryEntries)');
  assert.equal(typeof node('session-ai-copy-btn').onclick,'function');
  run('setupSessionAiConsult(sampleEntries)');
  assert.equal(node('session-ai-copy-btn').onclick,null);
  assert.equal(node('session-ai-panel').hidden,true);
});
check('copy feedback installed for 10 questions',()=>{
  context.boundaryEntries=Array.from({length:10},()=>({question:qs[0],answer:"794",isCorrect:true}));
  run('setupSessionAiConsult(boundaryEntries)');
  assert.equal(typeof node('session-ai-copy-btn').onclick,'function');
  assert.equal(node('session-ai-copy-btn').disabled,false);
});
console.log('TOTAL',count);
