export const NAMES=['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
export const NATURALS=[0,2,4,5,7,9,11];
export const MAJOR=[0,2,4,5,7,9,11], MINOR=[0,2,3,5,7,8,10];
export const ROMAN_MAJOR=['I','ii','iii','IV','V','vi','vii°'], ROMAN_MINOR=['i','ii°','III','iv','v','VI','VII'];
export const INSTRUMENTS=['Piano','Guitar','Bass','Violin','Flute','Marimba'];
export const RANGES={Piano:[21,108],Guitar:[40,88],Bass:[28,67],Violin:[55,100],Flute:[60,96],Marimba:[36,96]};
export const mod=(a,b)=>((a%b)+b)%b;
export const hz=m=>440*Math.pow(2,(m-69)/12);
export const noteName=m=>NAMES[mod(m,12)]+(Math.floor(m/12)-1);
export const pitchName=m=>NAMES[mod(m,12)];
export const spoken=x=>x.replaceAll('♯',' sharp').replaceAll('♭',' flat').replaceAll('°',' diminished');
export const sequence=(root,cycle,natural=false)=>Array.from({length:cycle==='fixed'?1:12},(_,i)=>mod(root+i*(cycle==='fourths'?5:cycle==='fifths'?7:cycle==='chromatic'||cycle==='random'?1:0),12)).filter(n=>!natural||NATURALS.includes(n));
export function routeFor(cfg,rng=Math.random){
 const count=Math.ceil(cfg.minutes*60/cfg.block),natural=cfg.noteSet==='natural',allowed=natural?NATURALS:Array.from({length:12},(_,i)=>i);
 const available=allowed.filter(n=>n!==cfg.previousStart);
 const root=cfg.root===-1?available[Math.floor(rng()*available.length)]:(allowed.includes(cfg.root)?cfg.root:allowed[0]);
 const seq=sequence(root,cfg.cycle,natural);
 if(cfg.cycle!=='random')return Array.from({length:count},(_,i)=>seq[i%seq.length]);
 const result=[root],pool=seq.filter(n=>n!==root);
 const shuffled=arr=>{const a=[...arr];for(let i=a.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
 result.push(...shuffled(pool));
 while(result.length<count){let next=shuffled(seq);if(next[0]===result[result.length-1])[next[0],next[1]]=[next[1],next[0]];result.push(...next)}
 return result.slice(0,count);
}
export function octaveAt(i,lo,hi,pattern,rng=Math.random){
 const n=hi-lo+1;if(n<=1)return lo;
 if(pattern==='random')return lo+Math.floor(rng()*n);
 if(pattern==='ascending')return lo+i%n;
 if(pattern==='descending')return hi-i%n;
 const p=i%(2*n-2);return lo+(p<n?p:2*n-2-p);
}
export const isNative=(name,notes)=>notes.every(n=>n>=RANGES[name][0]&&n<=RANGES[name][1]);
export function eventAt(cfg,elapsed,index,rng=Math.random){
 const keys=cfg.route||sequence(cfg.root,cfg.cycle,cfg.noteSet==='natural'),block=Math.floor(elapsed/cfg.block),root=keys[block%keys.length];
 const step=cfg.tone+cfg.gap,i=Number.isInteger(index)?index:Math.floor((elapsed%cfg.block)/step+1e-8);
 const octave=octaveAt(i,cfg.lo,cfg.hi,cfg.pattern,rng);
 const scale=cfg.scale==='minor'?MINOR:MAJOR,roman=cfg.scale==='minor'?ROMAN_MINOR:ROMAN_MAJOR;
 const tonic=12*(octave+1)+root;
 let deg=null,midi=tonic,pitches=[tonic];
 if(cfg.mode!=='pitch'){
  deg=cfg.degreeOrder==='random'?Math.floor(rng()*7):i%7;
  midi=tonic+scale[deg];pitches=[midi];
  if(cfg.mode==='chords')for(const j of [deg+2,deg+4])pitches.push(tonic+scale[j%7]+12*Math.floor(j/7));
 }
 let voices=cfg.instruments;
 if(cfg.authentic){const native=voices.filter(name=>isNative(name,pitches));if(native.length)voices=native;}
 const instrument=voices[Math.floor(rng()*voices.length)];
 const extended=!isNative(instrument,pitches);
 return {root,octave,midi:pitches,label:cfg.mode==='pitch'?noteName(tonic):cfg.mode==='chords'?roman[deg]:String(deg+1),pitch:pitchName(midi),speech:spoken(pitchName(midi)),instrument,block,degree:deg===null?null:deg+1,roman:deg===null?null:roman[deg],extended};
}
export function announcementDue(policy,block,lastBlock,elapsed,lastAt){
 if(policy==='off')return false;if(block!==lastBlock)return true;if(policy==='each')return true;if(policy==='15'||policy==='30')return elapsed-lastAt>=Number(policy);return false;
}
export function sampleAnchor(name,midi,verified=null){const anchors=Array.from({length:27},(_,i)=>24+i*3).filter(n=>verified?Object.hasOwn(verified,name.toLowerCase()+'-'+n):!(name==='Bass'&&n>84)&&!(name==='Violin'&&[75,78,81,84,90].includes(n))&&!(name==='Flute'&&n===78));if(!anchors.length)throw Error('No verified samples for '+name);return anchors.sort((a,b)=>Math.abs(a-midi)-Math.abs(b-midi)||b-a)[0]}
export function sampleKey(name,midi,verified=null){return name.toLowerCase()+'-'+sampleAnchor(name,midi,verified)}
export function planSession(cfg,voiceDurations=[],rng=Math.random){
 const route=routeFor(cfg,rng),settings={...cfg,route},total=cfg.minutes*60,events=[];
 let lastCueBlock=-1,lastCueAt=-Infinity,lastCueRoot=null;
 for(let block=0;block<route.length;block++){
  const start=block*cfg.block,end=Math.min(total,start+cfg.block);let at=start,index=0;
  while(at<end-.12){
   const event=eventAt(settings,at,index++,rng),available=end-at;
   const cueStyle=cfg.intro!==false&&lastCueRoot!==event.root?'intro':'short';
   const voiceLength=(Array.isArray(voiceDurations)?voiceDurations:voiceDurations[cueStyle]||[])[mod(event.midi[0],12)]||0;
   const cue=voiceLength>0&&announcementDue(cfg.announce,block,lastCueBlock,at,lastCueAt)&&available>voiceLength+.5;
   const delay=cue?voiceLength+.27:0,dur=Math.min(cfg.tone,available-delay);
   if(cue){lastCueBlock=block;lastCueAt=at;lastCueRoot=event.root}
   if(dur>.12)events.push({...event,at,delay,dur,cue,cueStyle:cue?cueStyle:null});
   at+=delay+cfg.tone+cfg.gap;
  }
 }
 return {route,events,total};
}
