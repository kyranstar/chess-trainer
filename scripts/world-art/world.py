# Hand-built vector world for "The Upstream Sea". Original art, SMIL animation for browsers.
import math
from pieces import piece
# Palette: Act I Alpine Paper
PAPER="#F7EFDF"; PAPER2="#EFE4CC"; INK="#2B3A35"; INK2="#5B6A63"; PINE="#2F5D4A"; PINED="#244A3B"
SAGE="#9DB89A"; MEADOW="#C5D79F"; MEAD2="#A8C487"; MEAD3="#86AC72"; PEACH="#F2C19A"; OCHRE="#E3A54B"
SKY1="#F3D9B1"; SKY2="#FBF0DC"; MT1="#C9D3CB"; MT2="#A7BDB5"; SNOW="#FBF7EE"; WATER="#8FC3C4"; WATER2="#B9DCD8"
ROOF="#C8573E"; ROOFD="#A9452F"; WALL="#F4E8D2"; WALLD="#E2D2B4"; STONE="#D9CBB0"; STONED="#BFAE8F"
SCARF="#D2483A"; SCARFD="#AE3529"; IVORY="#FBF5E8"; IVORYD="#E6DCC6"; BLUE="#2F6FB0"; GOLD="#E8A93A"; GREEN="#2F7A55"
# Act III Moon Glass
NIGHT1="#1C2046"; NIGHT2="#2C3368"; TEAL="#2F7C7E"; SEAFOAM="#8EDACB"; LILAC="#B79DE6"; AMBER="#F4BE62"

def anim_rot(cx, cy, dur, vals="0;360", extra=""):
    return (f'<animateTransform attributeName="transform" type="rotate" values="{" ;".join(f"{v} {cx} {cy}" for v in vals.split(";")).replace(" ;",";")}" '
            f'dur="{dur}s" repeatCount="indefinite" {extra}/>')

