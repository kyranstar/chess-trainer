from world import *
def face(cx, cy, look=0, mood="smile", eye=INK, blush=True, brows=None):
    f = (f'<g><ellipse cx="{cx-5+look}" cy="{cy}" rx="1.8" ry="2.3" fill="{eye}"/><ellipse cx="{cx+5+look}" cy="{cy}" rx="1.8" ry="2.3" fill="{eye}"/>'
         f'<animateTransform attributeName="transform" type="translate" values="0 0;0 0;0 0" dur="5s" repeatCount="indefinite"/></g>')
    if blush: f += f'<ellipse cx="{cx-9+look}" cy="{cy+5}" rx="2.6" ry="1.5" fill="#F0B3A0" opacity=".75"/><ellipse cx="{cx+9+look}" cy="{cy+5}" rx="2.6" ry="1.5" fill="#F0B3A0" opacity=".75"/>'
    if mood == "smile": f += f'<path d="M{cx-2.5+look} {cy+5} Q{cx+look} {cy+7.2} {cx+2.5+look} {cy+5}" stroke="{eye}" stroke-width="1.3" fill="none" stroke-linecap="round"/>'
    if mood == "stern": f += f'<path d="M{cx-2.5+look} {cy+6} L{cx+2.5+look} {cy+6}" stroke="{eye}" stroke-width="1.4" stroke-linecap="round"/>'
    if mood == "o": f += f'<ellipse cx="{cx+look}" cy="{cy+6}" rx="1.4" ry="1.8" fill="{eye}"/>'
    if brows: f += f'<path d="M{cx-9+look} {cy-5} L{cx-2+look} {cy-3.4} M{cx+9+look} {cy-5} L{cx+2+look} {cy-3.4}" stroke="{brows}" stroke-width="3" stroke-linecap="round"/>'
    return f
def bob(inner, amp=1.5, dur=2.6, begin=0):
    return f'<g>{inner}<animateTransform attributeName="transform" type="translate" values="0 0;0 -{amp};0 0" dur="{dur}s" begin="{begin}s" repeatCount="indefinite"/></g>'
def shadow(rx=22): return f'<ellipse cx="0" cy="0" rx="{rx}" ry="4.5" fill="#000" opacity=".12"/>'
def base(c, d, w=40):
    return f'<rect x="{-w/2}" y="-9" width="{w}" height="9" rx="4" fill="{c}"/><rect x="2" y="-9" width="{w/2-2}" height="9" rx="4" fill="{d}"/>'

def orr(x, y, s=1, look=0):
    c, d = "#CFC6B6", "#B3A893"
    b = (base(c, d, 46) + f'<path d="M-17 -9 L-15 -52 L15 -52 L17 -9Z" fill="{c}"/><path d="M4 -52 L15 -52 L17 -9 L6 -9Z" fill="{d}"/>'
         f'<path d="M-20 -52 h9 v-8 h6 v8 h10 v-8 h6 v8 h9 v8 h-40Z" fill="{c}"/><path d="M5 -60 h6 v8 h9 v8 h-15Z" fill="{d}"/>'
         f'<path d="M-15 -30 h30 M-16 -20 h32" stroke="{d}" stroke-width="1.2" opacity=".7"/>'
         + face(0, -38, look, "stern", INK, True, "#7E7466")
         + f'<path d="M-6 -27 Q0 -24 6 -27 Q6 -21 0 -20 Q-6 -21 -6 -27Z" fill="#EFE9DD"/>'  # moustache
         f'<g transform="translate(-24,-24) rotate(-8)"><rect x="-6" y="-8" width="12" height="15" rx="1.5" fill="#7A5232"/><rect x="-4.5" y="-6.5" width="9" height="12" fill="{PAPER}"/><path d="M-3 -3h6M-3 0h6M-3 3h4" stroke="{INK2}" stroke-width=".8"/></g>')
    return f'<g transform="translate({x},{y}) scale({s})">{shadow(26)}{bob(b,1.2,3.1)}</g>'

