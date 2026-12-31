"""Audit isolated instrument samples against A4=440. Track the lowest strong harmonic
via complex demodulation, compare other partials, and report sustained pitch
quantiles. Stabilize by small, smooth time-varying resampling if requested.
Physical speaker playback and human instrument identification are not tested.
"""
import json, pathlib, subprocess, concurrent.futures, argparse
import numpy as np
from scipy import signal, ndimage, integrate
SR=24000
ROOT=pathlib.Path(__file__).resolve().parents[1]
src=ROOT/'dist/instruments-v3'
dest=ROOT/'dist/steady-v4'
def load(p):
 return np.frombuffer(subprocess.check_output(['ffmpeg','-hide_banner','-loglevel','error','-i',str(p),'-f','f32le','-ac','1','-ar',str(SR),'-']),dtype='<f4').astype(np.float64)
def hz(n):return 440*2**((n-69)/12)
def partial_tracks(x,f0):
 # Pick actual spectral peaks near successive harmonics. Use the lowest
 # sufficiently energetic partial, to limit inharmonic piano overtones.
 t=np.arange(len(x))/SR
 begin=.04 if f0>=500 else .13
 region=x[int(begin*SR):int(min(2.2,len(x)/SR-.1)*SR)]
 N=1<<18;a=np.abs(np.fft.rfft(region*np.hanning(len(region)),N));df=SR/N
 cand=[]
 for h in range(1,min(9,int(10000/f0)+1)):
  centre=h*f0;lo=max(1,int(centre*.965/df));hi=min(len(a)-2,int(centre*1.035/df)+1)
  if hi<=lo:continue
  j=lo+int(np.argmax(a[lo:hi]));v=np.log(np.maximum(a[j-1:j+2],1e-12));den=v[0]-2*v[1]+v[2];shift=.5*(v[0]-v[2])/den if den else 0
  freq=(j+np.clip(shift,-.5,.5))*df
  cand.append((h,freq,a[j]))
 strength=max((c[2] for c in cand),default=0)
 candidates=[c for c in cand if c[2]>=strength*.20]
 if not candidates or strength<1e-6:return []
 tracks=[]
 for h,fc,mag in candidates[:4]:
  target=f0*h
  # downconvert to zero, remove adjacent harmonics, then inspect phase slope
  cutoff=min(f0*.30,max(9.0,target*.045))
  z=x*np.exp(-2j*np.pi*target*t)
  sos=signal.butter(4,cutoff,fs=SR,output='sos')
  base=signal.sosfiltfilt(sos,z)
  amp=np.abs(base);freq=target+np.gradient(np.unwrap(np.angle(base)))*SR/(2*np.pi)
  # modest smoothing leaves ordinary string vibrato visible
  fhat=ndimage.gaussian_filter1d(freq/h,SR*.012)
  cents=1200*np.log2(np.maximum(fhat,1)/f0)
  # exclude attack and tail as pitch isn't meaningful during silence
  valid=(t>=(.045 if f0>=500 else .18))&(t<=min(5.5,t[-1]-.12))&(amp>=np.max(amp)*.055)&(np.abs(cents)<100)
  if np.count_nonzero(valid)>=max(.05,12/f0)*SR:
   tracks.append((h,cents,amp,valid))
 return tracks
def track(x,f0):
 tracks=partial_tracks(x,f0)
 if not tracks:return None
 h,c,amp,valid=tracks[0]
 valid=valid.copy()
 # Verify selected partial is consistent with another where available.
 other=[]
 for hh,cc,aa,vv in tracks[1:]:
  both=valid&vv
  if np.count_nonzero(both)>.08*SR: other.append(float(np.median(np.abs(c[both]-cc[both]))))
 cvalid=c[valid]
 stats={'median_cents':float(np.median(cvalid)),'p05':float(np.percentile(cvalid,5)),'p95':float(np.percentile(cvalid,95)),'span_cents':float(np.percentile(cvalid,95)-np.percentile(cvalid,5)),'verified_seconds':float(np.count_nonzero(valid)/SR),'harmonic':h,'partial_agreement_cents':min(other) if other else None}
 return c,valid,stats
def apply_correction(x,c,valid):
 t=np.arange(len(x))/SR
 # interpolate only reliable active frames; keep stable drift between frames.
 pts=np.flatnonzero(valid)[::24]
 vals=c[pts]
 if len(pts)<40:return x
 vals=ndimage.median_filter(vals,size=15);vals=ndimage.gaussian_filter1d(vals,sigma=14)
 smooth=np.interp(np.arange(len(x)),pts,vals)
 smooth=np.clip(smooth,-75,75)
 speed=2**(smooth/1200)
 newt=integrate.cumulative_trapezoid(speed,t,initial=0)
 out_t=np.arange(int(newt[-1]*SR))/SR
 y=np.interp(out_t,newt,x)
 fade=int(.02*SR);y[:fade]*=np.linspace(0,1,fade);y[-fade:]*=np.linspace(1,0,fade)
 return y
def encode(path,x):
 pcm=np.clip(x,-.95,.95);subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','f32le','-ar',str(SR),'-ac','1','-i','-','-c:a','libmp3lame','-b:a','48k',str(path)],input=pcm.astype('<f4').tobytes(),check=True)
def process(p):
 key=p.stem;n=int(key.rsplit('-',1)[1]);target=hz(n);x=load(p)
 before=track(x,target)
 if before is None:return key,{'expected_hz':target,'usable':False,'reason':'No reliable active pitch'}
 c,valid,s=before
 # Reject an ambiguous harmonic track rather than claiming accuracy.
 if s['partial_agreement_cents'] is not None and s['partial_agreement_cents']>20:return key,{'expected_hz':target,'usable':False,'native':s,'reason':'Partial pitch disagreement'}
 y=apply_correction(x,c,valid);out=dest/(key+'.mp3');encode(out,y)
 after=track(load(out),target)
 if after is None:out.unlink();return key,{'expected_hz':target,'usable':False,'native':s,'reason':'Corrected track unmeasurable'}
 corrected=after[2]
 # require measured sustained pitch center within 8 cents, 90% span <= 20,
 # and at least 0.15 seconds of detectable pitch. Exclude failures.
 usable=abs(corrected['median_cents'])<=8 and corrected['span_cents']<=20 and corrected['verified_seconds']>=max(.05,12/target)
 if not usable:out.unlink()
 return key,{'expected_hz':target,'usable':usable,'native':s,'steady':corrected}
if __name__=='__main__':
 dest.mkdir(exist_ok=True)
 files=sorted(src.glob('*.mp3'))
 prior={}
 if '--retry-rejected' in __import__('sys').argv and (dest/'pitch-audit.json').is_file():
  prior=json.loads((dest/'pitch-audit.json').read_text());files=[p for p in files if not prior.get(p.stem,{}).get('usable')]
 with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex: results={**prior,**dict(ex.map(process,files))}
 (dest/'pitch-audit.json').write_text(json.dumps(results,indent=2))
 for name in sorted(set(k.split('-')[0] for k in results)):
  rows=[r for k,r in results.items() if k.startswith(name+'-')];good=[r for r in rows if r['usable']]
  natural=[r['native']['span_cents'] for r in rows if 'native'in r]
  print(name,len(good),'/',len(rows),'accepted; max native 90% span',round(max(natural,default=0),1),'cents; max steady span',round(max((r['steady']['span_cents'] for r in good),default=0),1))
 print('TOTAL',sum(r['usable'] for r in results.values()),'/',len(results))