def pawn(x, y, s=1.0, costume="traveler", flip=False, blink=True, bob=True, scarf=True, look=0):
    """The hero pawn. Origin at feet center. ~70 units tall at s=1."""
    fx = -1 if flip else 1
    g = []
    # shadow
    g.append(f'<ellipse cx="0" cy="0" rx="20" ry="4" fill="#000" opacity=".12"/>')
    body = []
    # satchel strap behind
    if costume in ("courier", "explorer", "diver", "traveler"):
        body.append(f'<path d="M-9 -38 L12 -14" stroke="#7A5232" stroke-width="3.2" stroke-linecap="round"/>')
    # cloak for explorer
    if costume == "explorer":
        body.append(f'<path d="M-15 -40 Q-24 -16 -21 -3 L21 -3 Q24 -16 15 -40 Q0 -46 -15 -40Z" fill="#4E7A5E"/>'
                    f'<path d="M15 -40 Q24 -16 21 -3 L10 -3 Q14 -20 9 -40Z" fill="#3F6A50"/>')
    # base + body
    body.append(f'<rect x="-19" y="-9" width="38" height="9" rx="4" fill="{IVORY}"/>'
                f'<rect x="2" y="-9" width="17" height="9" rx="4" fill="{IVORYD}"/>'
                f'<path d="M-9 -36 Q-11 -22 -16 -9 L16 -9 Q11 -22 9 -36Z" fill="{IVORY}"/>'
                f'<path d="M3 -36 Q5 -22 7 -9 L16 -9 Q11 -22 9 -36Z" fill="{IVORYD}"/>'
                f'<rect x="-13" y="-40" width="26" height="7" rx="3.5" fill="{IVORY}"/>'
                f'<circle cx="0" cy="-53" r="12.5" fill="{IVORY}"/>'
                f'<path d="M6 -63 A12.5 12.5 0 0 1 3 -41 A12 12 0 0 0 6 -63Z" fill="{IVORYD}"/>')
    # face
    eyes = (f'<g transform="translate(0,-54)"><g><ellipse cx="{-4+look}" cy="0" rx="1.7" ry="2.2" fill="{INK}"/><ellipse cx="{5+look}" cy="0" rx="1.7" ry="2.2" fill="{INK}"/>'
            + (f'<animateTransform attributeName="transform" type="scale" values="1 1;1 1;1 .1;1 1" keyTimes="0;.92;.96;1" dur="4.6s" repeatCount="indefinite"/>' if blink else '') + '</g></g>')
    body.append(eyes)
    body.append(f'<ellipse cx="{-8+look}" cy="-49.5" rx="2.6" ry="1.5" fill="#F0B3A0" opacity=".8"/><ellipse cx="{9+look}" cy="-49.5" rx="2.6" ry="1.5" fill="#F0B3A0" opacity=".8"/>')
    body.append(f'<path d="M{-2+look} -48.5 Q{.5+look} -46.6 {3+look} -48.5" stroke="{INK}" stroke-width="1.3" fill="none" stroke-linecap="round"/>')
    # satchel
    if costume in ("courier", "traveler", "explorer"):
        body.append(f'<rect x="7" y="-21" width="13" height="11" rx="2.5" fill="#9A6A40"/><rect x="7" y="-21" width="13" height="4.5" rx="2" fill="#7A5232"/><circle cx="13.5" cy="-16" r="1.2" fill="{GOLD}"/>')
    # scarf
    if scarf:
        tail = (f'<path d="M-10 -40 Q-20 -36 -25 -28 L-19 -26 Q-15 -33 -7 -36Z" fill="{SCARF}">'
                f'<animateTransform attributeName="transform" type="rotate" values="0 -9 -38;-9 -9 -38;3 -9 -38;0 -9 -38" dur="2.8s" repeatCount="indefinite"/></path>')
        body.append(tail + f'<path d="M-13 -43 Q0 -37 13 -43 L13 -37 Q0 -31 -13 -37Z" fill="{SCARF}"/><path d="M5 -40 Q10 -40 13 -43 L13 -37 Q9 -35 5 -34Z" fill="{SCARFD}"/>')
    # hats
    if costume == "courier":
        body.append(f'<path d="M-13 -60 Q0 -72 13 -60 L13 -57 L-13 -57Z" fill="#3D5F8A"/><path d="M-16 -57 L10 -57 Q6 -53 -16 -55Z" fill="#2E4A6E"/><circle cx="0" cy="-63" r="2" fill="{GOLD}"/>')
    if costume == "explorer":
        body.append(f'<path d="M-14 -55 Q-15 -69 0 -70 Q15 -69 14 -55 Q8 -64 0 -64 Q-8 -64 -14 -55Z" fill="#4E7A5E"/><path d="M14 -55 Q15 -69 0 -70 Q9 -66 9 -58Z" fill="#3F6A50"/>')
    if costume == "diver":
        body.append(f'<circle cx="0" cy="-53" r="17" fill="#C9944A"/><circle cx="0" cy="-53" r="17" fill="none" stroke="#9C6C2E" stroke-width="2.5"/>'
                    f'<circle cx="0" cy="-52" r="10.5" fill="#BFE6E2" opacity=".55"/><circle cx="0" cy="-52" r="10.5" fill="none" stroke="#9C6C2E" stroke-width="2.6"/>'
                    f'<path d="M-6 -57 Q-3 -60 1 -59" stroke="#fff" stroke-width="2" fill="none" opacity=".8" stroke-linecap="round"/>'
                    f'<circle cx="-15" cy="-53" r="2" fill="#9C6C2E"/><circle cx="15" cy="-53" r="2" fill="#9C6C2E"/><rect x="-14" y="-39" width="28" height="6" rx="3" fill="#B07F3B"/>')
    inner = "".join(body)
    if bob:
        inner = f'<g>{inner}<animateTransform attributeName="transform" type="translate" values="0 0;0 -1.6;0 0" dur="2.4s" repeatCount="indefinite"/></g>'
    return f'<g transform="translate({x},{y}) scale({s*fx},{s})">{g[0]}{inner}</g>'

def cloud(x, y, s=1, op=.9, dx=24, dur=40):
    return (f'<g opacity="{op}"><g transform="translate({x},{y}) scale({s})"><path d="M0 0 Q2 -14 16 -12 Q22 -24 38 -18 Q52 -26 60 -12 Q74 -12 74 0Z" fill="#FFF9EE"/>'
            f'<path d="M6 0 Q28 -5 74 0Z" fill="#F3E3C9" opacity=".7"/></g>'
            f'<animateTransform attributeName="transform" type="translate" values="0 0;{dx} 0;0 0" dur="{dur}s" repeatCount="indefinite"/></g>')