def ada(x, y, s=1, look=0):
    c, d = "#F1E3C6", "#DCC9A3"
    flame = (f'<g transform="translate(26,-86)"><rect x="-6" y="-2" width="12" height="13" rx="2" fill="#3C4A44"/><rect x="-4" y="0" width="8" height="9" fill="#FFE2A0"/>'
             f'<ellipse cx="0" cy="5" rx="2.4" ry="3.4" fill="{OCHRE}"><animate attributeName="ry" values="3.4;2.6;3.6;3.4" dur="1.3s" repeatCount="indefinite"/></ellipse>'
             f'<circle cx="0" cy="4" r="16" fill="#FFE3A8" opacity=".35"><animate attributeName="r" values="14;18;14" dur="2.2s" repeatCount="indefinite"/></circle>'
             f'<path d="M-7 -2 L0 -8 L7 -2Z" fill="#3C4A44"/></g>')
    b = (base(c, d, 40) + f'<path d="M-9 -9 Q-7 -24 -8 -32 L8 -32 Q7 -24 9 -9Z" fill="{c}"/><rect x="-14" y="-37" width="28" height="7" rx="3.5" fill="{c}"/>'
         f'<path d="M0 -80 C17 -68 19 -50 12 -37 L-12 -37 C-19 -50 -17 -68 0 -80Z" fill="{c}"/><path d="M0 -80 C17 -68 19 -50 12 -37 L5 -37 C10 -50 10 -66 0 -80Z" fill="{d}"/>'
         f'<circle cx="0" cy="-84" r="4.5" fill="{OCHRE}"/><path d="M6 -66 L-4 -54" stroke="{d}" stroke-width="2.4" stroke-linecap="round"/>'
         + face(0, -50, look) +
         f'<path d="M-14 -37 Q0 -31 14 -37 L14 -33 Q0 -27 -14 -33Z" fill="#5A7FA6"/>'
         f'<rect x="23" y="-74" width="3" height="74" rx="1.5" fill="#6B4A2E"/>' + flame)
    return f'<g transform="translate({x},{y}) scale({s})">{shadow(22)}{bob(b,1.4,2.8,.4)}</g>'

def fen(x, y, s=1, look=0):
    c, d = "#E7D7BA", "#CDB993"
    b = (base(c, d, 44) + f'<path d="M-14 -9 C-15 -22 -6 -30 0 -36 C-6 -34 -14 -32 -18 -37 C-22 -42 -19 -48 -12 -53 C-7 -57 -4 -64 -2 -71 L2 -77 L6 -70 C20 -68 27 -54 26 -35 L23 -9Z" fill="{c}"/>'
         f'<path d="M10 -68 C22 -62 27 -50 26 -35 L23 -9 L12 -9 C16 -30 18 -52 10 -68Z" fill="{d}"/>'
         f'<ellipse cx="-1" cy="-56" rx="2" ry="2.4" fill="{INK}"/><path d="M-12 -44 L-17 -43" stroke="{INK}" stroke-width="1.5" stroke-linecap="round"/>'
         f'<ellipse cx="-5" cy="-50" rx="2.4" ry="1.4" fill="#F0B3A0" opacity=".75"/>'
         f'<path d="M-16 -74 Q3 -90 26 -74 Q6 -79 -16 -74Z" fill="#B88B4A"/><path d="M-6 -77 Q4 -92 14 -78Z" fill="#C99C55"/>'  # straw hat
         f'<rect x="-26" y="-92" width="3" height="92" rx="1.5" fill="#6B4A2E" transform="rotate(4 -25 0)"/>'
         f'<path d="M-6 -30 Q6 -26 18 -30 L18 -24 Q6 -20 -6 -24Z" fill="{TEAL}"/>')
    return f'<g transform="translate({x},{y}) scale({s})">{shadow(24)}{bob(b,1.1,3.4,.2)}</g>'

def bell(x, y, s=1, look=0):
    c, d = "#F6EBDD", "#E0CFB9"
    stripes = f'<path d="M-11 -46 L11 -46 L12 -38 L-12 -38Z M-13 -28 L13 -28 L14 -20 L-14 -20Z" fill="{SCARF}"/>'
    b = (base(c, d, 42) + f'<path d="M-15 -9 L-11 -50 L11 -50 L15 -9Z" fill="{c}"/>{stripes}<path d="M4 -50 L11 -50 L15 -9 L7 -9Z" fill="#000" opacity=".07"/>'
         f'<rect x="-15" y="-56" width="30" height="7" rx="3" fill="{c}"/>'
         f'<circle cx="0" cy="-68" r="12" fill="{c}"/><path d="M-14 -76 L-9 -84 L-4 -78 L0 -87 L4 -78 L9 -84 L14 -76 L10 -71 L-10 -71Z" fill="{GOLD}"/>'
         + face(0, -68, look) +
         f'<g transform="translate(17,-42) rotate(-25)"><rect x="0" y="-3" width="20" height="6" rx="2" fill="#B07F3B"/><rect x="14" y="-4" width="8" height="8" rx="2" fill="#9C6C2E"/></g>')
    return f'<g transform="translate({x},{y}) scale({s})">{shadow(22)}{bob(b,1.3,3,.7)}</g>'

