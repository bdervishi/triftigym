# Music and sounds, made from scratch, on the same clock as the pictures. usage: ton.py <film> <out.wav> [takt.json of story.cjs or stadt/film-text.cjs]
import json, os, sys, wave
import numpy as np
film, out = sys.argv[1:3]; SR = 44100; rng = np.random.default_rng(7)
STORY = film in ("spiel", "samstag"); end = json.load(open(sys.argv[3]))["ende"] if STORY or film == "stadt" else json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "texte.json")))[film]["ende"]; N = int((end+.4)*SR); dry = np.zeros((N,2)); wet = np.zeros((N,2))
hz = lambda n: 440*2**((n-69)/12)
def put(x, t, vol=.5, pan=0, send=.3):
    i = int(t*SR); 
    if i >= N or i < 0: return
    x = x[:N-i]; s = np.stack([x*np.sqrt((1-pan)/2), x*np.sqrt((1+pan)/2)], 1)*vol; dry[i:i+len(x)] += s; wet[i:i+len(x)] += s*send
def env(n, a, d): t = np.arange(n)/SR; return np.minimum(1, t/a)*np.exp(-t/d)
def pluck(n, d=.42, bright=1.): m = int(SR*d*5); t = np.arange(m)/SR; f = hz(n); return env(m,.003,d)*(np.sin(2*np.pi*f*t+bright*1.4*np.exp(-t/.07)*np.sin(2*np.pi*3*f*t))+.25*np.exp(-t/.10)*np.sin(2*np.pi*4*f*t))
def bell(n, d=.7): m = int(SR*d*5); t = np.arange(m)/SR; f = hz(n); return env(m,.002,d)*(np.sin(2*np.pi*f*t)+.45*np.exp(-t/.25)*np.sin(2*np.pi*2.76*f*t)+.2*np.exp(-t/.1)*np.sin(2*np.pi*5.4*f*t))
def pad(n, sec): m = int(SR*sec); t = np.arange(m)/SR; f = hz(n); e = np.minimum(1, t/.7)*np.minimum(1, (sec-t)/.7); return e*sum(np.sin(2*np.pi*f*k*(1+c)*t+k)/k**2 for k in (1,2,3) for c in (-.0016,.0016))/3
def lowpass(x, c): a = 1-np.exp(-2*np.pi*c/SR); k = np.exp(-np.arange(int(SR/c*3))*2*np.pi*c/SR)*a; n = len(x)+len(k); L = 1 << (n-1).bit_length(); return np.fft.irfft(np.fft.rfft(x,L)*np.fft.rfft(k,L), L)[:len(x)]
def kick(): m = int(.35*SR); t = np.arange(m)/SR; return np.exp(-t/.11)*np.sin(2*np.pi*(46*t+9*(1-np.exp(-t/.035))))
def hat(): m = int(.07*SR); x = rng.standard_normal(m); return (x-lowpass(x,6000))*np.exp(-np.arange(m)/SR/.018)
def hop(n=62): m = int(.22*SR); t = np.arange(m)/SR; f = hz(n)*(1+.5*np.minimum(1, t/.14)); return np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-t/.07)*np.minimum(1, t/.004)
def whoosh(sec, c=900): m = int(sec*SR); x = lowpass(rng.standard_normal(m), c); return x/np.abs(x).max()*np.sin(np.pi*np.arange(m)/m)**2
def math_pan(i): return float(.6*np.sin(2*np.pi*i/18))
def checkin(t, p=0): put(bell(76,.35), t, .20, p, .5); put(bell(83,.5), t+.09, .22, p, .5)
BEAT = 60/100; BAR = 4*BEAT; CH = [(48,[60,64,67,71]),(45,[57,60,64,67]),(41,[57,60,64,65]),(43,[55,59,62,67])]; last = end-2.9
for b in range(int(end/BAR)+1):
    root, ch = CH[b % 4]; t0 = b*BAR
    if t0 > end-.3: break
    for n in ch: put(pad(n, min(BAR+.7, end+.3-t0)), t0, .030, 0, .5)
    put(pluck(root-12+12,.5,.4), t0, .20, 0, .1); put(pluck(root,.35,.4), t0+2.5*BEAT, .13, 0, .1)
    for i in range(8):
        t = t0+i*BEAT/2
        if t > end-1.4: break
        n = ch[[0,2,1,3,2,1,3,2][i]]+12; put(pluck(n,.30,.8), t, .085+.03*(i % 4 == 0), (-.35,.35)[i % 2], .55)
        if b >= 1: put(hat(), t+BEAT/4*.0, .022 if i % 2 else .010, .2, .1)
    if b >= 1: [put(kick(), t0+k*BEAT, .30, 0, 0) for k in (0,2) if t0+k*BEAT < end-1.4]
