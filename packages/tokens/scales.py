# Generates the 50–950 colour scales in tokens.json from each family's 500 value (OKLCH, gamut-clamped),
# then prints contrast checks. The neutral family is hand-tuned (pure grey) and set in tokens.json directly.
# Run: python3 packages/tokens/scales.py
import math, json
def srgb_to_lin(c): return c/12.92 if c<=0.04045 else ((c+0.055)/1.055)**2.4
def lin_to_srgb(c): return 12.92*c if c<=0.0031308 else 1.055*c**(1/2.4)-0.055
def hex2rgb(h): h=h.lstrip('#'); return [int(h[i:i+2],16)/255 for i in (0,2,4)]
def rgb2hex(r): return '#'+''.join(f'{round(max(0,min(1,c))*255):02X}' for c in r)
def to_oklab(rgb):
    r,g,b=[srgb_to_lin(c) for c in rgb]
    l=0.4122214708*r+0.5363325363*g+0.0514459929*b; m=0.2119034982*r+0.6806995451*g+0.1073969566*b; s=0.0883024619*r+0.2817188376*g+0.6299787005*b
    l,m,s=[math.copysign(abs(x)**(1/3),x) for x in (l,m,s)]
    return (0.2104542553*l+0.7936177850*m-0.0040720468*s, 1.9779984951*l-2.4285922050*m+0.4505937099*s, 0.0259040371*l+0.7827717662*m-0.8086757660*s)
def from_oklab(L,a,b):
    l=L+0.3963377774*a+0.2158037573*b; m=L-0.1055613458*a-0.0638541728*b; s=L-0.0894841775*a-1.2914855480*b
    l,m,s=l**3,m**3,s**3
    r=4.0767416621*l-3.3077115913*m+0.2309699292*s; g=-1.2684380046*l+2.6097574011*m-0.3413193965*s; bb=-0.0041960863*l-0.7034186147*m+1.7076147010*s
    return [lin_to_srgb(c) if c>=0 else -1 for c in (r,g,bb)]
def lch(h):
    L,a,b=to_oklab(hex2rgb(h)); return L, math.hypot(a,b), math.atan2(b,a)
def make(L,C,H):
    for _ in range(60):
        rgb=from_oklab(L,C*math.cos(H),C*math.sin(H))
        if all(-1e-4<=c<=1+1e-4 for c in rgb): return rgb2hex(rgb)
        C*=0.95
    return rgb2hex(from_oklab(L,0,0))
LIGHT={'400':(.25,.95),'300':(.5,.82),'200':(.7,.58),'100':(.85,.32),'50':(.93,.16)}
DARK={'600':(.2,.95),'700':(.42,.82),'800':(.62,.66),'900':(.8,.5),'950':(.9,.42)}
def scale(base):
    L,C,H=lch(base); out={}
    for k,(f,c) in LIGHT.items(): out[k]=make(L+(0.985-L)*f, C*c, H)
    out['500']=base.upper()
    for k,(f,c) in DARK.items(): out[k]=make(L+(0.17-L)*f, C*c, H)
    return {k:out[k] for k in ['50','100','200','300','400','500','600','700','800','900','950']}
def lum(h):
    r,g,b=[srgb_to_lin(c) for c in hex2rgb(h)]; return .2126*r+.7152*g+.0722*b
def contrast(a,b):
    x,y=sorted([lum(a),lum(b)],reverse=True); return (x+.05)/(y+.05)
families={'brand':'#C183EB','blue':'#367BE2','green':'#36E27E','pink':'#E23686','yellow':'#E2D636','success':'#2DD4BF','danger':'#F25560','warning':'#F5A524'}
S={k:scale(v) for k,v in families.items()}
S['neutral']={'50':'#F7F7F8','100':'#EDEDEF','200':'#D5D5D8','300':'#A6A6AB','400':'#7C7C82','500':'#5B5B60','600':'#404044','700':'#2C2C30','800':'#1D1D20','900':'#141416','950':'#0B0B0C'}
json.dump(S,open('scales.json','w'),indent=1)
for k,v in S.items(): print(k.ljust(8),' '.join(f'{s}:{c}' for s,c in v.items()))
bg=S['neutral']['900']; sur=S['neutral']['800']
print('\n-- contrast on bg',bg,'and surface',sur)
for fam in S:
    for s in ['300','400','500']:
        print(f'{fam}-{s} {S[fam][s]}: bg {contrast(S[fam][s],bg):.1f} surf {contrast(S[fam][s],sur):.1f}', end=' | ')
    print()
for fam in ['brand','blue','green','pink','yellow','success','danger','warning']:
    print(f'text neutral-950 on {fam}-500: {contrast(S["neutral"]["950"],S[fam]["500"]):.1f}  neutral-50 on {fam}-500: {contrast(S["neutral"]["50"],S[fam]["500"]):.1f}')
for s in ['100','200','300','400','500']: print('neutral',s,'on bg',round(contrast(S['neutral'][s],bg),1),'on surf',round(contrast(S['neutral'][s],sur),1))
