from world import *
from cast import *
FONT = "ui-rounded,'SF Pro Rounded','Nunito','Varela Round',system-ui,-apple-system,sans-serif"
def T(x, y, s, size=14, w=700, fill=INK, anchor="start", ls=0, extra=""):
    return f'<text x="{x}" y="{y}" font-family="{FONT}" font-size="{size}" font-weight="{w}" fill="{fill}" text-anchor="{anchor}" letter-spacing="{ls}" {extra}>{s}</text>'
def phone(inner, w=390, h=844, idn="p"):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" class="phone" role="img">{defs()}'
            f'<clipPath id="clip{idn}"><rect width="{w}" height="{h}" rx="34"/></clipPath><g clip-path="url(#clip{idn})">{inner}</g></svg>')
def tabbar(active="Today", y=800, dark=False, bg=None):
    bg = bg or (PAPER if not dark else "#20264F")
    items = [("Today", 65), ("Map", 195), ("Journal", 325)]
    o = f'<rect x="0" y="{y}" width="390" height="44" fill="{bg}"/><line x1="24" y1="{y}" x2="366" y2="{y}" stroke="{INK}" stroke-opacity=".08"/>'
    icons = {
        "Today": lambda x, c: f'<circle cx="{x}" cy="{y+14}" r="6" fill="none" stroke="{c}" stroke-width="2"/>' + "".join(f'<line x1="{x+9*math.cos(a):.1f}" y1="{y+14+9*math.sin(a):.1f}" x2="{x+11.5*math.cos(a):.1f}" y2="{y+14+11.5*math.sin(a):.1f}" stroke="{c}" stroke-width="2" stroke-linecap="round"/>' for a in [i*math.pi/4 for i in range(8)]),
        "Map": lambda x, c: f'<path d="M{x-10} {y+7} l6 -2 l8 3 l6 -2 v15 l-6 2 l-8 -3 l-6 2Z" fill="none" stroke="{c}" stroke-width="2" stroke-linejoin="round"/><path d="M{x-4} {y+5} v15 M{x+4} {y+8} v15" stroke="{c}" stroke-width="1.6"/>',
        "Journal": lambda x, c: f'<rect x="{x-8}" y="{y+4}" width="16" height="20" rx="2.5" fill="none" stroke="{c}" stroke-width="2"/><path d="M{x-4} {y+10} h8 M{x-4} {y+15} h6" stroke="{c}" stroke-width="1.6" stroke-linecap="round"/>',
    }
    for name, x in items:
        on = name == active
        c = (PINE if on else "#9AA59F") if not dark else (SEAFOAM if on else "#7E86B8")
        o += icons[name](x, c) + T(x, y + 38, name, 10.5, 800 if on else 700, c, "middle")
    return o

def ferry_vignette(x, y, w=164, h=86):
    return (f'<g transform="translate({x},{y})"><clipPath id="fv"><rect width="{w}" height="{h}" rx="12"/></clipPath><g clip-path="url(#fv)">'
            f'<rect width="{w}" height="{h}" fill="#F7E6C8"/><path d="M0 40 Q40 30 80 38 Q120 46 {w} 34 V{h} H0Z" fill="{MEAD2}"/>'
            f'<rect y="50" width="{w}" height="{h}" fill="url(#river)"/>{shimmer("M10 62 H150",1.2,3)}{shimmer("M0 74 H160",1.2,4)}'
            f'<g><g transform="translate(70,60)"><path d="M-26 0 L26 0 L20 10 L-20 10Z" fill="#9A6A40"/><path d="M-26 0 L26 0 L24 3 L-24 3Z" fill="#7A5232"/>'
            f'<rect x="-14" y="-16" width="3" height="16" fill="#6B4A2E"/><path d="M-11 -16 L8 -6 L-11 -4Z" fill="{PAPER}"/></g>'
            f'{pawn(76,62,.36,"courier",False,True,False)}'
            f'<animateTransform attributeName="transform" type="translate" values="0 0;8 -1.5;16 0;8 1;0 0" dur="7s" repeatCount="indefinite"/></g>'
            f'</g></g>')
def bridge_vignette(x, y, w=164, h=86):
    return (f'<g transform="translate({x},{y})"><clipPath id="bv"><rect width="{w}" height="{h}" rx="12"/></clipPath><g clip-path="url(#bv)">'
            f'<rect width="{w}" height="{h}" fill="#F3D6AE"/><path d="M0 34 Q40 24 82 32 Q126 40 {w} 28 V{h} H0Z" fill="{MEADOW}"/>'
            f'<rect y="58" width="{w}" height="{h}" fill="url(#river)"/>{shimmer("M0 72 H160",1.2,3.4)}'
            f'<path d="M14 58 Q82 22 150 58 L150 68 L136 68 Q82 40 28 68 L14 68Z" fill="{STONE}"/><path d="M14 58 Q82 22 150 58" fill="none" stroke="{STONED}" stroke-width="2"/>'
            f'{orr(96,46,.42)}{pawn(64,46,.36,"courier",False,True,True)}'
            f'</g></g>')

def start_button(y, label="Start today", sub="10 min"):
    return (f'<g><rect x="24" y="{y+4}" width="342" height="50" rx="25" fill="{PINED}"/><rect x="24" y="{y}" width="342" height="50" rx="25" fill="{PINE}"/>'
            f'<clipPath id="sb{y}"><rect x="24" y="{y}" width="342" height="50" rx="25"/></clipPath><g clip-path="url(#sb{y})"><rect x="-80" y="{y}" width="40" height="50" fill="#fff" opacity=".14" transform="skewX(-20)">'
            f'<animate attributeName="x" values="-80;-80;480" keyTimes="0;.7;1" dur="5s" repeatCount="indefinite"/></rect></g>'
            + T(195, y+31, f'{label} · {sub}', 16, 800, "#FFFFFF", "middle") + '</g>')

