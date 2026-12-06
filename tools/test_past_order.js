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
// 決定的な抽出スタブで「先頭を切らない」ことを保証する。
run('shuffle = items => [...items].sort((a,b)=>Number(b.exam)-Number(a.exam) || Number(b.questionNumber)-Number(a.questionNumber))');
check('number order draws from random sample, then sorts by exam and question',()=>{
 const ordered=run('selectSessionQuestions(sample,5,"number","past")');
 assert.deepEqual(plain(ordered.map(q=>[q.exam,q.questionNumber])),[[13,6],[13,7],[13,8],[13,9],[13,10]]);
});
check('random order uses the same sample but keeps draw order',()=>{
 const ordered=run('selectSessionQuestions(sample,5,"random","past")');
 assert.deepEqual(plain(ordered.map(q=>[q.exam,q.questionNumber])),[[13,10],[13,9],[13,8],[13,7],[13,6]]);
});
check('source pool is not mutated',()=>assert.deepEqual(ctx.sample,selected));
check('number order all selected draws sorts all',()=>{
 const ordered=run('selectSessionQuestions(sample,20,"number","past")');
 assert.deepEqual(plain(ordered.map(q=>[q.exam,q.questionNumber]).slice(0,3)),[[12,1],[12,2],[12,3]]);
 assert.deepEqual(plain(ordered.map(q=>[q.exam,q.questionNumber]).slice(-3)),[[13,8],[13,9],[13,10]]);
});
run('state.allQuestions=sample;state.progress={}');
run('readFilters=()=>({exams:[12,13],ranges:[{start:1,end:10}],genres:[],stages:["new"],freqs:["low","mid","high"]})');
run('filterQuestions=all=>all');
run('showScreen=()=>{};renderQuestion=()=>{};scrollPageTopImmediately=()=>{}');
check('startExam uses random sample and sorted order',()=>{
 options.order='number';options.count='5';run('startExam()');
 assert.deepEqual(plain(run('state.questions.map(q=>[q.exam,q.questionNumber])')),[[13,6],[13,7],[13,8],[13,9],[13,10]]);
});
check('startExam random keeps random order',()=>{
 options.order='random';options.count='5';run('startExam()');
 assert.deepEqual(plain(run('state.questions.map(q=>q.questionNumber)')),[10,9,8,7,6]);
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
 assert.match(s,/app\.js\?v=5\.6\.0/);
});
console.log('TOTAL',checks.length);
