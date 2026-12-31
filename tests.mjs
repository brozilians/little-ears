import test from 'node:test';
import assert from 'node:assert/strict';
import {sequence,octaveAt,eventAt,hz,noteName,announcementDue} from './dist/engine.js';
const c={root:0,cycle:'fourths',block:60,tone:3,gap:1,lo:1,hi:4,pattern:'updown',instruments:['Piano','Guitar','Bass','Violin'],mode:'pitch',scale:'major',degreeOrder:'ascending'};
test('circle of fourths and fifths cover all twelve pitches',()=>{assert.deepEqual(sequence(0,'fourths').slice(0,4),[0,5,10,3]);assert.deepEqual(sequence(0,'fifths').slice(0,4),[0,7,2,9]);assert.equal(new Set(sequence(0,'fourths')).size,12)});
test('C1 C2 C3 C4 C3 C2 C1 F1 at new block',()=>{assert.deepEqual([0,4,8,12,16,20,24,60,64].map(t=>eventAt(c,t,null,()=>0).label),['C1','C2','C3','C4','C3','C2','C1','F1','F2'])});
test('all random instrument/octave selections stay in C family',()=>{for(const r of [0,.26,.51,.99]){const e=eventAt({...c,cycle:'fixed',pattern:'random'},59,0,()=>r);assert.match(e.label,/^C[1-4]$/);assert.equal(e.instrument,c.instruments[Math.floor(r*4)])}});
test('major triads and natural minor quality',()=>{const major=[0,4,8,12,16,20,24].map(t=>eventAt({...c,mode:'chords',lo:3,hi:3,cycle:'fixed'},t,null,()=>0));assert.deepEqual(major.map(x=>x.roman),['I','ii','iii','IV','V','vi','vii°']);assert.deepEqual(major[6].midi,[59,62,65]);assert.equal(eventAt({...c,mode:'chords',scale:'minor'},0,0,()=>0).roman,'i');assert.equal(eventAt({...c,mode:'chords',scale:'minor'},4,null,()=>0).roman,'ii°')});
test('one octave and A440',()=>{assert.equal(octaveAt(4,3,3,'updown'),3);assert.equal(hz(69),440);assert.equal(noteName(60),'C4')});

test('labels announce once per block by default, optionally at intervals',()=>{assert.equal(announcementDue('block',0,-1,0,-Infinity),true);assert.equal(announcementDue('block',0,0,14,0),false);assert.equal(announcementDue('block',1,0,60,0),true);assert.equal(announcementDue('15',0,0,14.9,0),false);assert.equal(announcementDue('15',0,0,15,0),true);assert.equal(announcementDue('off',1,0,60,0),false)});
import {NATURALS,INSTRUMENTS,routeFor,planSession,sampleKey,isNative} from './dist/engine.js';
import fs from 'node:fs';
test('random natural-only starts with requested key, then shuffles without repeats',()=>{
 const route=routeFor({...c,cycle:'random',noteSet:'natural',minutes:15,block:30},()=>.48);
 assert.equal(route[0],0);assert(route.every(n=>NATURALS.includes(n)));
 for(let i=1;i<route.length;i++)assert.notEqual(route[i],route[i-1]);
 for(let i=0;i+7<=route.length;i+=7)assert.equal(new Set(route.slice(i,i+7)).size,7);
});
test('all-note random route covers all 12 before repeating',()=>{const r=routeFor({...c,cycle:'random',noteSet:'all',minutes:15,block:30},()=>.22);assert.equal(new Set(r.slice(0,12)).size,12);assert.notEqual(r[11],r[12])});
test('natural filtered sequence skips accidental key roots',()=>{assert.deepEqual(sequence(0,'chromatic',true),NATURALS);assert.equal(sequence(0,'fourths',true).length,7)});
test('one-minute cue occurs only once, tones follow without crossing block',()=>{
 const p=planSession({...c,cycle:'random',noteSet:'natural',minutes:3,block:60,announce:'block',authentic:true},Array(12).fill(1.7),()=>.45);
 assert.equal(p.events.filter(x=>x.cue).length,3);assert(p.events.every(x=>x.at+x.delay+x.dur<=(x.block+1)*60+1e-8));assert(p.events.every(x=>NATURALS.includes(x.root)));assert.equal(p.events[0].delay,1.97);
});
test('all possible tone sample references exist, including extended ranges',()=>{for(const instr of INSTRUMENTS)for(let midi=24;midi<=102;midi++)assert(fs.existsSync('dist/instruments-v3/'+sampleKey(instr,midi)+'.mp3'),instr+' '+midi)});
test('native range preferred when available; extended if not',()=>{
 const settings={...c,authentic:true,lo:1,hi:1,instruments:['Piano','Violin'],cycle:'fixed'};
 assert.equal(eventAt(settings,0,0,()=>.99).instrument,'Piano');assert.equal(eventAt({...settings,instruments:['Violin']},0,0,()=>.99).extended,true);
});
test('new keys get introductory phrases, later reminders only short names',()=>{
 const cfg={...c,cycle:'fourths',minutes:3,block:60,announce:'15',intro:true};
 const p=planSession(cfg,{intro:Array(12).fill(1.7),short:Array(12).fill(.8)},()=>.2);
 for(let i=0;i<3;i++){const cues=p.events.filter(x=>x.block===i&&x.cue);assert(cues.length>=2);assert.equal(cues[0].cueStyle,'intro');assert(cues.slice(1).every(x=>x.cueStyle==='short'));assert(cues.slice(1).every(x=>Math.abs(x.delay-1.07)<.001))}
 assert(planSession({...cfg,intro:false},{intro:Array(12).fill(1.7),short:Array(12).fill(.8)},()=>.2).events.filter(x=>x.cue).every(x=>x.cueStyle==='short'));
 assert.equal(planSession({...cfg,cycle:'fixed'},{intro:Array(12).fill(1.7),short:Array(12).fill(.8)},()=>.2).events.filter(x=>x.cueStyle==='intro').length,1)
});
test('steady sample selection uses only accepted pitch-audit anchors',()=>{
 const verified=JSON.parse(fs.readFileSync('dist/steady-v4/tuning.json','utf8')),audit=JSON.parse(fs.readFileSync('dist/steady-v4/pitch-audit.json','utf8'));
 assert.equal(Object.keys(verified).length,151);
 for(const instr of INSTRUMENTS)for(let midi=24;midi<=102;midi++){
   const key=sampleKey(instr,midi,verified);assert(audit[key].usable);assert(fs.existsSync('dist/steady-v4/'+key+'.mp3'));
   const measured=audit[key].steady;assert(Math.abs(measured.median_cents)<=8);assert(measured.span_cents<=20);
 }
});
test('random start works with fixed, circle and shuffled routes and respects pitch pool',()=>{
 for(const cycle of ['fixed','fourths','fifths','chromatic','random']){
  const cfg={...c,root:-1,noteSet:'natural',previousStart:0,minutes:3,block:30,cycle};
  const r=routeFor(cfg,()=>0);assert.equal(r[0],2);assert(r.every(n=>NATURALS.includes(n)));if(cycle==='fixed')assert(r.every(n=>n===2));
 }
 const all=routeFor({...c,root:-1,previousStart:0,minutes:2,block:60,cycle:'fixed',noteSet:'all'},()=>0);assert.deepEqual(all,[1,1]);
});
test('both narrator voices contain all 24 cleanly padded cue WAVs',()=>{
 for(const voice of ['male','female'])for(const kind of ['intro','short'])for(let i=0;i<12;i++){
  const p='dist/labels-v5/'+voice+'/'+kind+'-'+i+'.wav';const b=fs.readFileSync(p);assert.equal(b.toString('ascii',0,4),'RIFF');assert(b.length>24000);assert.equal(b.readInt16LE(b.length-2),0);
 }
});