def today_screen():
    o = [f'<g transform="translate(0,-74)">{village_scene()}{orr(198, 395, .4, -1)}</g>']
    D = -60
    o.append(deckle(428+D, seed=5))
    o.append(T(28, 466+D, "DAY 12  ·  MILL BRIDGE", 11, 800, INK2, ls=1.4))
    o.append(T(28, 496+D, "Orr wants a rematch.", 25, 800, INK))
    o.append(f'<rect x="24" y="{514+D}" width="166" height="74" rx="16" fill="{PAPER2}"/><rect x="200" y="{514+D}" width="166" height="74" rx="16" fill="#E3ECF4"/>')
    o.append(T(40, 556+D, "1088", 30, 900, INK) + T(116, 556+D, "▲ 38", 13, 800, GREEN) + T(40, 576+D, "Puzzle rating", 12, 700, INK2))
    o.append(T(216, 556+D, "1148", 30, 900, BLUE) + T(292, 556+D, "▲ 24", 13, 800, GREEN) + T(216, 576+D, "Rapid · Chess.com", 12, 700, "#4E6E8E"))
    o.append(T(28, 616+D, "How do you want to cross today?", 13.5, 800, INK))
    o.append(f'<g transform="translate(0,{D})">')
    o.append(f'<rect x="24" y="628" width="166" height="140" rx="16" fill="#FFFDF7" stroke="#E4D8BF" stroke-width="1.5"/>')
    o.append(ferry_vignette(25, 629))
    o.append(T(38, 738, "Take the ferry", 14, 800, INK) + T(38, 756, "Steady · see their reply", 11.5, 700, INK2))
    o.append(f'<rect x="200" y="628" width="166" height="140" rx="16" fill="#FFFDF7" stroke="{PINE}" stroke-width="2.5"/>')
    o.append(bridge_vignette(201, 629))
    o.append(T(214, 738, "Cross the bridge", 14, 800, INK) + T(214, 756, "Challenge · both sides", 11.5, 700, INK2))
    o.append(f'<g transform="translate(350,644)"><circle r="11" fill="{PINE}"/><path d="M-5 0 l3.5 3.5 l6.5 -7" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g></g>')
    o.append(start_button(726))
    o.append(tabbar("Today", 800))
    return "".join(o)

def lantern(x, y, lit=True):
    glow = (f'<circle cx="{x}" cy="{y-4}" r="11" fill="#FFD98A" opacity=".45"><animate attributeName="opacity" values=".25;.55;.25" dur="3s" repeatCount="indefinite"/></circle>') if lit else ""
    return (glow + f'<rect x="{x-.8}" y="{y-2}" width="1.6" height="12" fill="#6B4A2E"/><rect x="{x-4}" y="{y-10}" width="8" height="9" rx="1.5" fill="{"#FFE2A0" if lit else "#D8D2C4"}" stroke="#3C4A44" stroke-width="1.4"/>'
            f'<path d="M{x-5} {y-10} L{x} {y-14} L{x+5} {y-10}Z" fill="#3C4A44"/>')
def letter(x, y):
    return (f'<g transform="translate({x},{y}) rotate(-8)"><rect x="-7" y="-5" width="14" height="10" rx="1.5" fill="#fff" stroke="{SCARF}" stroke-width="1.2"/>'
            f'<path d="M-7 -5 L0 1 L7 -5" fill="none" stroke="{SCARF}" stroke-width="1.2"/></g>')

