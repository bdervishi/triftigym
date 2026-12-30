import wave, numpy as np
SR=44100; rng=np.random.default_rng(7); end=9.5; N=int((end+.4)*SR); dry=np.zeros((N,2)); wet=np.zeros((N,2))
exec(open('kern.py').read())
n0=lambda s:int(s*SR)
def boom(k=1.): m=n0(1.1); t=np.arange(m)/SR; return np.exp(-t/.30)*np.sin(2*np.pi*(38*t+14*k*(1-np.exp(-t/.05))))+.5*lowpass(rng.standard_normal(m),700)*np.exp(-t/.06)
def eisen(f=210,d=.5): # iron plate
    m=n0(d*5); t=np.arange(m)/SR; x=sum(a*np.exp(-t/(d*e))*np.sin(2*np.pi*f*r*t+r) for r,a,e in ((1,.8,.6),(2.76,.7,1),(5.40,.45,.7),(8.93,.3,.4),(3.9,.35,.8),(12.1,.15,.25))); return x+.9*lowpass(rng.standard_normal(m),5000)*np.exp(-t/.012)
def luft(sec,a,b,p=2): # rising or falling air
    m=n0(sec); x=rng.standard_normal(m); lo=lowpass(x,a); hi=lowpass(x,b); w=np.linspace(0,1,m); y=lo/np.abs(lo).max()*(1-w)+hi/np.abs(hi).max()*w; return y*w**p*np.minimum(1,(1-w)/.02)
# thread flies in
put(luft(1.48,300,4500,2.2),.02,.34,0,.2); m=n0(1.45); t=np.arange(m)/SR; put(np.sin(2*np.pi*(110*t+95*t**3))*(t/1.45)**2*np.minimum(1,(1.45-t)/.03),.05,.13,0,.4)
for i in range(16): put(bell(84+[0,2,4,7,9][i%5]+12*(i%2),.16),.15+i*.082,.045,np.sin(i*.9)*.7,.6)
# card, plates
put(boom(1.3),1.5,.95,0,.3); [put(bell(n,.9),1.5,.13,p,.6) for n,p in ((60,-.3),(67,.3),(76,0))]
for a,f,v in ((2.0,185,.42),(2.25,247,.30)): put(eisen(f),a,v,-.35,.45); put(eisen(f*1.03),a,v,.35,.45); put(boom(.8),a,.55*v/.42,0,.2); put(luft(.4,500,3500,3),a-.4,.16,0,.1)
# lift, three rays
put(whoosh(.55,900),2.6,.26,0,.2)
for i,n in enumerate((72,76,79)): put(bell(n,.9),3+i*.12,.26,(i-1)*.4,.6)
put(boom(.9),3.0,.55,0,.3); put(luft(.5,3000,500,.6)[::-1],3.0,.12,0,.4)
# dust becomes the word
for i in range(64): u=i/64; put(bell(79+[0,2,4,7,9,12,14,16][rng.integers(8)]+(12 if rng.random()<.4 else 0),.12+.1*rng.random()),3.15+1.6*u+.03*rng.random(),.018+.045*u,1.3*u-.65,.7)
put(luft(1.5,700,6000,1.5),3.25,.15,.2,.3); put(bell(84,.7),4.75,.14,.4,.6)
# TRAIN. EARN. REPEAT.
for i,(a,c) in enumerate(((5,(48,60,64)),(5.5,(53,65,69)),(6,(55,67,71)))): put(boom(.7),a,.55,0,.15); put(eisen(300+40*i,.22),a,.15,0,.4); [put(pluck(n,.38,.7),a,.17,(k-1)*.3,.4) for k,n in enumerate(c)]; put(luft(.18,900,4000,2),a-.18,.10,0,.1)
# last chord
put(luft(.45,500,7000,2.5),6.05,.22,0,.3); put(boom(1.4),6.5,.95,0,.35); [put(pad(n,2.95),6.5,.075,p,.6) for n,p in ((48,0),(55,-.3),(60,.3),(64,-.2),(67,.2),(74,0))]
for i,n in enumerate((60,64,67,72,76,79,84)): put(bell(n,1.3),6.5+i*.045,.11,(i-3)*.2,.8)
for i in range(26): put(bell(91+[0,2,4,7,9][rng.integers(5)],.14),6.75+i*.055+.02*rng.random(),.028*(1-i/30),rng.uniform(-.8,.8),.8)
[put(pad(n,5.2),1.5,.035,0,.5) for n in (36,48,55)]
n=n0(2.2); ir=rng.standard_normal((n,2))*np.exp(-np.arange(n)/SR/.55)[:,None]; ir[:n0(.012)]=0; L=1<<(N+n).bit_length()
rev=np.stack([np.fft.irfft(np.fft.rfft(wet[:,c],L)*np.fft.rfft(lowpass(ir[:,c],5000),L),L)[:N] for c in (0,1)],1); mix=dry+rev*.05
k=n0(end); f=n0(.9); mix=mix[:k]; mix[-f:]*=np.linspace(1,0,f)[:,None]**1.3; mix=np.tanh(mix/np.abs(mix).max()*2.2)/np.tanh(2.2)*.84
w=wave.open("ton.wav","wb"); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix*32767).astype("<i2").tobytes()); w.close()
r=[np.sqrt((mix[int(i*SR/4):int((i+1)*SR/4)]**2).mean()) for i in range(38)]; print(' '.join(f'{20*np.log10(x+1e-6):.0f}' for x in r))