for i, n in enumerate((60,64,67,72,76)): put(bell(n,1.1), end-2.35+i*.05, .10, (i-2)*.2, .7)
if film == "mitglied":
    for t in (.55,6.0,11.6,14.95): put(hop(), t, .20, 0, .3)
    put(whoosh(3.3,500), 2.4, .10, .2, .2); put(whoosh(2.4,500), 12.5, .10, -.2, .2); checkin(6.38,.2); checkin(11.98,-.2)
    [put(bell(n,.35), 12.1+i*.06, .15, 0, .5) for i, n in enumerate((79,84,88))]
    m = int(2.6*SR); x = lowpass(rng.standard_normal(m),260); x /= np.abs(x).max(); put(x*(.6+.4*np.sin(2*np.pi*5.2*np.arange(m)/SR))*np.sin(np.pi*np.arange(m)/m)**.4, 8.0, .10, 0, .1)
    for i, t in enumerate([15.17]+[15.35+k*.21+1.75*.985+.12 for k in range(11)]): put(bell([72,74,76,79,81,84,86,88,91,93,96,96][i],.30), t, .16, ((i % 3)-1)*.3, .4)
if film == "studio":
    put(whoosh(2.2,700), 2.3, .12, 0, .3); put(whoosh(1.3,900), 8.4, .14, 0, .3)
    for i in range(8): a = 5.5+i*.70; put(hop(60+[0,2,4,7,9,12,14,16][i]), a, .12, (i % 3-1)*.3, .3); checkin(a+.16, (i % 3-1)*.2); a > 8.3 and put(bell(72+[0,2,4,7,9,12,14,16][i],.25), a+.66, .10, 0, .4)
if film == "livefloor":
    for t in (1.75,11.55,13.72): put(hop(), t, .20, 0, .3)
    m = int(2.4*SR); t = np.arange(m)/SR; put(np.sin(2*np.pi*(500*t+90*t*t))*np.sin(np.pi*t/2.4)**2*(.6+.4*np.sin(2*np.pi*11*t)), 3.2, .035, 0, .6); put(whoosh(2.4,800), 3.2, .10, 0, .3)
    for i in range(6): put(bell(88 if i == 2 else 67,.30), 6.2+i*.07, .22 if i == 2 else .05, 0, .5); put(bell(88 if i == 2 else 67,.25), 9.4+i*.08, .22 if i == 2 else .05, 0, .4)
    put(whoosh(1.9,500), 12.1, .10, .2, .2); checkin(14.0)