def map_screen():
    o = [f'<linearGradient id="mapsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#262B5E"/><stop offset=".2" stop-color="#5D5A96"/><stop offset=".34" stop-color="#C9A3BE"/><stop offset=".46" stop-color="#F2C9A6"/><stop offset=".56" stop-color="#F6E6C8"/></linearGradient>',
         f'<rect width="390" height="844" fill="url(#mapsky)"/>']
    import random; r = random.Random(4)
    for i in range(26):
        sx, sy = r.uniform(10,380), r.uniform(10,190)
        o.append(f'<circle cx="{sx:.0f}" cy="{sy:.0f}" r="{r.uniform(.6,1.6):.1f}" fill="#FFF7DE"><animate attributeName="opacity" values="1;.3;1" dur="{r.uniform(2,5):.1f}s" repeatCount="indefinite"/></circle>')
    # moon gate
    o.append(f'<g><circle cx="200" cy="96" r="40" fill="{LILAC}" opacity=".18"/><circle cx="200" cy="96" r="32" fill="none" stroke="{SEAFOAM}" stroke-width="6"/><circle cx="200" cy="96" r="32" fill="none" stroke="#fff" stroke-width="1.5" stroke-dasharray="4 10" opacity=".7"><animateTransform attributeName="transform" type="rotate" values="0 200 96;360 200 96" dur="40s" repeatCount="indefinite"/></circle></g>')
    o.append(T(195, 40, "ACT III  ·  THE UPSTREAM SEA", 10.5, 800, "#E9E4FF", "middle", 1.6))
    # act II coast: sea bands
    o.append(f'<path d="M0 230 Q60 220 110 236 Q150 250 150 290 Q150 330 90 340 Q40 348 0 338Z" fill="#7FA9C0" opacity=".55"/>')
    o.append(f'<path d="M390 300 Q330 296 310 320 Q300 350 340 368 Q370 380 390 376Z" fill="#7FA9C0" opacity=".55"/>')
    o.append(T(24, 452, "ACT II · DUSK COAST", 10, 800, "#6E5A7E", "start", 1.4))
    # act I meadow hills
    o.append(f'<path d="M0 470 Q90 440 190 462 Q290 484 390 452 L390 844 L0 844Z" fill="{MEADOW}"/>')
    o.append(f'<path d="M0 600 Q110 570 220 596 Q320 618 390 590 L390 844 L0 844Z" fill="{MEAD2}" opacity=".7"/>')
    o.append(f'<path d="M0 740 Q120 712 240 734 Q320 748 390 728 L390 844 L0 844Z" fill="{MEAD3}" opacity=".5"/>')
    o.append(T(366, 566, "ACT I · HOME VALLEY", 10, 800, PINED, "end", 1.4, 'opacity=".7"'))
    for i,(cx,cy,rr) in enumerate([(40,196,46),(140,206,56),(260,196,52),(360,210,50)]):
        o.append(f'<g opacity=".85"><ellipse cx="{cx}" cy="{cy}" rx="{rr}" ry="{rr*.36:.0f}" fill="#F7EEF6"/><animateTransform attributeName="transform" type="translate" values="0 0;{8 if i%2 else -8} 0;0 0" dur="{14+i*3}s" repeatCount="indefinite"/></g>')
    # river path winding up
    path = "M70 840 Q60 760 120 730 Q220 690 260 650 Q300 610 200 590 Q100 570 120 520 Q140 470 270 470 Q330 460 300 410 Q260 360 140 360 Q60 350 120 300 Q170 260 280 250 Q340 240 300 200 Q260 160 210 120"
    o.append(f'<path d="{path}" fill="none" stroke="{WATER}" stroke-width="22" stroke-linecap="round" opacity=".55"/>')
    o.append(f'<path d="{path}" fill="none" stroke="{WATER2}" stroke-width="10" stroke-linecap="round" opacity=".8"/>')
    o.append(f'<path d="{path}" fill="none" stroke="#fff" stroke-width="2" stroke-dasharray="5 16" opacity=".85"><animate attributeName="stroke-dashoffset" values="0;42" dur="2.6s" repeatCount="indefinite"/></path>')
    # landmarks (small vignettes)
    lm = []
    lm.append(f'<g transform="translate(82,712)"><rect x="-14" y="-12" width="28" height="18" fill="{WALL}"/><path d="M-18 -11 L0 -26 L18 -11Z" fill="{ROOF}"/><rect x="-4" y="-2" width="7" height="8" fill="{INK}"/></g>')
    lm.append(waterwheel(296, 640, 11))
    lm.append(pine(70, 590, 30) + pine(90, 596, 38) + pine(56, 600, 24))
    lm.append(f'<g transform="translate(320,478)"><rect x="-14" y="-16" width="6" height="22" fill="{STONED}"/><rect x="8" y="-16" width="6" height="22" fill="{STONED}"/><rect x="-14" y="-20" width="28" height="5" fill="{STONE}"/></g>')
    lm.append(f'<g transform="translate(64,378)"><path d="M-8 6 L-5 -26 L5 -26 L8 6Z" fill="#FBF3E6" stroke="{INK}" stroke-opacity=".25"/><path d="M-6 -16 h12 v5 h-12Z M-7 -4 h14 v5 h-14Z" fill="{SCARF}"/><rect x="-6" y="-33" width="12" height="7" fill="#FFE2A0" stroke="{INK}" stroke-width="1"/>'
              f'<path d="M0 -30 L40 -40 L40 -20Z" fill="#FFE9B0" opacity=".5"><animateTransform attributeName="transform" type="rotate" values="-20 0 -30;20 0 -30;-20 0 -30" dur="6s" repeatCount="indefinite"/></path></g>')
    lm.append(f'<g transform="translate(330,280)" opacity=".85"><rect x="-16" y="-20" width="9" height="24" fill="#8B8FB8"/><rect x="-5" y="-30" width="10" height="34" fill="#9EA2C8"/><rect x="7" y="-14" width="9" height="18" fill="#8B8FB8"/><path d="M-22 4 H22" stroke="{WATER}" stroke-width="4"/></g>')
    o += lm
    stops = [(120,730,"Kitchen","done",1,1),(260,650,"Mill Bridge","here",0,0),(120,520,"Pine Pass","next",0,0),(270,470,"The Locks","fog",0,0),(140,360,"Headland","fog",0,0),(280,250,"Drowned City","fog",0,0)]
    for i,(x,y,name,st,lit,let) in enumerate(stops, 1):
        if st == "done":
            o.append(f'<circle cx="{x}" cy="{y}" r="17" fill="{PINE}"/><circle cx="{x}" cy="{y-2}" r="17" fill="#3E7560"/>' + T(x, y+3, str(i), 14, 900, "#fff", "middle"))
        elif st == "here":
            o.append(f'<circle cx="{x}" cy="{y}" r="22" fill="none" stroke="{SCARF}" stroke-width="2.5" opacity=".6"><animate attributeName="r" values="20;28;20" dur="2.4s" repeatCount="indefinite"/><animate attributeName="opacity" values=".7;0;.7" dur="2.4s" repeatCount="indefinite"/></circle>'
                     f'<circle cx="{x}" cy="{y}" r="17" fill="{STONED}"/><circle cx="{x}" cy="{y-2}" r="17" fill="#FFFDF7" stroke="{SCARF}" stroke-width="2.5"/>' + T(x, y+3, str(i), 14, 900, SCARF, "middle"))
        elif st == "next":
            o.append(f'<circle cx="{x}" cy="{y}" r="15" fill="{STONED}"/><circle cx="{x}" cy="{y-2}" r="15" fill="{STONE}"/>' + T(x, y+3, str(i), 13, 900, INK2, "middle"))
        else:
            o.append(f'<circle cx="{x}" cy="{y-2}" r="13" fill="#EDE4D0" stroke="#D6C7A8" stroke-width="1.5" stroke-dasharray="3 3"/>' + T(x, y+2, str(i), 12, 800, "#B8A98A", "middle"))
        side = 1 if x < 195 else -1
        lab_x = x + side*26
        tw = len(name)*7.2 + 14
        rx0 = lab_x - 6 if side > 0 else lab_x - tw + 6
        known = st in ("done","here","next")
        o.append(f'<rect x="{rx0:.0f}" y="{y-9}" width="{tw:.0f}" height="20" rx="10" fill="#FFFDF7" opacity="{.95 if known else .6}"/>')
        o.append(T(lab_x, y+5, name, 12, 800, INK if known else "#9A8C70", "start" if side>0 else "end"))
        if lit: o.append(lantern(x - side*30, y+4, True))
        if let: o.append(letter(x + side*14, y-18))
    # pawn at Mill Bridge
    o.append(pawn(262, 628, .42, "courier", True, True, True))
    # bottom sheet with three layers
    o.append(deckle(744, seed=9, fill="#FFFDF7"))
    o.append(T(28, 778, "Road 2", 15, 900, INK) + T(28, 794, "of 12", 11, 700, INK2))
    o.append(lantern(140, 786, True) + T(152, 778, "Lights 1", 15, 900, INK) + T(152, 794, "proven alone", 11, 700, INK2))
    o.append(letter(268, 772) + T(282, 778, "Letters 1", 15, 900, INK) + T(282, 794, "used in games", 11, 700, INK2))
    o.append(tabbar("Map", 800, bg="#FFFDF7"))
    return "".join(o)