def kit(x, y, s=1, look=0):
    c, d = "#EADCC4", "#D2C09F"
    keys = (f'<g transform="translate(-20,-24)"><circle r="6" fill="none" stroke="{GOLD}" stroke-width="2"/>'
            f'<g><path d="M0 6 v10 h4 M0 12 h3" stroke="{GOLD}" stroke-width="2" fill="none"/><animateTransform attributeName="transform" type="rotate" values="-8;8;-8" dur="1.8s" repeatCount="indefinite"/></g></g>')
    b = (base(c, d, 38) + f'<path d="M-11 -9 Q-7 -22 -8 -30 L8 -30 Q7 -22 11 -9Z" fill="{c}"/><rect x="-13" y="-35" width="26" height="7" rx="3.5" fill="{c}"/>'
         f'<path d="M-12 -35 C-18 -44 -12 -56 0 -53 C12 -56 18 -44 12 -35Z" fill="{c}"/><circle cx="0" cy="-48" r="11" fill="{c}"/>'
         f'<rect x="-2" y="-70" width="4" height="13" rx="1.5" fill="{OCHRE}"/><rect x="-6" y="-66" width="12" height="4" rx="1.5" fill="{OCHRE}"/>'
         f'<path d="M-11 -52 Q0 -64 11 -52 Q0 -57 -11 -52Z" fill="#4D3A62"/>'  # beanie
         + face(0, -46, look) + keys)
    return f'<g transform="translate({x},{y}) scale({s})">{shadow(20)}{bob(b,1.2,2.5,1.1)}</g>'

def guest(x, y, s=1, look=0):
    b = (f'<path d="M-20 0 Q-18 -40 -10 -64 Q0 -84 10 -64 Q18 -40 20 0Z" fill="#2C3368"/><path d="M4 -78 Q18 -40 20 0 L8 0 Q12 -40 4 -78Z" fill="#1C2046"/>'
         f'<ellipse cx="0" cy="-56" rx="9" ry="10" fill="#141733"/>'
         f'<circle cx="{-3.5+look}" cy="-56" r="1.8" fill="{SEAFOAM}"><animate attributeName="opacity" values="1;.4;1" dur="3.6s" repeatCount="indefinite"/></circle>'
         f'<circle cx="{3.5+look}" cy="-56" r="1.8" fill="{SEAFOAM}"><animate attributeName="opacity" values="1;.4;1" dur="3.6s" repeatCount="indefinite"/></circle>'
         f'<path d="M-2 -26 l2 -5 l2 5 l5 0 l-4 3 l2 5 l-5 -3 l-5 3 l2 -5 l-4 -3Z" fill="{AMBER}" opacity=".9"/>')
    sparkles = "".join(f'<circle cx="{px}" cy="{py}" r="1.3" fill="{SEAFOAM}"><animate attributeName="opacity" values="0;1;0" dur="{dd}s" begin="{bb}s" repeatCount="indefinite"/></circle>' for px,py,dd,bb in [(-24,-60,2.4,0),(22,-70,3,.6),(26,-30,2.6,1.2),(-26,-24,3.2,.3)])
    return f'<g transform="translate({x},{y}) scale({s})">{shadow(20)}{bob(b+sparkles,2,4)}</g>'

def pip(x, y, s=1, look=0):
    b = (f'<path d="M-14 -16 Q-16 -34 2 -36 Q16 -36 16 -22 Q16 -8 0 -6 Q-10 -6 -14 -16Z" fill="#2E3438"/>'
         f'<path d="M-14 -16 L-28 -10 L-24 -18Z" fill="#2E3438"/>'
         f'<g><path d="M-4 -24 Q2 -12 12 -18 Q6 -26 -4 -24Z" fill="#40494E"/><animateTransform attributeName="transform" type="rotate" values="0 -2 -22;-14 -2 -22;0 -2 -22" dur="3.5s" repeatCount="indefinite"/></g>'
         f'<circle cx="8" cy="-28" r="3" fill="#fff"/><circle cx="{8.8+look}" cy="-28" r="1.6" fill="{INK}"/>'
         f'<path d="M15 -27 L23 -25 L15 -22Z" fill="{OCHRE}"/>'
         f'<path d="M-2 -6 v6 M4 -6 v6" stroke="{OCHRE}" stroke-width="1.6" stroke-linecap="round"/>'
         f'<g transform="translate(20,-20) rotate(14)"><rect x="-4" y="-3" width="9" height="6" rx="1" fill="#fff" stroke="{STONED}" stroke-width=".6"/><path d="M-4 -3 L.5 1 L5 -3" fill="none" stroke="{STONED}" stroke-width=".6"/></g>')
    hop = f'<g>{b}<animateTransform attributeName="transform" type="translate" values="0 0;0 0;0 -5;0 0;0 0" keyTimes="0;.7;.8;.9;1" dur="3s" repeatCount="indefinite"/></g>'
    return f'<g transform="translate({x},{y}) scale({s})"><ellipse rx="14" ry="3" fill="#000" opacity=".12"/>{hop}</g>'

