"""Writes src/world/art.gen.ts: the hand-drawn world of The Upstream Sea (ADR-106) as SVG strings.

    python3 scripts/world-art/gen.py

Everything is drawn in code (world.py, cast.py); nothing is a picture from elsewhere. Motion is
SVG animation (SMIL); the app pauses it when the phone asks for reduced motion (src/world/Art.tsx).
"""
import json, math, os, random, re
from world import *
from cast import *

OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'src', 'world', 'art.gen.ts')
IDS = ['sky1', 'river', 'sunglow', 'night', 'dusk', 'paperfade', 'mapsky', 'fv', 'bv']

def fix(s):
    for i in IDS:
        s = s.replace(f'id="{i}"', f'id="ws-{i}"').replace(f'url(#{i})', f'url(#ws-{i})')
    return re.sub(r'\s+', ' ', s)

def paper_edge(y, seed, w=390):
    """The torn edge of the page the screen continues on: filled with the page's own colour."""
    rnd = random.Random(seed); pts = []; x = 0
    while x <= w:
        pts.append(f"{x:.1f} {y + rnd.uniform(-3.2, 3.2):.1f}"); x += rnd.uniform(7, 14)
    pts.append(f"{w} {y}")
    d = "M0 2000 L" + " L".join(pts) + f" L{w} 2000Z"
    return f'<path d="{d}" fill="#000" opacity=".08" transform="translate(0,-3)"/><path d="{d}" style="fill:var(--world-paper)"/>'

def fireflies(seed, y0, y1, n=10):
    r = random.Random(seed); o = ''
    for i in range(n):
        fx, fy = r.uniform(20, 370), r.uniform(y0, y1)
        o += (f'<circle cx="{fx:.0f}" cy="{fy:.0f}" r="1.8" fill="#FFE9A6" opacity="0"><animate attributeName="opacity" values="0;1;0" dur="{r.uniform(2,4):.1f}s" begin="{r.uniform(0,3):.1f}s" repeatCount="indefinite"/>'
              f'<animate attributeName="cy" values="{fy:.0f};{fy-10:.0f};{fy:.0f}" dur="{r.uniform(4,7):.1f}s" repeatCount="indefinite"/></circle>')
    return o

def lamp_post(x, y, s=1):
    """A lantern on a post that lights a second after the scene appears (the day's test passed)."""
    return (f'<g transform="translate({x},{y}) scale({s})"><circle cx="0" cy="-34" r="26" fill="#FFD98A" opacity="0"><animate attributeName="opacity" values="0;0;.6;.45" keyTimes="0;.3;.45;1" dur="4s" fill="freeze"/></circle>'
            f'<rect x="-1.5" y="-26" width="3" height="40" fill="#6B4A2E"/><rect x="-7" y="-42" width="14" height="16" rx="2" fill="#D8D2C4" stroke="#3C4A44" stroke-width="2"><animate attributeName="fill" values="#D8D2C4;#D8D2C4;#FFE2A0" keyTimes="0;.4;1" dur="4s" fill="freeze"/></rect>'
            f'<path d="M-9 -42 L0 -49 L9 -42Z" fill="#3C4A44"/></g>')

def lamp_dark(x, y, s=1):
    """The same lantern, unlit (no test passed today)."""
    return (f'<g transform="translate({x},{y}) scale({s})"><rect x="-1.5" y="-26" width="3" height="40" fill="#6B4A2E"/>'
            f'<rect x="-7" y="-42" width="14" height="16" rx="2" fill="#D8D2C4" stroke="#3C4A44" stroke-width="2"/>'
            f'<path d="M-9 -42 L0 -49 L9 -42Z" fill="#3C4A44"/></g>')

# ---------------------------------------------------------------- scenes (390 x 300)
def act1_morning():
    return f'<g transform="translate(0,-140)">{village_scene(pawn_at=(262, 412))}</g>' + paper_edge(292, 5)