import chess
LIGHT, DARK = "#F3EBD7", "#93B48E"
def board(fen, x0, y0, sq=42, flip=True, last=None, check=None, arrows=(), marks=(), anim_from=None, idn="b"):
    bd = chess.Board(fen)
    def xy(square):
        f, r = chess.square_file(square), chess.square_rank(square)
        c = 7 - f if flip else f
        rr = r if flip else 7 - r
        return x0 + c*sq, y0 + rr*sq
    o = [f'<rect x="{x0-6}" y="{y0-6}" width="{sq*8+12}" height="{sq*8+12}" rx="14" fill="#7A5232"/><rect x="{x0-6}" y="{y0-6}" width="{sq*8+12}" height="{sq*8+8}" rx="14" fill="#9A6A40"/>']
    o.append(f'<clipPath id="bc{idn}"><rect x="{x0}" y="{y0}" width="{sq*8}" height="{sq*8}" rx="8"/></clipPath><g clip-path="url(#bc{idn})">')
    for s_ in chess.SQUARES:
        x, y = xy(s_)
        light = (chess.square_file(s_) + chess.square_rank(s_)) % 2 == 1
        o.append(f'<rect x="{x}" y="{y}" width="{sq}" height="{sq}" fill="{LIGHT if light else DARK}"/>')
    if last:
        for nm in last:
            x, y = xy(chess.parse_square(nm)); o.append(f'<rect x="{x}" y="{y}" width="{sq}" height="{sq}" fill="#F2C76B" opacity=".55"/>')
    if check:
        x, y = xy(chess.parse_square(check))
        o.append(f'<circle cx="{x+sq/2}" cy="{y+sq/2}" r="{sq*.48}" fill="{SCARF}" opacity=".35"><animate attributeName="opacity" values=".15;.45;.15" dur="1.6s" repeatCount="indefinite"/></circle>')
    for nm, col in marks:
        x, y = xy(chess.parse_square(nm)); o.append(f'<circle cx="{x+sq/2}" cy="{y+sq/2}" r="{sq*.16}" fill="{col}" opacity=".8"/>')
    # coordinates
    for i in range(8):
        f = 7 - i if flip else i; r = i if flip else 7 - i
        o.append(T(x0 + i*sq + sq - 4, y0 + 8*sq - 4, "abcdefgh"[f], 9, 800, "#5E7A5A" if (i+ (0 if flip else 1))%2 else "#C5B994", "end"))
        o.append(T(x0 + 3, y0 + i*sq + 11, str(r+1), 9, 800, "#C5B994" if i%2 else "#5E7A5A"))
    o.append('</g>')
    for s_ in chess.SQUARES:
        p = bd.piece_at(s_)
        if not p: continue
        x, y = xy(s_)
        g = piece(p.symbol(), x + sq*.08, y + sq*.06, sq*.84, p.color)
        if anim_from and chess.square_name(s_) == anim_from[1]:
            fx, fy = xy(chess.parse_square(anim_from[0]))
            g = (f'<g>{g}<animateTransform attributeName="transform" type="translate" values="{fx-x} {fy-y};{fx-x} {fy-y};{(fx-x)/2} {(fy-y)/2-14};0 0;0 0" keyTimes="0;.12;.2;.28;1" dur="6s" repeatCount="indefinite"/></g>')
        o.append(f'<g><ellipse cx="{x+sq/2}" cy="{y+sq*.88}" rx="{sq*.3}" ry="{sq*.06}" fill="#000" opacity=".12"/>{g}</g>')
    for (a, b_, col) in arrows:
        ax, ay = xy(chess.parse_square(a)); bx, by = xy(chess.parse_square(b_))
        ax += sq/2; ay += sq/2; bx += sq/2; by += sq/2
        L = math.hypot(bx-ax, by-ay); ux, uy = (bx-ax)/L, (by-ay)/L
        ex, ey = bx - ux*sq*.3, by - uy*sq*.3
        o.append(f'<line x1="{ax}" y1="{ay}" x2="{ex:.1f}" y2="{ey:.1f}" stroke="{col}" stroke-width="{sq*.17:.1f}" stroke-linecap="round" opacity=".85"/>'
                 f'<path d="M{bx:.1f} {by:.1f} L{ex - uy*sq*.2:.1f} {ey + ux*sq*.2:.1f} L{ex + uy*sq*.2:.1f} {ey - ux*sq*.2:.1f}Z" fill="{col}" opacity=".85"/>')
    return "".join(o)

def bridge_scene(w=390, h=250, dusk=False):
    o = [f'<rect width="{w}" height="{h}" fill="url(#sky1)"/>']
    o.append(f'<circle cx="70" cy="70" r="48" fill="url(#sunglow)"/><circle cx="70" cy="70" r="20" fill="#F7CD86"/>')
    o.append(cloud(210, 52, .8, .9, -22, 34) + cloud(300, 90, .5, .7, 18, 28))
    o.append(f'<path d="M0 150 L60 104 L110 132 L170 90 L230 136 L290 100 L350 140 L390 120 L390 190 L0 190Z" fill="{MT1}"/>')
    o.append(f'<path d="M0 168 Q100 140 200 158 Q300 176 390 150 L390 260 L0 260Z" fill="{MEADOW}"/>')
    o.append(pine(30, 168, 30) + pine(48, 172, 38) + pine(352, 160, 34) + pine(372, 164, 26))
    o.append(f'<rect y="196" width="{w}" height="80" fill="url(#river)"/>' + shimmer("M0 214 H390", 1.6, 3.2) + shimmer("M0 232 H390", 1.4, 4.2))
    o.append(f'<path d="M-10 190 Q195 120 400 190 L400 210 L360 210 Q195 150 30 210 L-10 210Z" fill="{STONE}"/>'
             f'<path d="M-10 190 Q195 120 400 190" fill="none" stroke="{STONED}" stroke-width="3"/>'
             f'<path d="M30 210 Q195 150 360 210" fill="none" stroke="{STONED}" stroke-width="2"/>'
)
    o.append(pawn(130, 158, .78, "courier", False, True, True, look=1))
    o.append(orr(262, 157, .92, -1))
    # Orr's speech, written on a toll-ledger card pinned to the scene
    return "".join(o)

