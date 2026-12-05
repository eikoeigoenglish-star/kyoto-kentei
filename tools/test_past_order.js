// 過去問「出題順」移植の回帰テスト。Node.js + VM（ブラウザ DOM は最小スタブ）。
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..');
const all=JSON.parse(fs.readFileSync(path.join(root,'data/questions.json'),'utf8'));
const options={order:'number',count:'5'};
const plain=x=>JSON.parse(JSON.stringify(x));
const checks=[];const check=(name,fn)=>{fn();checks.push(name);console.log('PASS',name)};
const nodes=new Map();
const getElementById=id=>{if(!nodes.has(id))nodes.set(id,{id,hidden:false,textContent:'',style:{},setAttribute(){},focus(){},classList:{add(){},remove(){}}});return nodes.get(id)};
const doc={getElementById,addEventListener(){},querySelector(selector){
 if(selector==='input[name="past-order"]:checked')return {value:options.order};
 if(selector==='input[name="count"]:checked')return {value:options.count};
 return null;
},querySelectorAll(){return []},documentElement:getElementById('root')};
const ctx=vm.createContext({console,document:doc,window:{addEventListener(){},scrollTo(){}},localStorage:{getItem(){return null},setItem(){}},navigator:{}});
vm.runInContext(fs.readFileSync(path.join(root,'app.js'),'utf8'),ctx,{filename:'app.js'});
const run=code=>vm.runInContext(code,ctx);
const selected=all.filter(q=>[12,13].includes(Number(q.exam)) && q.questionNumber<=10).reverse();
ctx.sample=selected;
check('number order is numerical by exam and question number',()=>{
 const ordered=run('orderPastQuestions(sample,"number")');
 assert.equal(ordered.length,20);
 assert.deepEqual(plain(ordered.map(q=>[q.exam,q.questionNumber]).slice(0,3)),[[12,1],[12,2],[12,3]]);
 assert.deepEqual(plain(ordered.map(q=>[q.exam,q.questionNumber]).slice(-3)),[[13,8],[13,9],[13,10]]);
});
check('source pool is not mutated',()=>assert.deepEqual(ctx.sample,selected));
check('number order with filtered pool and count limit',()=>{
 const ordered=run('orderPastQuestions(sample,"number")').slice(0,5);
 assert.deepEqual(plain(ordered.map(q=>q.questionNumber)),[1,2,3,4,5]);
});
check('random order preserves membership',()=>{
 const x=run('orderPastQuestions(sample,"random")');
 assert.deepEqual(plain(x.map(q=>q.id).sort()),selected.map(q=>q.id).sort());
});
check('unknown order falls back to random behavior without losing questions',()=>{
 const x=run('orderPastQuestions(sample,undefined)');assert.equal(x.length,selected.length);
});
run('state.allQuestions=sample;state.progress={}');
run('readFilters=()=>({exams:[12,13],ranges:[{start:1,end:10}],genres:[],stages:["new"],freqs:["low","mid","high"]})');
run('filterQuestions=all=>all');
run('showScreen=()=>{};renderQuestion=()=>{};scrollPageTopImmediately=()=>{}');
check('startExam uses number order and respects selected count',()=>{
 options.order='number';options.count='5';run('startExam()');
 assert.deepEqual(plain(run('state.questions.map(q=>[q.exam,q.questionNumber])')),[[12,1],[12,2],[12,3],[12,4],[12,5]]);
});
check('choices remain permutations of source choices',()=>{
 const current=run('state.questions');for(const q of current){const origin=all.find(x=>x.id===q.id);assert.deepEqual([...q.displayChoices].sort(),[...origin.choices].sort())}
});
check('past progress save key is unchanged',()=>assert.ok(fs.readFileSync(path.join(root,'app.js'),'utf8').includes('"kk2-progress-v1"')));
check('mock progress key remains separate',()=>assert.ok(fs.readFileSync(path.join(root,'mock.js'),'utf8').includes('"kk2-mock-2026-progress-v1"')));
check('HTML contains accessible radio group and defaults to random',()=>{
 const s=fs.readFileSync(path.join(root,'index.html'),'utf8');
 assert.match(s,/id="past-order-heading"/);
 assert.match(s,/name="past-order" value="number"/);
 assert.match(s,/name="past-order" value="random" checked/);
 assert.match(s,/app\.js\?v=5\.3\.0/);
});
console.log('TOTAL',checks.length);