def act1_dusk():
    o = [f'<rect width="390" height="430" fill="url(#dusk)"/>']
    o.append(f'<circle cx="300" cy="168" r="90" fill="url(#sunglow)"/><circle cx="300" cy="168" r="30" fill="#F6B27A"/>')
    o.append(cloud(40, 110, .9, .8, 20, 40) + cloud(230, 80, .6, .7, -18, 34))
    o.append(f'<path d="M0 250 L70 170 L120 210 L190 130 L250 200 L320 150 L390 200 L390 300 L0 300Z" fill="#B9A6C9"/>')
    o.append(f'<path d="M190 130 L205 150 L196 146 L188 154 L178 144Z" fill="{SNOW}"/>')
    o.append(f'<path d="M0 290 Q100 254 200 274 Q300 294 390 266 L390 440 L0 440Z" fill="#A9BD8E"/>')
    o.append(f'<path d="M0 340 Q120 310 230 330 Q320 346 390 326 L390 440 L0 440Z" fill="#8FAA78"/>')
    for (x, y, hh) in [(40, 300, 40), (66, 306, 54), (92, 300, 36), (330, 292, 44), (356, 298, 56)]:
        o.append(pine(x, y, hh, "#3B5E52", "#2C4A40"))
    o.append(f'<path d="M150 440 Q170 380 200 340 Q214 322 230 312 L240 312 Q226 330 218 350 Q204 390 230 440Z" fill="#E9D7B2"/>')
    o.append(f'<g transform="translate(236,312)"><rect x="-20" y="-34" width="6" height="34" fill="#7A5232"/><rect x="14" y="-34" width="6" height="34" fill="#7A5232"/><path d="M-26 -36 Q0 -48 26 -36 L26 -30 Q0 -42 -26 -30Z" fill="{ROOF}"/></g>')
    o.append(pawn(200, 392, .8, "courier", True, True, True, look=-1))
    o.append(fireflies(3, 250, 380))
    return f'<g transform="translate(0,-110)">{"".join(o)}</g>' + paper_edge(292, 8)

def act2_scene(lamp=False):
    s = 1.6
    p = (f'<rect width="244" height="230" fill="url(#dusk)"/><circle cx="60" cy="120" r="24" fill="#F6B27A"/>'
         f'{cloud(140,50,.5,.8,-12,30)}'
         f'<rect y="130" width="244" height="100" fill="#7FA9C0"/>{shimmer("M0 150 H244",1.4,3)}{shimmer("M0 172 H244",1.2,4)}{shimmer("M0 196 H244",1.2,3.6)}'
         f'<path d="M140 230 Q150 170 200 150 Q230 140 244 142 L244 230Z" fill="#C7B48F"/>'
         f'<path d="M160 230 Q170 190 214 174 Q236 166 244 168 L244 230Z" fill="#B3A07C"/>'
         f'<g transform="translate(196,150)"><path d="M-9 4 L-6 -46 L6 -46 L9 4Z" fill="#FBF3E6"/><path d="M-7 -34 h14 v6 h-14Z M-8 -16 h16 v6 h-16Z" fill="{SCARF}"/>'
         f'<rect x="-7" y="-56" width="14" height="10" fill="#FFE2A0"/><path d="M-9 -56 L0 -64 L9 -56Z" fill="{INK}"/>'
         f'<path d="M0 -51 L-120 -76 L-120 -26Z" fill="#FFE9B0" opacity=".35"><animateTransform attributeName="transform" type="rotate" values="-10 0 -51;12 0 -51;-10 0 -51" dur="7s" repeatCount="indefinite"/></path></g>'
         f'{bird(30,70,1,24,80)}<g transform="translate(70,174)"><path d="M-22 0 L22 0 L16 8 L-16 8Z" fill="#7A5232"/><path d="M-22 0 L22 0 L20 2 L-20 2Z" fill="#5E3F25"/>{pawn(0,0,.42,"explorer",False)}<animateTransform attributeName="transform" type="translate" values="70 174;76 172;70 174" dur="5s" repeatCount="indefinite"/></g>')
    extra = fireflies(4, 120, 230, 8) if lamp else ''
    return f'<g transform="translate(0,-60) scale({s})">{p}</g>{extra}' + paper_edge(292, 6)

