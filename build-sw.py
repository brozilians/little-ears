from pathlib import Path
import hashlib,json
root=Path(__file__).resolve().parents[1]/'dist'
files=sorted(p.relative_to(root).as_posix() for p in root.rglob('*') if p.is_file() and p.name!='sw.js')
h=hashlib.sha256()
for f in files:
 h.update(f.encode());h.update((root/f).read_bytes())
version=h.hexdigest()[:16]
shell=[f for f in files if '/' not in f]
assets=[f for f in files if '/' in f]
body="""const SCOPE=self.registration.scope;
const PREFIX='little-ears:'+SCOPE+':';
const CACHE=PREFIX+VERSION;
const abs=f=>new URL(f,SCOPE).href;
const shellURLs=SHELL.map(abs);
const allURLs=[...SHELL,...ASSETS].map(abs);
const known=new Set(allURLs);
let download=null;
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(shellURLs))));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith(PREFIX)&&key!==CACHE)await caches.delete(key);
 await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(e.request.method!=='GET'||!u.href.startsWith(SCOPE)||u.origin!==self.location.origin)return;
 const key=e.request.mode==='navigate'&&u.pathname===new URL(SCOPE).pathname?abs('index.html'):u.href;
 if(!known.has(key)||e.request.headers.has('range'))return;
 e.respondWith((async()=>{
  const cache=await caches.open(CACHE),saved=await cache.match(key);if(saved)return saved;
  const response=await fetch(key);if(response.ok)await cache.put(key,response.clone());return response;
 })());
});
const tell=(client,data)=>client?.postMessage(data);
async function missing(cache){const keys=new Set((await cache.keys()).map(r=>r.url));return allURLs.filter(u=>!keys.has(u))}
self.addEventListener('message',e=>{
 const type=e.data?.type,client=e.source;
 if(type==='offline-check')e.waitUntil((async()=>{
  if(download)return;
  try{const c=await caches.open(CACHE);tell(client,{type:(await missing(c)).length?'offline-missing':'offline-ready'})}catch{tell(client,{type:'offline-error'})}
 })());
 if(type==='offline-download')e.waitUntil((async()=>{
  if(download){await download;const c=await caches.open(CACHE);tell(client,{type:(await missing(c)).length?'offline-error':'offline-ready'});return}
  download=(async()=>{
   try{
    const c=await caches.open(CACHE),todo=await missing(c);let done=allURLs.length-todo.length;
    for(let i=0;i<todo.length;i+=8){
     await c.addAll(todo.slice(i,i+8));
     done+=Math.min(8,todo.length-i);tell(client,{type:'offline-progress',done,total:allURLs.length})
    }
    tell(client,{type:(await missing(c)).length?'offline-error':'offline-ready'});
   }catch{tell(client,{type:'offline-error'})}
  })();
  try{await download}finally{download=null}
 })());
});
"""
(root/'sw.js').write_text('const VERSION='+json.dumps(version)+';\nconst SHELL='+json.dumps(shell)+';\nconst ASSETS='+json.dumps(assets)+';\n'+body)
print(version,len(files),sum((root/f).stat().st_size for f in files))