def pine(x, y, h=40, c=PINE, d=PINED):
    w = h * .42
    return (f'<g transform="translate({x},{y})"><rect x="-1.6" y="-4" width="3.2" height="6" fill="#6B4A2E"/>'
            f'<path d="M0 {-h} L{w} -3 L{-w} -3Z" fill="{c}"/><path d="M0 {-h} L{w} -3 L0 -3Z" fill="{d}"/></g>')

def waterwheel(cx, cy, r):
    spokes = "".join(f'<line x1="0" y1="0" x2="{r*math.cos(a):.1f}" y2="{r*math.sin(a):.1f}" stroke="#7A5232" stroke-width="2.4"/>' for a in [i*math.pi/4 for i in range(8)])
    paddles = "".join(f'<rect x="{r-3:.1f}" y="-3.5" width="8" height="7" rx="1" fill="#9A6A40" transform="rotate({i*30})"/>' for i in range(12))
    # turns clockwise, then briefly backwards (the story's first clue)
    rot = ('<animateTransform attributeName="transform" type="rotate" '
           'values="0;300;300;270;270;630" keyTimes="0;.62;.66;.74;.78;1" dur="14s" repeatCount="indefinite" additive="sum"/>')
    return (f'<g transform="translate({cx},{cy})"><g>{paddles}<circle r="{r}" fill="none" stroke="#7A5232" stroke-width="3.2"/>'
            f'<circle r="{r*.62:.1f}" fill="none" stroke="#9A6A40" stroke-width="2"/>{spokes}<circle r="4.5" fill="#5E3F25"/>{rot}</g></g>')

def smoke(x, y):
    puffs = ""
    for i in range(3):
        puffs += (f'<circle cx="{x}" cy="{y}" r="5" fill="#FFFFFF" opacity="0">'
                  f'<animate attributeName="cy" values="{y};{y-42}" dur="4.5s" begin="{i*1.5}s" repeatCount="indefinite"/>'
                  f'<animate attributeName="cx" values="{x};{x+10};{x+4}" dur="4.5s" begin="{i*1.5}s" repeatCount="indefinite"/>'
                  f'<animate attributeName="r" values="4;9" dur="4.5s" begin="{i*1.5}s" repeatCount="indefinite"/>'
                  f'<animate attributeName="opacity" values="0;.75;0" dur="4.5s" begin="{i*1.5}s" repeatCount="indefinite"/></circle>')
    return puffs

def bird(x, y, s=1, dur=26, dx=120):
    return (f'<g><path transform="translate({x},{y}) scale({s})" d="M-6 0 Q-3 -4 0 0 Q3 -4 6 0" fill="none" stroke="{INK}" stroke-width="1.4" stroke-linecap="round">'
            f'<animate attributeName="d" values="M-6 0 Q-3 -4 0 0 Q3 -4 6 0;M-6 -2 Q-3 1 0 0 Q3 1 6 -2;M-6 0 Q-3 -4 0 0 Q3 -4 6 0" dur=".9s" repeatCount="indefinite"/></path>'
            f'<animateTransform attributeName="transform" type="translate" values="0 0;{dx} -14;{dx*2} 0" dur="{dur}s" repeatCount="indefinite"/></g>')

def shimmer(path, w=1.6, dur=3):
    return (f'<path d="{path}" fill="none" stroke="#E9F6F3" stroke-width="{w}" stroke-linecap="round" stroke-dasharray="6 18" opacity=".9">'
            f'<animate attributeName="stroke-dashoffset" values="0;-48" dur="{dur}s" repeatCount="indefinite"/></path>')