def battle_screen():
    o = [bridge_scene()]
    o.append(deckle(232, seed=2))
    o.append(T(28, 262, "MILL BRIDGE  ·  BATTLE 1 OF 3", 10.5, 800, INK2, ls=1.4))
    o.append(T(28, 288, "Orr's knight jumps in with check.", 19, 800, INK))
    o.append(T(28, 308, "You're Black. Save your rook.", 13.5, 700, INK2))
    o.append(board("r3k3/1pN2ppp/8/4b3/8/8/1P3PPP/5RK1 b - - 0 1", 27, 326, 42, True, ("d5","c7"), "e8", anim_from=("d5","c7"), idn="bt"))
    # three-dot progress for the battle
    o.append(f'<g transform="translate(195,694)">' + "".join(f'<circle cx="{(i-1)*18}" cy="0" r="5" fill="{PINE if i==0 else "#D8CDB5"}"/>' for i in range(3)) + '</g>')
    o.append(T(195, 730, "“A rook is the toll, unless you see it.”", 14, 700, INK, "middle", 0, 'font-style="italic"'))
    o.append(T(195, 752, "ORR THE TOLLKEEPER", 10, 800, INK2, "middle", 1.4))
    o.append(tabbar("Today", 800))
    return "".join(o)

def feedback_screen():
    o = [bridge_scene()]
    o.append(deckle(232, seed=2))
    o.append(T(28, 262, "NOT QUITE  ·  HERE'S THE IDEA", 10.5, 800, "#B0612E", ls=1.4))
    o.append(T(28, 288, "Kd7 lets the knight take a8.", 19, 800, INK))
    o.append(T(28, 308, "Your bishop on e5 already guards c7.", 13.5, 700, INK2))
    o.append(board("r3k3/1pN2ppp/8/4b3/8/8/1P3PPP/5RK1 b - - 0 1", 27, 326, 42, True, ("d5","c7"), None,
                   arrows=(("c7","a8","#C8573E"),("e5","c7",GREEN)), idn="fb"))
    o.append(f'<g transform="translate(0,-14)">')
    o.append(T(28, 712, "You'll see this idea again in two days,", 13, 700, INK2))
    o.append(T(28, 730, "in a new position. No penalty.", 13, 700, INK2))
    o.append('</g>')
    o.append(start_button(738, "Play the save", "then battle 2"))
    o.append(tabbar("Today", 800))
    return "".join(o)

def arrival_scene(w=390, h=430):
    o = [f'<rect width="{w}" height="{h}" fill="url(#dusk)"/>']
    o.append(f'<circle cx="300" cy="168" r="90" fill="url(#sunglow)"/><circle cx="300" cy="168" r="30" fill="#F6B27A"/>')
    o.append(cloud(40, 110, .9, .8, 20, 40) + cloud(230, 80, .6, .7, -18, 34))
    o.append(f'<path d="M0 250 L70 170 L120 210 L190 130 L250 200 L320 150 L390 200 L390 300 L0 300Z" fill="#B9A6C9"/>')
    o.append(f'<path d="M190 130 L205 150 L196 146 L188 154 L178 144Z" fill="{SNOW}"/>')
    o.append(f'<path d="M0 290 Q100 254 200 274 Q300 294 390 266 L390 440 L0 440Z" fill="#A9BD8E"/>')
    o.append(f'<path d="M0 340 Q120 310 230 330 Q320 346 390 326 L390 440 L0 440Z" fill="#8FAA78"/>')
    for (x, y, hh) in [(40, 300, 40), (66, 306, 54), (92, 300, 36), (330, 292, 44), (356, 298, 56)]:
        o.append(pine(x, y, hh, "#3B5E52", "#2C4A40"))
    # gate of Pine Pass ahead, road
    o.append(f'<path d="M150 440 Q170 380 200 340 Q214 322 230 312 L240 312 Q226 330 218 350 Q204 390 230 440Z" fill="#E9D7B2"/>')
    o.append(f'<g transform="translate(236,312)"><rect x="-20" y="-34" width="6" height="34" fill="#7A5232"/><rect x="14" y="-34" width="6" height="34" fill="#7A5232"/><path d="M-26 -36 Q0 -48 26 -36 L26 -30 Q0 -42 -26 -30Z" fill="{ROOF}"/></g>')
    # lantern being lit at the road side
    o.append(f'<g transform="translate(150,372)"><circle cx="0" cy="-34" r="26" fill="#FFD98A" opacity="0"><animate attributeName="opacity" values="0;0;.6;.45" keyTimes="0;.3;.45;1" dur="4s" fill="freeze"/></circle>'
             f'<rect x="-1.5" y="-26" width="3" height="40" fill="#6B4A2E"/><rect x="-7" y="-42" width="14" height="16" rx="2" fill="#D8D2C4" stroke="#3C4A44" stroke-width="2"><animate attributeName="fill" values="#D8D2C4;#D8D2C4;#FFE2A0" keyTimes="0;.4;1" dur="4s" fill="freeze"/></rect>'
             f'<path d="M-9 -42 L0 -49 L9 -42Z" fill="#3C4A44"/></g>')
    o.append(ada(110, 384, .8, 1))
    o.append(pawn(192, 392, .8, "courier", True, True, True, look=-1))
    # fireflies
    import random; r = random.Random(3)
    for i in range(10):
        fx, fy = r.uniform(20, 370), r.uniform(250, 380)
        o.append(f'<circle cx="{fx:.0f}" cy="{fy:.0f}" r="1.8" fill="#FFE9A6"><animate attributeName="opacity" values="0;1;0" dur="{r.uniform(2,4):.1f}s" begin="{r.uniform(0,3):.1f}s" repeatCount="indefinite"/>'
                 f'<animate attributeName="cy" values="{fy:.0f};{fy-10:.0f};{fy:.0f}" dur="{r.uniform(4,7):.1f}s" repeatCount="indefinite"/></circle>')
    return "".join(o)

