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