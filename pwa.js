const install=document.getElementById('install-app');
const offline=document.getElementById('offline-app');
const status=document.getElementById('app-status');
let promptEvent=null,registration=null,busy=false;
const installed=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
function updateInstall(){
 install.hidden=installed();
}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();promptEvent=e;updateInstall()});
window.addEventListener('appinstalled',()=>{promptEvent=null;updateInstall();status.textContent='Little Ears is installed.'});
install.addEventListener('click',async()=>{
 if(promptEvent){const p=promptEvent;promptEvent=null;try{await p.prompt()}catch{}}
 else status.textContent='Open in your phone browser: Chrome menu → Install app / Add to Home screen; on iPhone, Safari Share → Add to Home Screen.';
});
function send(type){navigator.serviceWorker.controller?.postMessage({type})}
function onWorkerMessage(e){
 const data=e.data;if(!data||typeof data.type!=='string')return;
 if(data.type==='offline-progress'){status.textContent='Downloading audio for offline use: '+data.done+' / '+data.total;return}
 if(data.type==='offline-ready'){busy=false;offline.disabled=false;offline.textContent='Offline ready';status.textContent='All audio and app files are saved on this device. Your browser may clear stored files.';return}
 if(data.type==='offline-missing'){busy=false;offline.disabled=false;offline.textContent='Download for offline';status.textContent='Optional: save the audio (~16 MB) to listen without internet.';return}
 if(data.type==='offline-error'){busy=false;offline.disabled=false;status.textContent='Download incomplete. Check your connection or storage and try again.'}
}
if('serviceWorker' in navigator){
 navigator.serviceWorker.addEventListener('message',onWorkerMessage);
 navigator.serviceWorker.addEventListener('controllerchange',()=>{if(!busy)send('offline-check')});
 navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}).then(async r=>{
  registration=r;await navigator.serviceWorker.ready;
  if(navigator.serviceWorker.controller)send('offline-check');
 }).catch(()=>{offline.disabled=true;status.textContent='Offline saving is unavailable in this browser.'});
 offline.addEventListener('click',()=>{
  if(!navigator.serviceWorker.controller){status.textContent='App is preparing. Refresh this page if needed.';return}
  busy=true;offline.disabled=true;status.textContent='Preparing audio download…';send('offline-download');
 });
}else{offline.disabled=true;status.textContent='Offline saving is unavailable in this browser.'}
updateInstall();