def arrival_screen():
    o = [arrival_scene()]
    o.append(deckle(410, seed=8))
    o.append(T(28, 448, "DAY 12  ·  DONE", 10.5, 800, INK2, ls=1.4))
    o.append(T(28, 476, "You crossed Mill Bridge.", 23, 800, INK))
    o.append(T(28, 498, "Orr stamps your ledger. Ada waits at Pine Pass.", 13.5, 700, INK2))
    rows = [(lantern(48, 546, True), "A light came on", "Forks: 5 of 5 on the test, no help"),
            (letter(48, 600), "A letter arrived", "You used a fork in your rapid game Tuesday"),
            (f'<g transform="translate(48,654)"><circle r="12" fill="{PAPER2}"/>' + T(0, 5, "+", 15, 900, PINE, "middle") + '</g>', "Puzzle rating 1088 → 1101", "Game rating only moves from your games")]
    for i, (icon, a, b) in enumerate(rows):
        y = 530 + i*54
        o.append(f'<rect x="24" y="{y-6}" width="342" height="46" rx="14" fill="#FFFDF7"/>' + icon + T(74, y+13, a, 14, 800, INK) + T(74, y+31, b, 11.5, 700, INK2))
    o.append(T(28, 712, "Tomorrow: Ada and the pins of Pine Pass.", 13.5, 800, INK))
    o.append(start_button(738, "Done for today", "Day 13 tomorrow"))
    o.append(tabbar("Today", 800))
    return "".join(o)

def pawn_sheet():
    W, H = 760, 420
    o = [f'<rect width="{W}" height="{H}" fill="{PAPER}"/>']
    stages = [("traveler", "Traveler", "Act I start", "#F3DDB6"), ("courier", "Courier", "Takes the mail", "#E7E1C9"),
              ("explorer", "Explorer", "Act II, the coast", "#E3D1DE"), ("diver", "Diver", "Act III, the sea", "#C9D2E8")]
    for i, (cos, name, sub, bg) in enumerate(stages):
        x = 20 + i*184
        o.append(f'<rect x="{x}" y="20" width="172" height="180" rx="18" fill="{bg}"/>')
        if cos == "diver":
            o.append(f'<g>' + "".join(f'<circle cx="{x+30+k*28}" cy="{150-k*14}" r="{2+k%3}" fill="#fff" opacity=".7"><animate attributeName="cy" values="{150-k*14};{60-k*6}" dur="{3+k%3}s" repeatCount="indefinite"/></circle>' for k in range(5)) + '</g>')
        o.append(f'<ellipse cx="{x+86}" cy="150" rx="60" ry="10" fill="#000" opacity=".05"/>')
        o.append(pawn(x+86, 150, 1.45, cos, False, True, True))
        o.append(T(x+86, 178, name, 15, 800, INK, "middle") + T(x+86, 194, sub, 11, 700, INK2, "middle"))
    o.append(T(20, 240, "AT THE FINALE YOU PICK WHAT THE PAWN BECOMES. THE SCARF STAYS.", 11, 800, INK2, ls=1.2))
    for i, (k, name) in enumerate([("N", "Knight"), ("B", "Bishop"), ("R", "Rook"), ("Q", "Queen")]):
        x = 20 + i*184
        o.append(f'<rect x="{x}" y="252" width="172" height="156" rx="18" fill="#FFFDF7" stroke="#E7DCC4" stroke-width="1.5"/>')
        o.append(f'<circle cx="{x+86}" cy="330" r="52" fill="#FBEAD0" opacity=".9"/>')
        o.append(promoted(k, x+86, 376, 1.05))
        o.append(T(x+86, 398, name, 13.5, 800, INK, "middle"))
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" class="wide">{defs()}{"".join(o)}</svg>'

def cast_sheet():
    W, H = 760, 470
    o = [f'<rect width="{W}" height="{H}" fill="{PAPER}"/>']
    cast = [(pip, "Pip", "the crow", "Safe captures", "Kitchen", "#F3DDB6", 1.7),
            (orr, "Orr", "tollkeeper", "Forks", "Mill Bridge", "#E8E1D2", 1.15),
            (ada, "Ada", "lamplighter", "Pins", "Pine Pass", "#F3E6C8", 1.0),
            (fen, "Fen", "ferryman", "Passed pawns", "The Locks", "#DCE8E1", 1.05),
            (bell, "Bell", "lighthouse keeper", "Back rank", "Headland", "#F2DCD6", 1.05),
            (kit, "Kit", "locksmith", "Stalemate", "Drowned City", "#E3DAEA", 1.15),
            (guest, "The Quiet Guest", "?", "Quiet moves", "Moon Gate", "#56609E", 1.15)]
    for i, (fn, name, role, skill, place, bg, sc) in enumerate(cast):
        col, row = i % 4, i // 4
        x, y = 20 + col*184, 20 + row*224
        o.append(f'<rect x="{x}" y="{y}" width="172" height="212" rx="18" fill="{bg}"/>')
        o.append(fn(x+86, y+128, sc))
        dark = bg == "#56609E"
        c1, c2 = ("#F2EEFF", "#D4D0F2") if dark else (INK, INK2)
        o.append(T(x+86, y+158, name, 15, 800, c1, "middle") + T(x+86, y+175, role, 11.5, 700, c2, "middle"))
        o.append(f'<rect x="{x+8}" y="{y+184}" width="156" height="20" rx="10" fill="{"#3A4280" if dark else "#FFFDF7"}"/>' + T(x+86, y+198, f'{skill} · {place}', 10, 800, c1 if dark else PINE, "middle"))
    # empty slot: the rival
    x, y = 20 + 3*184, 244
    o.append(f'<rect x="{x}" y="{y}" width="172" height="212" rx="18" fill="none" stroke="#D6C7A8" stroke-width="2" stroke-dasharray="6 6"/>')
    o.append(pawn(x+86, y+128, 1.3, "traveler", True, False, False, scarf=False) .replace(IVORY, "#E2D6BE").replace(IVORYD, "#D2C4A6"))
    o.append(T(x+86, y+158, "The rival", 15, 800, INK2, "middle") + T(x+86, y+175, "another courier", 11.5, 700, INK2, "middle"))
    o.append(T(x+86, y+198, "Wrong half the time", 10.5, 800, "#A0906E", "middle"))
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" class="wide">{defs()}{"".join(o)}</svg>'