SCALE = [0,2,4,7,9,12,14,16,19,21,24]
if film == "wunsch":
    for t in (.7,1.45,2.9,10.85): put(hop(), t, .18, 0, .3)
    put(whoosh(1.5,700), 2.75, .08, 0, .3); put(whoosh(1.7,900), 5.5, .14, 0, .3); put(whoosh(1.6,900), 9.6, .12, 0, .3); put(bell(72,.35), 5.1, .18, 0, .5)
    for i in range(20): put(bell(72+SCALE[i//2],.25), 5.55+i*.165+1.2, .09, ((i % 5)-2)*.22, .5)
    put(whoosh(1.5,500), 11.0, .09, .1, .2)
    for i in range(3): m = int(.16*SR); q = np.arange(m)/SR; put(np.sin(2*np.pi*170*q)*np.exp(-q/.035)+.3*lowpass(rng.standard_normal(m),900)*np.exp(-q/.02), 12.88+.42*i, .34, .1, .35)
    put(bell(79,.4), 13.8, .16, .1, .5); put(bell(86,.5), 13.95, .14, .1, .5)
if film == "woche":
    put(hop(), .55, .20, 0, .3)
    for i, t in enumerate((3.05,7.05,11.05)): put(hop(60+i*2), t, .18, 0, .3); checkin(t+.33, (-.2,.2,0)[i]); put(whoosh(1.6,600), (1.3,5.4,9.3)[i], .10, 0, .25)
    put(whoosh(1.8,900), 13.4, .13, 0, .3); [put(hop(55), 8.3+.42*k, .09, 0, .2) for k in range(3)]
    m = int(1.2*SR); x = lowpass(rng.standard_normal(m),260); x /= np.abs(x).max(); [put(x*np.sin(np.pi*np.arange(m)/m)**.5, t, .09, 0, .1) for t in (4.3,12.2)]
if film == "rundgang":
    for t in (1.75,2.95): put(hop(), t, .18, 0, .3)
    put(whoosh(1.6,1100), 3.1, .20, 0, .4); put(whoosh(1.3,600), 4.3, .10, .1, .2)
    for r, (t0, dur) in enumerate(((5.7,1.5),(9.25,.8),(11.05,.75),(12.7,.75))): put(hop(60+2*r), t0-.04, .14, 0, .3); [put(pluck(72+SCALE[(i//2+r) % 11],.12,1.4), t0+.12+dur*.8*i/18, .065, math_pan(i), .4) for i in range(18)]; put(bell(79+[0,2,5,9][r],.4), t0+dur+.1, .13, 0, .5)
if film == "empfang":
    for k, t in enumerate((.3,3.3,5.1,6.9,8.7,10.5,12.3)): [put(hat(), t+i*.035, .10 if t < 9 else .05, (i/9-.5)*.6, .3) for i in range(10)]; k and put(bell(79,.25), t+.3, .12 if t < 9 else .06, -.2, .5)
    put(hop(), 7.1, .16, .2, .3); [put(pluck(n,.16,.3), 7.5+i*.17, .22, .2, .3) for i, n in enumerate((55,51))]; put(whoosh(.6,1200), 8.25, .08, .3, .3); put(hop(67), 9.02, .20, .2, .3); checkin(9.36, .2)
    for i in range(4): a = 10.75+i*.62; put(hop(62+2*i), a, .10, (i % 3-1)*.3, .3); checkin(a+.14, (i % 3-1)*.2)
if film == "stadt":
    k = json.load(open(sys.argv[3])); cut = k["schnitte"]; m = int(end*SR); q = np.arange(m)/SR; air = lowpass(rng.standard_normal(m),420); air /= np.abs(air).max(); put(air*(.75+.25*np.sin(2*np.pi*.23*q)), 0, .10, 0, .1)
    def step(p): m = int(.13*SR); q = np.arange(m)/SR; put((lowpass(rng.standard_normal(m),1500)*2.2+.5*np.sin(2*np.pi*95*q))*np.exp(-q/.022)*np.minimum(1, q/.002), t, .20, p, .25)
    for i, t in enumerate(np.arange(.25, cut[2]-.1, .5)): step((-.12,.12)[i % 2])
    for i, t in enumerate(np.arange(cut[4]+.15, k["karte"]-.2, .5)): step((-.45,-.35)[i % 2])
    m = int(3.0*SR); q = np.arange(m)/SR; car = lowpass(rng.standard_normal(m),700); car /= np.abs(car).max(); put(car*np.exp(-((q-1.5)/.55)**2), cut[1]+.2, .16, -.6, .2)
    for i, t in enumerate(np.arange(cut[2]+.1, cut[3]-.1, .075)): put(hat(), t, .030, .1, .1)
    [put(bell(n,.30), cut[2]+.35+i*.16, .20, .15, .5) for i, n in enumerate((93,93))]
    for t in cut[1:]: put(whoosh(.7,1100), t-.38, .13, 0, .3)
    checkin(cut[3]+1.5, .15); put(hop(), cut[4]+.5, .14, .2, .3); put(hop(64), cut[4]+1.7, .12, .2, .3); put(whoosh(.9,900), k["karte"]-.15, .16, 0, .35); [put(bell(n,.4), k["karte"]+.45+i*.07, .13, (i-1)*.3, .5) for i, n in enumerate((79,84,88))]
if STORY:
    k = json.load(open(sys.argv[3])); wrong = k["falsch"]
    put(hop(), .22, .16, 0, .3)
    for i, t in enumerate(k["schritte"]): j = i if i < wrong else k["weg"]+i-wrong; put(pluck(67+SCALE[j % 5]+12*(j//10), .16, 1.2), t, .11, ((j % 5)-2)*.18, .4)
    if "frage" in k: [put(bell(n,.35), k["frage"]+.14+i*.15, .15, (-.4,.4)[i], .5) for i, n in enumerate((79,86))]; [put(hop(67+5*(i % 2)), k["frage"]+.75+i*.75, .07, (-.4,.4)[i % 2], .3) for i in range(3)]
    [put(pluck(n,.22,.3), k["klemmt"]+.06+i*.17, .30, 0, .3) for i, n in enumerate((55,51))]; put(whoosh(.55,1300), k["zurueck"]-.02, .13, 0, .3)
    checkin(k["fertig"]+.02); [put(bell(n,.4), k["fertig"]+.2+i*.07, .13, (i-1)*.3, .5) for i, n in enumerate((79,84,88,91))]
    put(whoosh(1.3,800), k["los"]-.05, .17, 0, .35); put(bell(84,.4), k["da"]+.02, .14, 0, .5); [put(hop(60), k["da"]+.1+i*np.pi/4.2, .07, 0, .2) for i in range(3)]
n = int(1.7*SR); ir = rng.standard_normal((n,2))*np.exp(-np.arange(n)/SR/.42)[:,None]; ir[:int(.012*SR)] = 0; L = 1 << (N+n).bit_length()
rev = np.stack([np.fft.irfft(np.fft.rfft(wet[:,c],L)*np.fft.rfft(lowpass(ir[:,c],4200),L), L)[:N] for c in (0,1)], 1); mix = dry+rev*.055
f = int(.9*SR); k = int(end*SR); mix = mix[:k]; mix[-f:] *= np.linspace(1,0,f)[:,None]**1.3; mix = np.tanh(mix/np.abs(mix).max()*1.5)/np.tanh(1.5)*.86
w = wave.open(out, "wb"); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix*32767).astype("<i2").tobytes()); w.close(); print("TON", film, round(k/SR,2))