def act3_scene(lamp=False):
    s = 1.6
    r = random.Random(9)
    stars = "".join(f'<circle cx="{r.uniform(0,244):.0f}" cy="{r.uniform(0,110):.0f}" r="{r.uniform(.6,1.5):.1f}" fill="#FFF7DE"><animate attributeName="opacity" values="1;.3;1" dur="{r.uniform(2,5):.1f}s" repeatCount="indefinite"/></circle>' for _ in range(30))
    p = (f'<rect width="244" height="230" fill="url(#night)"/>{stars}<circle cx="182" cy="52" r="18" fill="#F4EEDA"/><circle cx="190" cy="46" r="16" fill="{NIGHT1}"/>'
         f'<path d="M0 120 Q60 104 122 118 Q190 132 244 116 L244 160 Q180 174 122 160 Q60 146 0 162Z" fill="{TEAL}" opacity=".9"/>'
         f'<path d="M0 120 Q60 104 122 118 Q190 132 244 116" fill="none" stroke="{SEAFOAM}" stroke-width="2"/>'
         f'{shimmer("M10 138 Q120 126 234 136",1.2,3)}'
         f'<path d="M0 200 Q60 186 120 196 Q180 206 244 192 L244 230 L0 230Z" fill="#232A5A"/>'
         f'<g><path d="M40 190 Q60 176 90 182 Q110 186 104 200 Q80 214 50 206Z" fill="#3B4482"/><path d="M50 182 L58 160 L66 182Z" fill="{LILAC}"/><animateTransform attributeName="transform" type="translate" values="0 0;0 -5;0 0" dur="5s" repeatCount="indefinite"/></g>'
         f'<g><path d="M150 210 Q170 196 206 202 Q226 206 218 220 Q190 232 160 224Z" fill="#3B4482"/><animateTransform attributeName="transform" type="translate" values="0 0;0 -4;0 0" dur="6s" begin="1s" repeatCount="indefinite"/></g>'
         f'{pawn(122,150,.45,"diver",False)}'
         + "".join(f'<circle cx="{116+k*5}" cy="120" r="{1.5+k*.4:.1f}" fill="#fff" opacity=".7"><animate attributeName="cy" values="128;100" dur="{2+k*.5}s" repeatCount="indefinite"/><animate attributeName="opacity" values=".8;0" dur="{2+k*.5}s" repeatCount="indefinite"/></circle>' for k in range(3)))
    extra = fireflies(5, 150, 260, 8) if lamp else ''
    return f'<g transform="translate(0,-60) scale({s})">{p}</g>{extra}' + paper_edge(292, 7)

# Where the stop's person stands in each scene (scene units, feet), and how big.
SPOTS = {
    'today1': {'x': 200, 'y': 255, 's': .62, 'flip': True},
    'done1': {'x': 112, 'y': 274, 's': .74, 'flip': False},
    'today2': {'x': 300, 'y': 252, 's': .72, 'flip': True},
    'today3': {'x': 290, 'y': 268, 's': .72, 'flip': True},
}
# Where a lantern lights on the day a test was passed (scene units, foot of the post).
LAMPS = {'1': {'x': 150, 'y': 262, 's': 1}, '2': {'x': 340, 'y': 280, 's': .9}, '3': {'x': 52, 'y': 282, 's': .9}}

# ---------------------------------------------------------------- the map (390 x 1000)
STOPS_XY = [(112, 930), (272, 852), (118, 764), (268, 680), (114, 594), (272, 508), (195, 424), (110, 342), (276, 268), (118, 194), (270, 124), (190, 56)]

def smooth(pts):
    d = f"M{pts[0][0]} {pts[0][1]+60}"
    full = [(pts[0][0], pts[0][1] + 60)] + pts
    for i in range(len(full) - 1):
        p0 = full[max(0, i-1)]; p1 = full[i]; p2 = full[i+1]; p3 = full[min(len(full)-1, i+2)]
        c1 = (p1[0] + (p2[0]-p0[0])/6, p1[1] + (p2[1]-p0[1])/6)
        c2 = (p2[0] - (p3[0]-p1[0])/6, p2[1] - (p3[1]-p1[1])/6)
        d += f" C{c1[0]:.0f} {c1[1]:.0f} {c2[0]:.0f} {c2[1]:.0f} {p2[0]} {p2[1]}"
    return d