def scarf_at(y, w=13, tail=True):
    t = (f'<path d="M{-w+3} {y+3} Q{-w-7} {y+7} {-w-12} {y+15} L{-w-6} {y+17} Q{-w-2} {y+10} {-w+6} {y+7}Z" fill="{SCARF}">'
         f'<animateTransform attributeName="transform" type="rotate" values="0 {-w+4} {y+4};-9 {-w+4} {y+4};3 {-w+4} {y+4};0 {-w+4} {y+4}" dur="2.8s" repeatCount="indefinite"/></path>') if tail else ""
    return t + f'<path d="M{-w} {y} Q0 {y+6} {w} {y} L{w} {y+6} Q0 {y+12} {-w} {y+6}Z" fill="{SCARF}"/><path d="M{w-8} {y+3} Q{w-3} {y+3} {w} {y} L{w} {y+6} Q{w-4} {y+8} {w-8} {y+9}Z" fill="{SCARFD}"/>'

def promoted(kind, x, y, s=1):
    c, d = IVORY, IVORYD
    if kind == "N":
        b = (base(c, d, 44) + f'<path d="M-14 -9 C-15 -22 -6 -30 0 -36 C-6 -34 -14 -32 -18 -37 C-22 -42 -19 -48 -12 -53 C-7 -57 -4 -64 -2 -71 L2 -77 L6 -70 C20 -68 27 -54 26 -35 L23 -9Z" fill="{c}"/>'
             f'<path d="M10 -68 C22 -62 27 -50 26 -35 L23 -9 L12 -9 C16 -30 18 -52 10 -68Z" fill="{d}"/>'
             f'<ellipse cx="-1" cy="-56" rx="2" ry="2.4" fill="{INK}"/><path d="M-12 -44 L-17 -43" stroke="{INK}" stroke-width="1.5" stroke-linecap="round"/><ellipse cx="-5" cy="-50" rx="2.4" ry="1.4" fill="#F0B3A0" opacity=".75"/>'
             + f'<g transform="translate(6,-2)">{scarf_at(-32, 15)}</g>')
    elif kind == "B":
        b = (base(c, d, 40) + f'<path d="M-9 -9 Q-7 -24 -8 -32 L8 -32 Q7 -24 9 -9Z" fill="{c}"/><rect x="-14" y="-37" width="28" height="7" rx="3.5" fill="{c}"/>'
             f'<path d="M0 -80 C17 -68 19 -50 12 -37 L-12 -37 C-19 -50 -17 -68 0 -80Z" fill="{c}"/><path d="M0 -80 C17 -68 19 -50 12 -37 L5 -37 C10 -50 10 -66 0 -80Z" fill="{d}"/>'
             f'<circle cx="0" cy="-84" r="4.5" fill="{c}"/><path d="M6 -66 L-4 -54" stroke="{d}" stroke-width="2.4" stroke-linecap="round"/>' + face(0, -50) + scarf_at(-38, 14))
    elif kind == "R":
        b = (base(c, d, 46) + f'<path d="M-17 -9 L-15 -52 L15 -52 L17 -9Z" fill="{c}"/><path d="M4 -52 L15 -52 L17 -9 L6 -9Z" fill="{d}"/>'
             f'<path d="M-20 -52 h9 v-8 h6 v8 h10 v-8 h6 v8 h9 v8 h-40Z" fill="{c}"/><path d="M5 -60 h6 v8 h9 v8 h-15Z" fill="{d}"/>' + face(0, -38) + scarf_at(-28, 17))
    else:
        b = (base(c, d, 42) + f'<path d="M-15 -9 L-11 -50 L11 -50 L15 -9Z" fill="{c}"/><path d="M4 -50 L11 -50 L15 -9 L7 -9Z" fill="{d}"/>'
             f'<rect x="-15" y="-56" width="30" height="7" rx="3" fill="{c}"/><circle cx="0" cy="-68" r="12" fill="{c}"/>'
             f'<path d="M-14 -76 L-9 -84 L-4 -78 L0 -87 L4 -78 L9 -84 L14 -76 L10 -71 L-10 -71Z" fill="{GOLD}"/>' + face(0, -68) + scarf_at(-56, 15))
    return f'<g transform="translate({x},{y}) scale({s})">{shadow(24)}{bob(b,1.4,2.7)}</g>'