def act_strip():
    W, H = 760, 230
    o = []
    # Act I: home valley morning
    p1 = (f'<rect width="244" height="{H}" fill="url(#sky1)"/><circle cx="190" cy="60" r="20" fill="#F7CD86"/>{cloud(20,60,.6,.9,14,30)}'
          f'<path d="M0 130 L50 80 L90 110 L140 64 L190 108 L244 84 L244 160 L0 160Z" fill="{MT1}"/><path d="M140 64 L152 80 L144 77 L137 84 L130 76Z" fill="{SNOW}"/>'
          f'<path d="M0 150 Q120 120 244 146 L244 {H} L0 {H}Z" fill="{MEADOW}"/><path d="M0 190 Q120 170 244 186 L244 {H} L0 {H}Z" fill="{MEAD2}"/>'
          f'<path d="M110 {H} Q100 190 130 168 Q150 152 138 136 L144 136 Q158 154 142 172 Q120 196 140 {H}Z" fill="url(#river)"/>'
          f'{waterwheel(98,176,14)}<rect x="56" y="162" width="36" height="28" fill="{WALL}"/><path d="M52 164 L74 146 L96 164Z" fill="{ROOF}"/>'
          f'{pine(196,170,34)}{pine(214,176,42)}{pawn(170,206,.5,"traveler",True)}')
    p2 = (f'<rect width="244" height="{H}" fill="url(#dusk)"/><circle cx="60" cy="120" r="24" fill="#F6B27A"/>'
          f'<rect y="130" width="244" height="100" fill="#7FA9C0"/>{shimmer("M0 150 H244",1.4,3)}{shimmer("M0 172 H244",1.2,4)}'
          f'<path d="M140 {H} Q150 170 200 150 Q230 140 244 142 L244 {H}Z" fill="#C7B48F"/>'
          f'<g transform="translate(196,150)"><path d="M-9 4 L-6 -46 L6 -46 L9 4Z" fill="#FBF3E6"/><path d="M-7 -34 h14 v6 h-14Z M-8 -16 h16 v6 h-16Z" fill="{SCARF}"/>'
          f'<rect x="-7" y="-56" width="14" height="10" fill="#FFE2A0"/><path d="M-9 -56 L0 -64 L9 -56Z" fill="{INK}"/>'
          f'<path d="M0 -51 L-120 -76 L-120 -26Z" fill="#FFE9B0" opacity=".35"><animateTransform attributeName="transform" type="rotate" values="-10 0 -51;12 0 -51;-10 0 -51" dur="7s" repeatCount="indefinite"/></path></g>'
          f'{bird(30,70,1,24,80)}<g transform="translate(70,174)"><path d="M-22 0 L22 0 L16 8 L-16 8Z" fill="#7A5232"/>{pawn(0,0,.42,"explorer",False)}<animateTransform attributeName="transform" type="translate" values="70 174;76 172;70 174" dur="5s" repeatCount="indefinite"/></g>')
    import random; r = random.Random(9)
    stars = "".join(f'<circle cx="{r.uniform(0,244):.0f}" cy="{r.uniform(0,110):.0f}" r="{r.uniform(.6,1.5):.1f}" fill="#FFF7DE"><animate attributeName="opacity" values="1;.3;1" dur="{r.uniform(2,5):.1f}s" repeatCount="indefinite"/></circle>' for _ in range(22))
    p3 = (f'<rect width="244" height="{H}" fill="url(#night)"/>{stars}<circle cx="182" cy="52" r="18" fill="#F4EEDA"/><circle cx="190" cy="46" r="16" fill="{NIGHT1}"/>'
          f'<path d="M0 120 Q60 104 122 118 Q190 132 244 116 L244 160 Q180 174 122 160 Q60 146 0 162Z" fill="{TEAL}" opacity=".9"/>'
          f'<path d="M0 120 Q60 104 122 118 Q190 132 244 116" fill="none" stroke="{SEAFOAM}" stroke-width="2"/>'
          f'{shimmer("M10 138 Q120 126 234 136",1.2,3)}'
          f'<g><path d="M40 190 Q60 176 90 182 Q110 186 104 200 Q80 214 50 206Z" fill="#3B4482"/><path d="M50 182 L58 160 L66 182Z" fill="{LILAC}"/><animateTransform attributeName="transform" type="translate" values="0 0;0 -5;0 0" dur="5s" repeatCount="indefinite"/></g>'
          f'<g><path d="M150 210 Q170 196 206 202 Q226 206 218 220 Q190 232 160 224Z" fill="#3B4482"/><animateTransform attributeName="transform" type="translate" values="0 0;0 -4;0 0" dur="6s" begin="1s" repeatCount="indefinite"/></g>'
          f'{pawn(122,150,.45,"diver",False)}'
          + "".join(f'<circle cx="{116+k*5}" cy="120" r="{1.5+k*.4:.1f}" fill="#fff" opacity=".7"><animate attributeName="cy" values="128;100" dur="{2+k*.5}s" repeatCount="indefinite"/><animate attributeName="opacity" values=".8;0" dur="{2+k*.5}s" repeatCount="indefinite"/></circle>' for k in range(3)))
    for i, (p, label, sw) in enumerate([(p1, "Act I · Home Valley", [PAPER, PINE, MEADOW, ROOF, WATER]), (p2, "Act II · Dusk Coast", ["#B9A6C9", "#F0BFA2", "#7FA9C0", "#C7B48F", SCARF]), (p3, "Act III · The Upstream Sea", [NIGHT1, TEAL, SEAFOAM, LILAC, AMBER])]):
        x = i*258
        o.append(f'<g transform="translate({x},0)"><clipPath id="act{i}"><rect width="244" height="{H}" rx="18"/></clipPath><g clip-path="url(#act{i})">{p}</g></g>')
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" class="wide">{defs()}{"".join(o)}</svg>'

