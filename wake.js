// Keep the screen awake only while listening in a visible page.
export function makeScreenWake({request,report}){
 let lock=null, pending=false, epoch=0;
 const release=async l=>{try{if(l&&!l.released)await l.release()}catch{}};
 return {
  async sync(wanted){
   if(!wanted){
    epoch++;pending=false;const old=lock;lock=null;report('idle');await release(old);return;
   }
   if(!request){report('unsupported');return}
   if(lock&&!lock.released){report('active');return}
   if(pending)return;
   pending=true;const token=++epoch;report('requesting');
   try{
    const next=await request('screen');
    if(token!==epoch){await release(next);return}
    pending=false;
    if(next.released){report('released');return}
    lock=next;
    next.addEventListener('release',()=>{if(lock===next){lock=null;report('released')}},{once:true});
    report('active');
   }catch{if(token===epoch){pending=false;report('denied')}}
  }
 };
}