def map_bg():
    W, H = 390, 1000
    o = [f'<linearGradient id="mapsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1C2046"/><stop offset=".22" stop-color="#2C3368"/><stop offset=".36" stop-color="#5D5A96"/>'
         f'<stop offset=".46" stop-color="#C9A3BE"/><stop offset=".56" stop-color="#F2C9A6"/><stop offset=".64" stop-color="#F6E6C8"/><stop offset="1" stop-color="#F6E6C8"/></linearGradient>',
         f'<rect width="{W}" height="{H}" fill="url(#mapsky)"/>']
    r = random.Random(4)
    for i in range(46):
        sx, sy = r.uniform(8, 382), r.uniform(8, 380)
        o.append(f'<circle cx="{sx:.0f}" cy="{sy:.0f}" r="{r.uniform(.6,1.6):.1f}" fill="#FFF7DE"><animate attributeName="opacity" values="1;.3;1" dur="{r.uniform(2,5):.1f}s" repeatCount="indefinite"/></circle>')
    # Act III: the sea above the mountains (a band of water floating in the night)
    o.append(f'<path d="M0 150 Q90 128 190 146 Q300 166 390 140 L390 238 Q300 260 190 240 Q90 222 0 246Z" fill="{TEAL}" opacity=".55"/>')
    o.append(f'<path d="M0 150 Q90 128 190 146 Q300 166 390 140" fill="none" stroke="{SEAFOAM}" stroke-width="2" opacity=".8"/>')
    o.append(shimmer("M20 190 Q190 176 370 194", 1.2, 3.4))
    # the moon gate between acts II and III
    o.append(f'<g><circle cx="195" cy="424" r="44" fill="{LILAC}" opacity=".2"/><circle cx="195" cy="424" r="36" fill="none" stroke="{SEAFOAM}" stroke-width="6"/>'
             f'<circle cx="195" cy="424" r="36" fill="none" stroke="#fff" stroke-width="1.5" stroke-dasharray="4 10" opacity=".7"><animateTransform attributeName="transform" type="rotate" values="0 195 424;360 195 424" dur="40s" repeatCount="indefinite"/></circle></g>')
    # Act II: the dusk coast
    o.append(f'<path d="M0 470 Q70 456 120 474 Q160 490 160 530 Q160 574 96 584 Q40 592 0 582Z" fill="#7FA9C0" opacity=".55"/>')
    o.append(f'<path d="M390 540 Q330 536 310 562 Q298 596 340 614 Q370 626 390 622Z" fill="#7FA9C0" opacity=".55"/>')
    # Act I: home valley hills
    o.append(f'<path d="M0 640 Q90 610 190 632 Q290 654 390 622 L390 1000 L0 1000Z" fill="{MEADOW}"/>')
    o.append(f'<path d="M0 780 Q110 750 220 776 Q320 798 390 770 L390 1000 L0 1000Z" fill="{MEAD2}" opacity=".7"/>')
    o.append(f'<path d="M0 900 Q120 872 240 894 Q320 908 390 888 L390 1000 L0 1000Z" fill="{MEAD3}" opacity=".5"/>')
    for i, (cx, cy, rr) in enumerate([(40, 372, 46), (140, 384, 56), (270, 376, 52), (370, 390, 50), (60, 640, 40), (330, 650, 44)]):
        o.append(f'<g opacity=".8"><ellipse cx="{cx}" cy="{cy}" rx="{rr}" ry="{rr*.36:.0f}" fill="#F7EEF6"/><animateTransform attributeName="transform" type="translate" values="0 0;{8 if i%2 else -8} 0;0 0" dur="{14+i*3}s" repeatCount="indefinite"/></g>')
    path = smooth(STOPS_XY)
    o.append(f'<path d="{path}" fill="none" stroke="{WATER}" stroke-width="24" stroke-linecap="round" opacity=".55"/>')
    o.append(f'<path d="{path}" fill="none" stroke="{WATER2}" stroke-width="11" stroke-linecap="round" opacity=".85"/>')
    o.append(f'<path d="{path}" fill="none" stroke="#fff" stroke-width="2" stroke-dasharray="5 16" opacity=".85"><animate attributeName="stroke-dashoffset" values="42;0" dur="2.6s" repeatCount="indefinite"/></path>')
    # landmarks beside each stop
    lm = []
    lm.append(f'<g transform="translate(46,946)"><rect x="-14" y="-12" width="28" height="18" fill="{WALL}"/><path d="M-18 -11 L0 -26 L18 -11Z" fill="{ROOF}"/><rect x="-4" y="-2" width="7" height="8" fill="{INK}"/>{smoke(8,-24)}</g>')
    lm.append(waterwheel(336, 862, 13))
    lm.append(pine(56, 760, 30) + pine(74, 766, 38) + pine(40, 770, 24) + pine(180, 740, 26))
    lm.append(f'<g transform="translate(330,690)"><rect x="-14" y="-16" width="6" height="22" fill="{STONED}"/><rect x="8" y="-16" width="6" height="22" fill="{STONED}"/><rect x="-14" y="-20" width="28" height="5" fill="{STONE}"/></g>')
    lm.append(f'<g transform="translate(48,600)"><path d="M-8 6 L-5 -26 L5 -26 L8 6Z" fill="#FBF3E6" stroke="{INK}" stroke-opacity=".25"/><path d="M-6 -16 h12 v5 h-12Z M-7 -4 h14 v5 h-14Z" fill="{SCARF}"/><rect x="-6" y="-33" width="12" height="7" fill="#FFE2A0" stroke="{INK}" stroke-width="1"/>'
              f'<path d="M0 -30 L40 -40 L40 -20Z" fill="#FFE9B0" opacity=".5"><animateTransform attributeName="transform" type="rotate" values="-20 0 -30;20 0 -30;-20 0 -30" dur="6s" repeatCount="indefinite"/></path></g>')
    lm.append(f'<g transform="translate(336,520)" opacity=".85"><rect x="-16" y="-20" width="9" height="24" fill="#8B8FB8"/><rect x="-5" y="-30" width="10" height="34" fill="#9EA2C8"/><rect x="7" y="-14" width="9" height="18" fill="#8B8FB8"/><path d="M-22 4 H22" stroke="{WATER}" stroke-width="4"/></g>')
    lm.append(f'<g transform="translate(46,352)"><rect x="-10" y="-24" width="20" height="26" rx="3" fill="#3B4482"/><circle cx="0" cy="-12" r="4" fill="{AMBER}"/></g>')
    lm.append(f'<g transform="translate(338,282)"><path d="M-6 4 L-4 -30 L4 -30 L6 4Z" fill="#8B8FB8"/><circle cx="0" cy="-34" r="6" fill="{AMBER}"><animate attributeName="opacity" values="1;.5;1" dur="2.4s" repeatCount="indefinite"/></circle></g>')
    lm.append(f'<g transform="translate(46,206)"><path d="M-18 0 L18 0 L13 7 L-13 7Z" fill="#7A5232"/><rect x="-2" y="-20" width="2.5" height="20" fill="#6B4A2E"/><path d="M0 -20 L14 -8 L0 -6Z" fill="{PAPER}"/><animateTransform attributeName="transform" type="translate" values="46 206;50 203;46 206" dur="5s" repeatCount="indefinite"/></g>')
    lm.append(f'<g transform="translate(338,132)"><path d="M-24 6 Q0 -16 24 6 L24 10 L16 10 Q0 -6 -16 10 L-24 10Z" fill="#9EA2C8"/></g>')
    lm.append(f'<g transform="translate(110,48)"><path d="M-12 6 L-12 -8 L0 -18 L12 -8 L12 6Z" fill="#9EA2C8"/><rect x="-3" y="-4" width="6" height="10" fill="{AMBER}"/></g>')
    o += lm
    return "".join(o)