def homecoming():
    W, H = 760, 330
    o = [f'<rect width="{W}" height="{H}" fill="#F3E2C4"/>']
    # wall, window with evening sky
    o.append(f'<rect y="0" width="{W}" height="250" fill="#EFD9B4"/><path d="M0 250 H{W}" stroke="#D9BF92" stroke-width="3"/>')
    o.append(f'<g transform="translate(470,40)"><rect width="200" height="150" rx="8" fill="#7A5232"/><rect x="8" y="8" width="184" height="134" rx="4" fill="url(#dusk)"/>'
             f'<circle cx="140" cy="96" r="18" fill="#F6B27A"/><path d="M8 110 L50 80 L80 100 L120 70 L160 104 L192 88 L192 142 L8 142Z" fill="#B9A6C9"/>'
             f'<path d="M8 128 Q100 112 192 126 L192 142 L8 142Z" fill="#A9BD8E"/>'
             f'<path d="M100 8 V142 M8 75 H192" stroke="#7A5232" stroke-width="5"/><rect x="-10" y="146" width="220" height="10" rx="3" fill="#9A6A40"/></g>')
    o.append(f'<g transform="translate(560,196)"><path d="M-14 0 Q-16 -18 0 -20 Q16 -18 14 0Z" fill="#C8573E"/><path d="M0 -20 Q-4 -34 0 -44 Q6 -32 0 -20" fill="{PINE}"/></g>')
    # warm lamp glow
    o.append(f'<circle cx="150" cy="80" r="190" fill="url(#sunglow)" opacity=".6"><animate attributeName="opacity" values=".5;.7;.5" dur="4s" repeatCount="indefinite"/></circle>'
             f'<path d="M150 0 V40" stroke="{INK}" stroke-width="2"/><path d="M128 62 Q150 34 172 62Z" fill="{PINE}"/><circle cx="150" cy="64" r="6" fill="#FFE2A0"/>')
    # table
    o.append(f'<path d="M40 268 H720 L700 300 H60Z" fill="#B27B4A"/><rect x="40" y="258" width="680" height="14" rx="4" fill="#C98E58"/>'
             f'<rect x="90" y="300" width="14" height="80" fill="#9A6A40"/><rect x="656" y="300" width="14" height="80" fill="#9A6A40"/>')
    # little board on the table, in perspective
    fy, ny, fx0, fx1, nx0, nx1 = 232, 262, 318, 442, 300, 460
    def P(u, v):
        y = fy + (ny-fy)*v; x0 = fx0 + (nx0-fx0)*v; x1 = fx1 + (nx1-fx1)*v
        return x0 + (x1-x0)*u, y
    cells = ""
    for r in range(8):
        for c in range(8):
            pts = [P(c/8, r/8), P((c+1)/8, r/8), P((c+1)/8, (r+1)/8), P(c/8, (r+1)/8)]
            cells += f'<path d="M{pts[0][0]:.1f} {pts[0][1]:.1f} L{pts[1][0]:.1f} {pts[1][1]:.1f} L{pts[2][0]:.1f} {pts[2][1]:.1f} L{pts[3][0]:.1f} {pts[3][1]:.1f}Z" fill="{LIGHT if (r+c)%2 else DARK}"/>'
    o.append(f'<path d="M{fx0-5} {fy-3} L{fx1+5} {fy-3} L{nx1+6} {ny+3} L{nx0-6} {ny+3}Z" fill="#7A5232"/><path d="M{nx0-6} {ny+3} L{nx1+6} {ny+3} L{nx1+6} {ny+8} L{nx0-6} {ny+8}Z" fill="#5E3F25"/>{cells}')
    blk = "".join(piece(k, P((i+.5)/8, .12)[0] - 9, P(0, .12)[1] - 18, 18, False) for i, k in enumerate("RNBQKBNR"))
    wht = "".join(piece(k, P((i+.5)/8, .88)[0] - 10, P(0, .88)[1] - 20, 20, True) for i, k in enumerate("RNBQ"))
    o.append(f'<g>{blk}<animateTransform attributeName="transform" type="translate" values="0 -8;0 -8;0 0;0 0" keyTimes="0;.25;.45;1" dur="7s" repeatCount="indefinite"/></g>{wht}')
    # hero (promoted queen with scarf) and the young pawn
    o.append(promoted("Q", 230, 262, 1.25))
    o.append(f'<g>{pawn(470, 262, .9, "traveler", True, True, True, scarf=False)}</g>')
    # the cap passed over: courier cap hovering to the young pawn
    o.append(f'<g><g transform="translate(470,203)"><path d="M-13 -6 Q0 -18 13 -6 L13 -3 L-13 -3Z" fill="#3D5F8A"/><path d="M-16 -3 L10 -3 Q6 1 -16 -1Z" fill="#2E4A6E"/><circle cx="0" cy="-9" r="2" fill="{GOLD}"/></g>'
             f'<animateTransform attributeName="transform" type="translate" values="-230 -10;-230 -10;-110 -40;0 0;0 0" keyTimes="0;.1;.3;.5;1" dur="7s" repeatCount="indefinite"/></g>')
    # Pip on window sill
    o.append(pip(520, 186, 1))
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" class="wide">{defs()}{"".join(o)}</svg>'