import {makeScreenWake} from './dist/wake.js';
function fakeLock(){
 const l=new EventTarget();
 l.released=false;
 l.release=async()=>{l.released=true;l.dispatchEvent(new Event('release'))};
 return l;
}
test('screen wake lock: acquire, pause, reacquire, release',async()=>{
 const statuses=[],locks=[],wake=makeScreenWake({request:async type=>{assert.equal(type,'screen');const l=fakeLock();locks.push(l);return l},report:s=>statuses.push(s)});
 await wake.sync(false);assert.equal(locks.length,0);
 await wake.sync(true);assert.equal(statuses.at(-1),'active');
 await wake.sync(true);assert.equal(locks.length,1);
 await wake.sync(false);assert.equal(locks[0].released,true);assert.equal(statuses.at(-1),'idle');
 await wake.sync(true);assert.equal(locks.length,2);
 await locks[1].release();assert.equal(statuses.at(-1),'released');
 await wake.sync(true);assert.equal(locks.length,3);
 await wake.sync(false);assert.equal(locks[2].released,true);
});
test('screen wake lock: handles unsupported and denied gracefully',async()=>{
 const statuses=[];
 await makeScreenWake({report:s=>statuses.push(s)}).sync(true);assert.equal(statuses.at(-1),'unsupported');
 await makeScreenWake({request:async()=>{throw Error('denied')},report:s=>statuses.push(s)}).sync(true);assert.equal(statuses.at(-1),'denied');
});
test('screen wake lock: late grant after stop is immediately released',async()=>{
 const statuses=[],l=fakeLock();let grant;
 const wake=makeScreenWake({request:()=>new Promise(r=>grant=r),report:s=>statuses.push(s)});
 const pending=wake.sync(true);await wake.sync(false);grant(l);await pending;
 assert.equal(l.released,true);assert.equal(statuses.at(-1),'idle');
});

test('offline manifest covers the entire static app, including every clip',async()=>{
 const fs=await import('node:fs/promises');
 const source=await fs.readFile(new URL('./dist/sw.js',import.meta.url),'utf8');
 const shell=JSON.parse(source.match(/^const SHELL=(.*);$/m)[1]);
 const assets=JSON.parse(source.match(/^const ASSETS=(.*);$/m)[1]);
 const path=await import('node:path');
 const {fileURLToPath}=await import('node:url');
 const root=fileURLToPath(new URL('./dist/',import.meta.url));
 const entries=await fs.readdir(root,{recursive:true,withFileTypes:true});
 const files=entries.filter(e=>e.isFile()&&e.name!=='sw.js').map(e=>path.relative(root,path.join(e.parentPath||e.path,e.name))).sort();
 assert.deepEqual([...shell,...assets].sort(),files);
 assert.ok(shell.includes('index.html')&&shell.includes('pwa.js')&&shell.includes('wake.js'));
});
