# Music for the reel about the game, made from scratch, with the game's own sounds on top. usage: jagd-ton.py <takt.json> <klang.wav> <out.wav>
# 100 beats a minute: every cut lies on a beat. The key is the one of the game (G), so that the lights play along.
import json, sys, wave
import numpy as np
takt = json.load(open(sys.argv[1])); SR = 44100; end = takt["ende"]; N = int(end*SR); BEAT = .6; rng = np.random.default_rng(11); dry = np.zeros((N, 2)); wet = np.zeros((N, 2)); duck = np.ones(N); cut = dict(zip(takt["namen"], takt["schnitte"]))
hz = lambda n: 440*2**((n-69)/12)
def put(x, t, vol, pan=0, send=.15, into=None):
    i = int(round(t*SR)); x = x[:max(0, N-i)]
    if i < 0 or not len(x): return
    s = np.stack([x*np.sqrt((1-pan)/2), x*np.sqrt((1+pan)/2)], 1)*vol*1.41; dry[i:i+len(x)] += s; wet[i:i+len(x)] += s*send
def low(x, c): a = 1-np.exp(-2*np.pi*c/SR); k = a*np.exp(-np.arange(int(SR/c*3))*2*np.pi*c/SR); L = 1 << (len(x)+len(k)).bit_length(); return np.fft.irfft(np.fft.rfft(x, L)*np.fft.rfft(k, L), L)[:len(x)]
T = lambda sec: np.arange(int(sec*SR))/SR
def kick(): t = T(.34); return np.exp(-t/.10)*np.sin(2*np.pi*(47*t+6.5*(1-np.exp(-t/.028))))+.25*np.exp(-t/.004)*rng.standard_normal(len(t))
def clap(): t = T(.22); x = rng.standard_normal(len(t)); x = low(x, 5200)-low(x, 900); return x*(np.exp(-t/.05)+.7*np.exp(-np.abs(t-.012)/.004)+.7*np.exp(-np.abs(t-.026)/.004))
def hat(d=.022): t = T(.12); x = rng.standard_normal(len(t)); return (x-low(x, 6500))*np.exp(-t/d)
def bass(n, sec): t = T(sec); f = hz(n); return (np.sin(2*np.pi*f*t)+.35*np.sin(4*np.pi*f*t)+.18*np.sin(6*np.pi*f*t))*np.minimum(1, t/.006)*np.minimum(1, (sec-t)/.03)*np.exp(-t/.55)
def pluck(n, d=.16): t = T(d*5); f = hz(n); return np.exp(-t/d)*np.minimum(1, t/.003)*(np.sin(2*np.pi*f*t+1.5*np.exp(-t/.05)*np.sin(4*np.pi*f*t))+.2*np.sin(6*np.pi*f*t)*np.exp(-t/.06))
def pad(n, sec, rise=.12): t = T(sec); f = hz(n); return sum(np.sin(2*np.pi*f*k*(1+c)*t+k)/k**1.5 for k in (1, 2, 3, 4) for c in (-.002, .002))/4*np.minimum(1, t/rise)*np.minimum(1, (sec-t)/.25)
def sweep(sec, a, b): t = T(sec); x = rng.standard_normal(len(t)); lo, hi = low(x, a), low(x, b); u = t/sec; y = lo*(1-u)+hi*u; return y/np.abs(y).max()*u**2.2
def whoosh(sec=.5): t = T(sec); x = low(rng.standard_normal(len(t)), 1500); return x/np.abs(x).max()*np.sin(np.pi*t/sec)**2
def boom(): t = T(1.5); return np.exp(-t/.42)*np.sin(2*np.pi*(38*t+7*(1-np.exp(-t/.06))))
CH = [(40, [59, 64, 67, 71]), (36, [60, 64, 67, 72]), (43, [59, 62, 67, 71]), (38, [57, 62, 66, 69])]; beats = int(round(end/BEAT)); quiet = (int(round(cut["detail"]/BEAT)), int(round(cut["tag1"]/BEAT))); last = int(round(cut["ziel"]/BEAT))
for b in range(beats):
    t0 = b*BEAT; root, ch = CH[(b//4) % 4]; still = quiet[0] <= b < quiet[1]
    if b >= last: break
    if not still:
        put(kick(), t0, .74, 0, 0); i = int(t0*SR); w = duck[i:i+int(.3*SR)]; w *= 1-.5*np.exp(-np.arange(len(w))/SR/.09)
        for h in (.5, .75): put(bass(root+(12 if h == .75 and b % 2 else 0), BEAT*.3), t0+h*BEAT, .30, 0, .02)
        put(hat(), t0+.5*BEAT, .14, .2); b >= 3 and [put(hat(.010), t0+h*BEAT, .05, -.3) for h in (.25, .75)]
        if b % 2: put(clap(), t0, .34, 0, .3)
        if b >= 3: [put(pluck(ch[(b+k*2) % 4]+(12 if k % 2 else 0)), t0+k*BEAT/2, .11, (-.4, .4)[k], .5) for k in (0, 1)]
    if b % 4 == 0 or b == quiet[1]:
        for n in ch: put(pad(n, BEAT*(4 if b+4 <= last else last-b)+.2), t0, .05, 0, .4)
put(boom(), 0, .55, 0, .2); put(sweep(1.0, 500, 7000), cut["lichter"]-1.0, .16, 0, .2)
# the quiet place: one deep hit, air, and a climb back into the beat
q = cut["detail"]; put(boom(), q, .80, 0, .5); [put(pluck(n, .5), q+.1+i*.15, .13, (i-1.5)*.3, .9) for i, n in enumerate((71, 74, 78, 83))]; put(sweep(1.2, 400, 8000), cut["tag1"]-1.2, .17, 0, .3)
for i, n in enumerate((74, 76, 78, 81)): t = cut[f"tag{i+1}"]; [put(pluck(n+k, .22), t, .15, 0, .5) for k in (0, -5, 7)]
# control: one tap per handle
for t in (takt["wahl"]+cut["wahl"],): [put(pluck(n, .3), t+i*.05, .17, (i-1)*.3, .6) for i, n in enumerate((79, 83, 86, 91))]
for n in takt["namen"][1:]: put(whoosh(), cut[n]-.27, .10, 0, .3)
# the answer: one full chord that rings until the film starts again
g = cut["ziel"]; put(boom(), g, .62, 0, .4); put(kick(), g, .6, 0, 0); put(bass(43, 1.8), g, .34, 0, .1)
for i, n in enumerate((55, 59, 62, 67, 71, 74)): put(pad(n, end-g, .02), g, .11, (i-2.5)*.25, .7)
for i, n in enumerate((67, 71, 74, 79, 83)): put(pluck(n, .6), g+i*.075, .15, (i-2)*.3, .8)
for k in (1, 2, 3, 4): put(kick(), g+k*BEAT, .30, 0, 0); put(hat(.03), g+(k-.5)*BEAT, .07, .2)
w = wave.open(sys.argv[2]); fx = np.frombuffer(w.readframes(w.getnframes()), "<i2")[:N]/32767; fx = np.pad(fx, (0, N-len(fx)))
# wind and freewheel follow the speed of the scene
v = np.interp(np.arange(N)/SR, np.arange(len(takt["tempo"]))/30, takt["tempo"]); air = low(rng.standard_normal(N), 700); air = air/np.abs(air).max()*v**2*.0016
L = 1 << (N+int(1.4*SR)).bit_length(); n = int(1.4*SR); ir = rng.standard_normal((n, 2))*np.exp(-np.arange(n)/SR/.34)[:, None]; ir[:int(.01*SR)] = 0
rev = np.stack([np.fft.irfft(np.fft.rfft(wet[:, c], L)*np.fft.rfft(low(ir[:, c], 4500), L), L)[:N] for c in (0, 1)], 1)*.011
mix = (dry*.62+rev)*duck[:, None]+(fx*.85)[:, None]+air[:, None]; f = int(.12*SR); mix[-f:] *= np.linspace(1, 0, f)[:, None]; mix = np.tanh(mix*1.5)*.85
o = wave.open(sys.argv[3], "wb"); o.setnchannels(2); o.setsampwidth(2); o.setframerate(SR); o.writeframes((mix*32767).astype("<i2").tobytes()); o.close(); print("TON", round(N/SR, 2), "s, Spitze", round(float(np.abs(mix).max()), 2))
