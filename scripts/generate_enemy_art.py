from PIL import Image, ImageDraw, ImageFilter
from pathlib import Path
import math, random

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'assets' / 'enemies'
OUT.mkdir(parents=True, exist_ok=True)

SETS = {
    'a1_harbor': ((10, 24, 37), (61, 128, 159), (177, 210, 226), 'harbor'),
    'a1_boss': ((31, 12, 24), (139, 37, 59), (239, 155, 143), 'gate'),
    'a2_harbor': ((18, 15, 34), (102, 61, 130), (209, 167, 228), 'chapel'),
    'a2_boss': ((23, 10, 29), (120, 44, 101), (242, 165, 210), 'bishop'),
    'a3_harbor': ((9, 26, 27), (54, 112, 110), (170, 214, 185), 'ruin'),
    'a3_boss': ((31, 21, 8), (142, 103, 40), (252, 213, 125), 'door'),
}

def lerp(a,b,t): return tuple(int(a[i]*(1-t)+b[i]*t) for i in range(3))

def make(name, bg, mid, accent, motif):
    random.seed(name)
    size=512
    im=Image.new('RGB',(size,size))
    px=im.load()
    cx=cy=size/2
    for y in range(size):
        for x in range(size):
            d=math.sqrt((x-cx)**2+(y-cy)**2)/(size*.72)
            glow=max(0,1-d)
            wave=(math.sin(x*.035+y*.019)+math.cos(y*.027-x*.013))*.5
            col=lerp(bg,mid,max(0,min(1,glow*.72+wave*.035)))
            px[x,y]=col
    overlay=Image.new('RGBA',(size,size),(0,0,0,0))
    dr=ImageDraw.Draw(overlay)
    # distant circles and radial occult geometry
    for r,alpha,w in [(218,34,2),(188,28,1),(143,25,2),(88,20,1)]:
        dr.ellipse((cx-r,cy-r,cx+r,cy+r),outline=(*accent,alpha),width=w)
    for i in range(16):
        a=math.pi*2*i/16
        x1=cx+math.cos(a)*100; y1=cy+math.sin(a)*100
        x2=cx+math.cos(a)*218; y2=cy+math.sin(a)*218
        dr.line((x1,y1,x2,y2),fill=(*accent,24),width=1)
    # background fog ribbons
    for i in range(9):
        y=170+i*28
        dr.arc((-100,y-70,610,y+130),190,345,fill=(*accent,random.randint(12,26)),width=3)
    # main silhouetted figure/structure
    dark=(3,5,11,236)
    if motif in ('harbor','ruin'):
        # cloaked warden / ruined spire
        dr.polygon([(256,92),(310,190),(344,410),(168,410),(202,190)],fill=dark)
        dr.polygon([(256,86),(225,180),(190,266),(240,250),(256,300),(275,248),(325,274),(287,174)],fill=(8,12,22,248))
        dr.ellipse((230,188,282,244),fill=(*accent,185),outline=(*accent,230),width=3)
        dr.polygon([(215,222),(256,250),(297,222),(282,337),(230,337)],fill=(6,9,17,255))
        dr.line((172,410,340,410),fill=(*accent,110),width=3)
    elif motif in ('gate','door'):
        # impossible arch / threshold
        dr.arc((105,80,407,438),180,360,fill=(*accent,230),width=22)
        dr.rectangle((118,255,151,423),fill=(5,6,10,245))
        dr.rectangle((361,255,394,423),fill=(5,6,10,245))
        dr.polygon([(154,420),(180,260),(256,174),(332,260),(358,420)],fill=(5,6,10,238))
        dr.ellipse((214,250,298,334),outline=(*accent,215),width=5)
        dr.line((256,252,256,340),fill=(*accent,210),width=5)
    elif motif in ('chapel','bishop'):
        # robed cleric beneath stained-glass halo
        dr.polygon([(256,100),(340,185),(390,430),(122,430),(172,185)],fill=(5,5,14,242))
        dr.ellipse((167,85,345,263),outline=(*accent,220),width=12)
        dr.ellipse((211,160,301,250),fill=(4,5,13,255),outline=(*accent,190),width=4)
        dr.polygon([(256,265),(180,390),(332,390)],fill=(7,8,17,255))
        dr.line((256,220,256,376),fill=(*accent,210),width=7)
        dr.line((205,287,307,287),fill=(*accent,180),width=5)
    # eyes, dust and foreground detail
    for i in range(55):
        x=random.randint(25,487); y=random.randint(25,487); r=random.choice([1,1,2,3])
        dr.ellipse((x-r,y-r,x+r,y+r),fill=(*accent,random.randint(35,110)))
    dr.rectangle((0,0,511,511),outline=(*accent,80),width=2)
    overlay=overlay.filter(ImageFilter.GaussianBlur(0.45))
    im=Image.alpha_composite(im.convert('RGBA'),overlay)
    # subtle vignette
    vign=Image.new('L',(size,size))
    vp=vign.load()
    for y in range(size):
        for x in range(size):
            d=math.sqrt((x-cx)**2+(y-cy)**2)/(size*.72)
            vp[x,y]=int(max(0,min(175,(d**1.65)*175)))
    shade=Image.new('RGBA',(size,size),(0,0,0,0)); shade.putalpha(vign)
    im=Image.alpha_composite(im,shade).convert('RGB')
    im.save(OUT/f'{name}.webp','WEBP',quality=88,method=6)

for name,(bg,mid,accent,motif) in SETS.items():
    make(name,bg,mid,accent,motif)
    print(name, (OUT/f'{name}.webp').stat().st_size)