def defs():
    return (f'<defs><linearGradient id="sky1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{SKY1}"/><stop offset=".75" stop-color="{SKY2}"/></linearGradient>'
            f'<linearGradient id="river" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{WATER2}"/><stop offset="1" stop-color="{WATER}"/></linearGradient>'
            f'<radialGradient id="sunglow"><stop offset="0" stop-color="#FFE3A8" stop-opacity=".9"/><stop offset="1" stop-color="#FFE3A8" stop-opacity="0"/></radialGradient>'
            f'<linearGradient id="night" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{NIGHT1}"/><stop offset="1" stop-color="{NIGHT2}"/></linearGradient>'
            f'<linearGradient id="dusk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#B9A2CC"/><stop offset=".55" stop-color="#F0BFA2"/><stop offset="1" stop-color="#F8E2C4"/></linearGradient>'
            f'<linearGradient id="paperfade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".10"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>'
            '</defs>')

def deckle(y, w=390, amp=3.2, seed=3, fill=PAPER):
    import random
    rnd = random.Random(seed); pts = []; x = 0
    while x <= w:
        pts.append(f"{x:.1f} {y + rnd.uniform(-amp, amp):.1f}"); x += rnd.uniform(7, 14)
    pts.append(f"{w} {y}")
    d = "M0 900 L" + " L".join(pts) + f" L{w} 900Z"
    shadow = d.replace("M0 900", "M0 900")
    return (f'<path d="{d}" fill="#000" opacity=".08" transform="translate(0,-3)"/>'
            f'<path d="{d}" fill="{fill}"/>')

