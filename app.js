import {makeScreenWake} from './wake.js';
import {NAMES,NATURALS,INSTRUMENTS,sequence,planSession,hz,noteName,spoken,mod,sampleAnchor,sampleKey} from './engine.js';
const $=id=>document.getElementById(id);
const fields=['mode','root','scale','cycle','noteSet','block','minutes','tone','gap','lo','hi','pattern','degreeOrder','announce','authentic','pitchStyle','intro','speakerVoice','keepAwake'];
const bools=['authentic','intro','keepAwake'];
const numeric=['root','block','minutes','tone','gap','lo','hi'];
const defaults={mode:'pitch',root:0,scale:'major',cycle:'fixed',noteSet:'all',block:60,minutes:5,tone:3,gap:1,lo:3,hi:5,pattern:'random',degreeOrder:'ascending',announce:'block',authentic:true,pitchStyle:'steady',intro:true,speakerVoice:'male',keepAwake:true,instruments:['Piano','Guitar','Bass','Violin'],volume:12};
const presets={same:{...defaults,minutes:1},random:{...defaults,root:-1,cycle:'random',noteSet:'natural',block:30,minutes:3},fourths:{...defaults,cycle:'fourths',lo:1,hi:4,pattern:'updown',minutes:5},degrees:{...defaults,mode:'degrees',lo:3,hi:3,tone:2,block:60,minutes:3},chords:{...defaults,mode:'chords',lo:3,hi:3,tone:2,block:60,minutes:3}};
$('root').add(new Option('Random starting note',-1));NAMES.forEach((v,i)=>$('root').add(new Option(v,i)));
for(const id of ['lo','hi'])for(let i=1;i<=5;i++)$(id).add(new Option('Octave '+i,i));
for(const [i,name] of INSTRUMENTS.entries())$('instruments').insertAdjacentHTML('beforeend','<label class="voice"><input type="checkbox" value="'+name+'" id="inst'+i+'">'+name+'</label>');
NAMES.forEach((name,i)=>{const e=document.createElement('span');e.className='key'+(name.length>1?' black':'');e.dataset.note=i;e.textContent=name;$('keyboard').append(e)});
let audio,master,activeNodes=[],ticker,state='idle',cfg,plan,idx=0,started=0,held=0,loading=false,generation=0,voiceBuffers={intro:[],short:[]},tuning={},steadyTuning={},tuningPromise=null,previewToken=0,previewTimer=null,previewPlaying=false;const voiceClipCache=new Map();
const buffers=new Map(),pending=new Map();
function read(){const c={};for(const id of fields)c[id]=bools.includes(id)?$(id).checked:numeric.includes(id)?Number($(id).value):$(id).value;c.instruments=[...$('instruments').querySelectorAll('input:checked')].map(e=>e.value);c.volume=Number($('volume').value);return c}
function apply(c){if(previewPlaying)stopPreview();for(const id of fields){if(bools.includes(id))$(id).checked=c[id];else $(id).value=c[id]};for(const input of $('instruments').querySelectorAll('input'))input.checked=c.instruments.includes(input.value);$('volume').value=c.volume;updateVolume();refresh();syncWake()}
function save(){try{localStorage.setItem('little-ears-v5',JSON.stringify(read()))}catch{}}
function refresh(){
 let c=read();for(const opt of $('root').options)opt.disabled=Number(opt.value)!==-1&&c.noteSet==='natural'&&!NATURALS.includes(Number(opt.value));if(c.root!==-1&&c.noteSet==='natural'&&!NATURALS.includes(c.root)){$('root').value=0;c=read()}
 $('scale-field').classList.toggle('hide',c.mode==='pitch');$('degree-field').classList.toggle('hide',c.mode==='pitch');
 const randomStart=c.root===-1,rootText=randomStart?'Random start':NAMES[c.root];let keys=randomStart?(c.noteSet==='natural'?NATURALS:Array.from({length:12},(_,i)=>i)):sequence(c.root,c.cycle,c.noteSet==='natural');$('key-route').classList.toggle('random-pool',randomStart);$('key-route').replaceChildren(...keys.map(k=>{const el=document.createElement('span');el.textContent=NAMES[k];return el}));
 $('route-help').textContent=c.cycle==='random'?(randomStart?'Chooses a different random start each session, then shuffles through the pool.':'Starts on '+NAMES[c.root]+', then shuffles the selected notes without repeats until all have played.'):c.noteSet==='natural'&&['fourths','fifths'].includes(c.cycle)?'Accidental keys are skipped, so this is a filtered circle.':c.noteSet==='natural'&&c.mode!=='pitch'?'Key roots are natural notes; scale tones still follow the chosen musical key.':'';
 if(randomStart&&c.cycle!=='random')$('route-help').textContent='Chooses a random allowed starting note and avoids repeating the last session’s start. '+$('route-help').textContent;
 if(c.noteSet==='natural'&&c.mode!=='pitch'&&!$('route-help').textContent.includes('scale tones'))$('route-help').textContent+=' Scale tones still follow the chosen musical key.';
 const p=c.pattern==='updown'?'up and down':c.pattern;
 $('summary').textContent=c.minutes+' min · '+c.block+'s per '+(c.mode==='pitch'?'pitch family':'key')+' · '+rootText+(c.mode==='pitch'?'':' '+c.scale)+' · octaves '+c.lo+'–'+c.hi+' ('+p+') · '+(c.instruments.length?c.instruments.join(', '):'Choose an instrument')+'.';
 if(state==='idle'||state==='done'){$('big-note').textContent=randomStart?'?':NAMES[c.root];$('sub-note').textContent=c.mode==='pitch'?'Pitch family':'Starting key · '+c.scale;$('instrument').textContent=c.instruments.join(' · ')||'Choose an instrument';$('context').textContent=c.mode==='pitch'?'Same note, different voices':c.mode==='degrees'?'One key, seven scale degrees':'One key, seven diatonic chords';$('remaining').textContent=fmt(c.minutes*60);highlight(randomStart?[]:[c.root]);$('block-status').textContent=c.block+' seconds per '+(c.mode==='pitch'?'pitch family':'key')}
 save();
}
function updateVolume(){const v=Number($('volume').value);$('voltext').value=v+'%';if(master&&audio)master.gain.setTargetAtTime(v/100*.55,audio.currentTime,.04)}
function fmt(s){s=Math.max(0,Math.ceil(s));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')}
function highlight(notes){for(const el of $('keyboard').children)el.classList.toggle('active',notes.includes(Number(el.dataset.note)))}
const screenWake=makeScreenWake({
 request:navigator.wakeLock?.request?.bind(navigator.wakeLock),
 report:status=>{
  const messages={idle:$('keepAwake').checked?'Screen will stay awake during playback if supported.':'Normal screen timeout.',requesting:'Keeping screen awake…',active:'Screen awake · active',unsupported:'Screen wake lock unavailable here. Open in your phone browser or adjust screen timeout.',denied:'Phone/browser declined screen wake lock. Try Chrome, or adjust screen timeout.',released:'Screen wake lock ended. Toggle this option off and on to retry.'};
  $('wake-status').textContent=messages[status];
 }
});
function syncWake(){void screenWake.sync($('keepAwake').checked&&state==='playing'&&!document.hidden)}
$('keepAwake').addEventListener('change',()=>{save();syncWake()});
function setState(s){state=s;$('state').textContent=({idle:'Ready',preparing:'Preparing',playing:'Listening',paused:'Paused',done:'Finished'})[s];$('orbit').classList.toggle('playing',s==='playing');
 $('start').disabled=s==='playing'||s==='preparing';$('start').textContent=s==='paused'?'▶ Resume':'▶ Start listening';$('pause').disabled=s!=='playing';$('stop').disabled=s==='idle'||s==='done';
 for(const el of $('settings').querySelectorAll('select,input'))el.disabled=['playing','paused','preparing'].includes(s);
 for(const el of document.querySelectorAll('[data-preset],#reset,#preview-voice'))el.disabled=['playing','paused','preparing'].includes(s);
 syncWake();
}
function phoneView(setup){if(!setup&&previewPlaying)stopPreview();$('room-layout').classList.toggle('setup-open',setup);$('phone-setup').setAttribute('aria-pressed',setup);$('phone-listen').setAttribute('aria-pressed',!setup);if(matchMedia('(max-width:760px)').matches)$('room-layout').scrollIntoView({block:'start',behavior:'smooth'})}
$('phone-setup').onclick=$('configure').onclick=()=>phoneView(true);$('phone-listen').onclick=$('setup-done').onclick=()=>phoneView(false);
async function ensureContext(){
 if(!audio){const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)throw Error('This browser does not support audio playback.');try{audio=new Audio({sampleRate:24000})}catch{audio=new Audio()};master=audio.createGain();master.gain.value=0;const limiter=audio.createDynamicsCompressor();limiter.threshold.value=-10;limiter.knee.value=9;limiter.ratio.value=6;master.connect(limiter);limiter.connect(audio.destination)}
 await audio.resume();updateVolume();
}
function loadVoiceClip(speaker,style,i){
 const key=speaker+'/'+style+'-'+i;
 if(!voiceClipCache.has(key))voiceClipCache.set(key,fetch('labels-v5/'+key+'.wav').then(r=>{if(!r.ok)throw Error('Voice label missing');return r.arrayBuffer()}).then(b=>audio.decodeAudioData(b)).catch(err=>{voiceClipCache.delete(key);throw err}));
 return voiceClipCache.get(key);
}
async function ensureAudio(){
 await ensureContext();
 const json=async(path)=>{const r=await fetch(path);if(!r.ok)throw Error('Tuning data missing');return r.json()};
 if(!tuningPromise)tuningPromise=Promise.all([json('instruments-v3/tuning.json'),json('steady-v4/tuning.json')]).then(([t,st])=>{tuning=t;steadyTuning=st}).catch(e=>{tuningPromise=null;throw e});
 if(cfg.announce==='off'){await tuningPromise;voiceBuffers={intro:[],short:[]};return}
 const [intro,short]=await Promise.all([Promise.all(Array.from({length:12},(_,i)=>loadVoiceClip(cfg.speakerVoice,'intro',i))),Promise.all(Array.from({length:12},(_,i)=>loadVoiceClip(cfg.speakerVoice,'short',i))),tuningPromise]);voiceBuffers={intro,short};
}
function stopPreview(){
 previewToken++;clearTimeout(previewTimer);previewTimer=null;if(previewPlaying)silence();previewPlaying=false;$('preview-voice').textContent='▶ Preview voice';$('preview-status').textContent='Hear the introduction and short note name.';
}
$('preview-voice').addEventListener('click',async()=>{
 if(!['idle','done'].includes(state))return;if(previewPlaying){stopPreview();return}
 const speaker=$('speakerVoice').value,token=++previewToken;previewPlaying=true;$('preview-voice').textContent='Stop preview';$('preview-status').textContent='Preparing voice preview…';
 try{
  await ensureContext();const a=await loadVoiceClip(speaker,'intro',0),b=await loadVoiceClip(speaker,'short',0);if(token!==previewToken||!previewPlaying)return;
  const now=audio.currentTime+.06;playSource(a,now,a.duration,1,.76);playSource(b,now+a.duration+.45,b.duration,1,.76);$('preview-status').textContent='“This is the note C.” Then “C.”';
  previewTimer=setTimeout(()=>{if(token===previewToken){previewPlaying=false;$('preview-voice').textContent='▶ Preview voice';$('preview-status').textContent='Preview finished.'}},(a.duration+b.duration+.65)*1000);
 }catch{if(token!==previewToken)return;stopPreview();$('preview-status').textContent='Preview could not load. Try again.'}
});
$('speakerVoice').addEventListener('change',()=>stopPreview());
function sampleSpec(name,midi){
 const steady=cfg.pitchStyle==='steady',verified=steady?steadyTuning:null,key=sampleKey(name,midi,verified),anchor=sampleAnchor(name,midi,verified);
 return {cacheKey:(steady?'steady-v4':'instruments-v3')+'/'+key,rate:2**((midi-anchor)/12)*((steady?steadyTuning:tuning)[key]||1)};
}
function eventKeys(e){return [...new Set(e.midi.map(m=>sampleSpec(e.instrument,m).cacheKey))]}
function getBuffer(key){
 if(buffers.has(key)){const b=buffers.get(key);buffers.delete(key);buffers.set(key,b);return Promise.resolve(b)}
 if(pending.has(key))return pending.get(key);
 const promise=fetch(key+'.mp3').then(r=>{if(!r.ok)throw Error('Instrument clip missing: '+key);return r.arrayBuffer()}).then(b=>audio.decodeAudioData(b)).then(b=>{buffers.set(key,b);pending.delete(key);return b}).catch(e=>{pending.delete(key);throw e});
 pending.set(key,promise);return promise;
}
function trimCache(){const keep=new Set((plan?.events.slice(idx,idx+5)||[]).flatMap(eventKeys));for(const key of buffers.keys()){if(buffers.size<=36)break;if(!keep.has(key))buffers.delete(key)}}
function prefetch(from=idx,n=4){if(!plan)return Promise.resolve();const keys=[...new Set(plan.events.slice(from,from+n).flatMap(eventKeys))];return Promise.all(keys.map(getBuffer)).then(()=>trimCache())}
function playSource(buffer,when,duration,rate,gainValue){
 const source=audio.createBufferSource(),gain=audio.createGain();source.buffer=buffer;source.playbackRate.value=rate;source.connect(gain);gain.connect(master);
 const dur=Math.min(duration,buffer.duration/rate),end=when+dur;
 if(dur<.04)return;
 gain.gain.setValueAtTime(.0001,when);gain.gain.linearRampToValueAtTime(gainValue,when+Math.min(.032,dur*.2));gain.gain.setValueAtTime(gainValue,Math.max(when+Math.min(.032,dur*.2),end-Math.min(.12,dur*.25)));gain.gain.linearRampToValueAtTime(.0001,end);
 const obj={source,gain};activeNodes.push(obj);source.start(when);source.stop(end+.008);source.onended=()=>{activeNodes=activeNodes.filter(n=>n!==obj);try{source.disconnect();gain.disconnect()}catch{}};
}
function silence(){if(audio){const now=audio.currentTime;for(const {source,gain} of activeNodes){try{gain.gain.cancelScheduledValues(now);gain.gain.setTargetAtTime(.0001,now,.012);source.stop(now+.055)}catch{}}activeNodes=[]}}
function show(e){$('player-title').textContent=cfg.mode==='pitch'?'Note name discovery':cfg.mode==='degrees'?'Scale degree discovery':'Harmony discovery';$('big-note').textContent=cfg.mode==='pitch'?e.label:cfg.mode==='chords'?e.roman:e.label;$('sub-note').textContent=cfg.mode==='pitch'?'Target '+hz(e.midi[0]).toFixed(2)+' Hz':e.pitch+' · '+NAMES[e.root]+' '+cfg.scale;$('instrument').textContent=e.instrument+(e.extended?' · extended range':'')+(cfg.pitchStyle==='steady'?' · steady pitch':'');$('context').textContent=cfg.mode==='pitch'?'The '+e.pitch+' pitch family':cfg.mode==='chords'?e.midi.map(noteName).join(' · '):'Degree '+e.degree+' of '+NAMES[e.root];highlight(e.midi.map(m=>mod(m,12)))}
function updateClock(elapsed){$('elapsed').textContent=fmt(elapsed);$('remaining').textContent=fmt(plan.total-elapsed);$('progress').value=Math.min(1,elapsed/plan.total);const block=Math.min(plan.route.length-1,Math.floor(elapsed/cfg.block));$('block-status').textContent=NAMES[plan.route[block]]+' · '+fmt(Math.min(cfg.block-elapsed%cfg.block,plan.total-elapsed))+' until '+(cfg.cycle==='fixed'?'next block':'next key')}
function playEvent(e,elapsed){
 show(e);const now=audio.currentTime+.035,voice=voiceBuffers[e.cueStyle||'short'][mod(e.midi[0],12)];
 if(e.cue&&voice){playSource(voice,now,voice.duration,1,.76);$('notice').textContent=e.cueStyle==='intro'?'Voice cue: This is the note '+spoken(e.pitch)+'.':'Voice cue: '+spoken(e.pitch)+'.'}else $('notice').textContent='Listening to '+e.pitch+' · '+e.instrument;
 const remaining=Math.max(0,Math.min(e.dur,plan.total-elapsed-e.delay,cfg.block-(elapsed%cfg.block)-e.delay));
 for(const midi of e.midi){const spec=sampleSpec(e.instrument,midi),buffer=buffers.get(spec.cacheKey);if(buffer&&remaining>.12)playSource(buffer,now+e.delay,remaining,spec.rate,.75/e.midi.length)}
 idx++;prefetch(idx,4).catch(()=>{});trimCache();
}
function tick(){
 if(state!=='playing'||loading||!plan)return;
 const elapsed=held+(performance.now()-started)/1000;updateClock(elapsed);if(elapsed>=plan.total){finish(true);return}
 const e=plan.events[idx];if(!e||elapsed<e.at)return;
 // If the browser fell asleep, do not replay past notes or issue a burst of sounds.
 if(elapsed>e.at+e.delay+e.dur){idx++;return}
 const keys=eventKeys(e);
 if(keys.every(k=>buffers.has(k))){playEvent(e,elapsed);return}
 loading=true;held=elapsed;const token=generation;$('notice').textContent='Loading instrument sample…';
 Promise.all(keys.map(getBuffer)).then(()=>{if(token!==generation||state!=='playing')return;loading=false;started=performance.now();playEvent(e,held)}).catch(()=>{if(token!==generation)return;loading=false;started=performance.now();pause('Instrument clip could not load. Check your connection and resume.')});
}
function pause(msg){if(state!=='playing')return;if(!loading)held+=(performance.now()-started)/1000;generation++;loading=false;clearInterval(ticker);ticker=null;silence();setState('paused');$('notice').textContent=msg||'Paused. Resume when you are ready.'}
function finish(done){generation++;loading=false;clearInterval(ticker);ticker=null;silence();setState(done?'done':'idle');if(done){$('elapsed').textContent=fmt(plan.total);$('remaining').textContent='0:00';$('progress').value=1;$('player-title').textContent='Lovely listening!';$('big-note').textContent='♫';$('sub-note').textContent='Session complete';$('instrument').textContent='Time for a break';$('context').textContent='Come back whenever you like';$('block-status').textContent='Session ended';highlight([]);$('notice').textContent='All sound has stopped.'}else{$('elapsed').textContent='0:00';$('progress').value=0;$('player-title').textContent='Ready to play';$('notice').textContent='Stopped. Start a new session whenever you like.';refresh()}}
$('start').addEventListener('click',async()=>{
 if(state==='playing'||state==='preparing')return;stopPreview();const resuming=state==='paused';
 if(!resuming){cfg=read();if(!cfg.instruments.length){$('notice').textContent='Choose at least one instrument voice.';return}if(cfg.lo>cfg.hi){$('notice').textContent='Lowest octave must be at or below highest octave.';return}held=0;idx=0;plan=null;$('progress').value=0}
 const token=++generation;setState('preparing');$('notice').textContent='Preparing voice and instrument samples…';
 try{
  await ensureAudio();if(token!==generation)return;
  if(!resuming){try{cfg.previousStart=Number.parseInt(localStorage.getItem('little-ears-last-start'),10)}catch{};plan=planSession(cfg,{intro:voiceBuffers.intro.map(b=>b.duration),short:voiceBuffers.short.map(b=>b.duration)});idx=0}
  await prefetch(idx,2);if(token!==generation)return;if(!resuming)try{localStorage.setItem('little-ears-last-start',String(plan.route[0]))}catch{}
  if(document.hidden){setState('paused');$('notice').textContent='Ready. Return to this page and tap Resume.';return}
  started=performance.now();setState('playing');if(matchMedia('(max-width:760px)').matches)phoneView(false);$('notice').textContent='Start quietly and adjust as needed.';tick();ticker=setInterval(tick,55);
 }catch(e){if(token!==generation)return;setState(resuming?'paused':'idle');$('notice').textContent='Audio could not load. Check your connection and try again.'}
});
$('pause').addEventListener('click',()=>pause());$('stop').addEventListener('click',()=>finish(false));
$('settings').addEventListener('change',e=>{if(e.target.id==='lo'&&Number($('lo').value)>Number($('hi').value))$('hi').value=$('lo').value;if(e.target.id==='hi'&&Number($('hi').value)<Number($('lo').value))$('lo').value=$('hi').value;refresh()});
$('volume').addEventListener('input',()=>{updateVolume();save()});document.querySelectorAll('[data-preset]').forEach(b=>b.addEventListener('click',()=>apply({...presets[b.dataset.preset],volume:Number($('volume').value),keepAwake:$('keepAwake').checked})));$('reset').addEventListener('click',()=>apply(defaults));
document.addEventListener('visibilitychange',()=>{if(document.hidden){stopPreview();pause('Paused when you left the page. Return and tap Resume.')}});window.addEventListener('pagehide',()=>{stopPreview();pause()});
let saved;try{saved=JSON.parse(localStorage.getItem('little-ears-v5'));if(!saved){const old=JSON.parse(localStorage.getItem('little-ears-v4'))||JSON.parse(localStorage.getItem('little-ears-v3'))||JSON.parse(localStorage.getItem('little-ears-v2'));if(old)saved={...old,speakerVoice:'male'}}}catch{};apply({...defaults,...(saved||{})});setState('idle');