def promoted_at(kind):
    return promoted(kind, 0, 0, 1)

def homecoming_bg():
    import screens
    s = screens.homecoming()
    # drop the promoted queen the original drew: the app draws the piece chosen
    s = s.replace(promoted("Q", 230, 262, 1.25), '')
    s = re.sub(r'^<svg[^>]*>', '', s).replace('</svg>', '')
    return s

def vignette(fn):
    s = fn(0, 0)
    return s

def main():
    data = {
        'defs': fix(defs()),
        'scene': {
            'today1': fix(act1_morning()), 'done1': fix(act1_dusk()),
            'today2': fix(act2_scene()), 'done2': fix(act2_scene(True)),
            'today3': fix(act3_scene()), 'done3': fix(act3_scene(True)),
        },
        'spots': SPOTS,
        'lamps': LAMPS,
        'lamp': fix(lamp_post(0, 0)),
        'lampDark': fix(lamp_dark(0, 0)),
        'people': {
            'pip': fix(pip(0, 0, 1.6)), 'orr': fix(orr(0, 0)), 'ada': fix(ada(0, 0)), 'fen': fix(fen(0, 0)),
            'bell': fix(bell(0, 0)), 'kit': fix(kit(0, 0)), 'guest': fix(guest(0, 0)),
        },
        'pawn': {c: fix(pawn(0, 0, 1, c, False, True, True)) for c in ['courier', 'explorer', 'diver']},
        'promoted': {k: fix(promoted_at(k)) for k in 'NBRQ'},
        'map': fix(map_bg()),
        'mapStops': [{'x': x, 'y': y} for x, y in STOPS_XY],
        'homecoming': fix(homecoming_bg()),
    }
    import screens
    data['ferry'] = fix(screens.ferry_vignette(0, 0))
    data['bridge'] = fix(screens.bridge_vignette(0, 0))
    body = json.dumps(data, ensure_ascii=False, indent=0)
    with open(OUT, 'w') as f:
        f.write('// Generated by scripts/world-art/gen.py (ADR-106). Do not edit by hand.\n')
        f.write('/* eslint-disable */\n')
        f.write(f'export const ART = {body} as const;\n')
    print(OUT, os.path.getsize(OUT))

if __name__ == '__main__':
    main()