def village_scene(w=390, h=470, pawn_at=(252, 422), costume="courier"):
    o = []
    o.append(f'<rect width="{w}" height="{h+20}" fill="url(#sky1)"/>')
    o.append(f'<g opacity=".35">' + "".join(f'<path d="M300 118 L{300+260*math.cos(a):.0f} {118+260*math.sin(a):.0f} L{300+260*math.cos(a+.07):.0f} {118+260*math.sin(a+.07):.0f}Z" fill="#FFF1D2"/>' for a in [1.9,2.3,2.75,3.2]) + '<animateTransform attributeName="transform" type="rotate" values="-2 300 118;2 300 118;-2 300 118" dur="18s" repeatCount="indefinite"/></g>')
    o.append(f'<circle cx="300" cy="118" r="70" fill="url(#sunglow)"/><circle cx="300" cy="118" r="30" fill="#F7CD86"/>')
    o.append(cloud(28, 96, 1.0, .95, 30, 46) + cloud(214, 66, .7, .8, -26, 38) + cloud(118, 150, .55, .7, 20, 30))
    # far mountains
    o.append(f'<path d="M0 262 L46 196 L78 224 L126 150 L168 208 L204 176 L250 232 L300 160 L346 214 L390 186 L390 290 L0 290Z" fill="{MT1}"/>')
    o.append(f'<path d="M126 150 L141 172 L132 168 L124 176 L116 166Z M300 160 L314 180 L304 176 L297 184 L289 174Z" fill="{SNOW}"/>')
    o.append(f'<path d="M0 286 L60 230 L110 262 L172 218 L232 266 L282 228 L340 262 L390 236 L390 310 L0 310Z" fill="{MT2}"/>')
    # river climbing into the mountains (the story's hook)
    o.append(f'<path d="M168 300 Q176 262 172 230 Q170 214 176 204 L180 204 Q178 220 181 236 Q186 266 182 300Z" fill="url(#river)" opacity=".85"/>')
    # rolling hills
    o.append(f'<path d="M0 312 Q70 280 150 300 Q236 320 300 290 Q350 270 390 284 L390 480 L0 480Z" fill="{MEADOW}"/>')
    o.append(f'<path d="M0 350 Q90 318 190 338 Q290 356 390 328 L390 480 L0 480Z" fill="{MEAD2}"/>')
    # river through the valley
    riv = "M196 480 Q150 440 176 400 Q204 366 182 336 Q170 318 176 300 L184 300 Q182 320 194 336 Q220 370 194 404 Q174 438 232 480Z"
    o.append(f'<path d="{riv}" fill="url(#river)"/>')
    o.append(shimmer("M192 470 Q160 438 184 402", 1.6, 3.2) + shimmer("M190 395 Q206 368 188 340", 1.3, 2.6))
    # trees
    for (x, y, hh) in [(22, 318, 34), (40, 324, 42), (58, 320, 30), (330, 300, 30), (350, 306, 40), (370, 300, 32), (118, 330, 26), (136, 334, 32)]:
        o.append(pine(x, y, hh))
    # mill with waterwheel (left of river)
    o.append(f'<g><rect x="96" y="338" width="56" height="44" fill="{WALL}"/><rect x="128" y="338" width="24" height="44" fill="{WALLD}"/>'
             f'<path d="M90 340 L124 314 L158 340Z" fill="{ROOF}"/><path d="M124 314 L158 340 L136 340Z" fill="{ROOFD}"/>'
             f'<rect x="108" y="352" width="10" height="12" rx="1.5" fill="{INK}"/><rect x="109.5" y="353.5" width="7" height="9" fill="#F6D58A"/>'
             f'<rect x="132" y="360" width="11" height="22" rx="1.5" fill="#7A5232"/></g>')
    o.append(waterwheel(162, 372, 21))
    # stone bridge
    o.append(f'<path d="M150 404 Q196 384 242 404 L242 414 L232 414 Q196 396 160 414 L150 414Z" fill="{STONE}"/>'
             f'<path d="M150 404 Q196 384 242 404" fill="none" stroke="{STONED}" stroke-width="2"/>'
             f'<path d="M150 402 Q196 382 242 402" fill="none" stroke="{STONED}" stroke-width="1.2" stroke-dasharray="1 7"/>')
    # post office cottage (right)
    o.append(f'<g><rect x="262" y="344" width="74" height="48" fill="{WALL}"/><rect x="306" y="344" width="30" height="48" fill="{WALLD}"/>'
             f'<path d="M254 346 L299 314 L344 346Z" fill="{ROOF}"/><path d="M299 314 L344 346 L320 346Z" fill="{ROOFD}"/>'
             f'<rect x="318" y="316" width="10" height="20" fill="{STONED}"/>{smoke(323, 312)}'
             f'<rect x="276" y="358" width="13" height="13" rx="2" fill="{INK}"/><rect x="278" y="360" width="9" height="9" fill="#F6D58A"/>'
             f'<rect x="295" y="366" width="15" height="26" rx="7" fill="#3D5F8A"/>'
             f'<rect x="266" y="334" width="40" height="10" rx="2" fill="{PINE}"/><text x="286" y="341.6" font-family="Nunito,sans-serif" font-size="7" font-weight="900" fill="{PAPER}" text-anchor="middle" letter-spacing=".6">POST</text></g>')
    # path to cottage
    o.append(f'<path d="M232 480 Q246 440 262 420 Q276 404 298 392 L306 392 Q286 410 278 430 Q270 452 282 480Z" fill="#E9D7B2"/>')
    # mailbox
    o.append(f'<g transform="translate(300,428)"><rect x="-1.5" y="-4" width="3" height="18" fill="#6B4A2E"/><rect x="-9" y="-16" width="18" height="13" rx="6" fill="{SCARF}"/><rect x="-6" y="-11" width="12" height="2" fill="{SCARFD}"/></g>')
    # foreground grass
    o.append(f'<path d="M0 436 Q50 420 100 432 Q140 442 168 470 L168 490 L0 490Z" fill="{MEAD3}"/>'
             f'<path d="M300 490 Q320 450 390 438 L390 490Z" fill="{MEAD3}"/>')
    import random; r=random.Random(7)
    for i in range(16):
        fx=r.choice([r.uniform(6,150), r.uniform(318,384)]); fy=r.uniform(448,476)
        c=r.choice(["#F6E7B0","#F3B7A0","#FFFFFF","#E9C46A"])
        o.append(f'<g transform="translate({fx:.0f},{fy:.0f})"><circle r="2.2" fill="{c}"/><circle r=".9" fill="{OCHRE}"/></g>')
    for gx in [12, 30, 52, 96, 128, 340, 366]:
        o.append(f'<path d="M{gx} 446 l2 -9 l2 9 m2 0 l3 -7 l1 7" fill="none" stroke="{PINED}" stroke-width="1.3" opacity=".55"/>')
    o.append(bird(60, 190, 1.1, 30, 110) + bird(90, 176, .8, 34, 100))
    o.append(pawn(pawn_at[0], pawn_at[1], .62, costume, flip=True, look=-1))
    return "".join(o)
