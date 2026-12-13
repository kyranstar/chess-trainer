# Original chess piece set for Long Diagonal (100-unit box). Flat, two-tone.
BASE = '<rect x="22" y="79" width="56" height="12" rx="4"/>'
PC = {
'P': '<circle cx="50" cy="27" r="13"/><path d="M41 46 Q38 63 30 79 L70 79 Q62 63 59 46 Z"/><rect x="33" y="41" width="34" height="8" rx="4"/>' + BASE,
'R': '<path d="M32 79 L35 44 L65 44 L68 79 Z"/><rect x="29" y="37" width="42" height="8" rx="2.5"/><path d="M29 13 h10 v8 h6 v-8 h10 v8 h6 v-8 h10 v25 h-42 z"/>' + BASE,
'B': '<path d="M37 79 Q41 63 42 55 L58 55 Q59 63 63 79 Z"/><rect x="34" y="49" width="32" height="8" rx="4"/><path d="M50 15 C65 25 67 38 60 49 L40 49 C33 38 35 25 50 15 Z"/><circle cx="50" cy="11" r="5"/>',
'Q': '<path d="M35 79 Q42 63 41 52 L59 52 Q58 63 65 79 Z"/><rect x="32" y="46" width="36" height="8" rx="4"/><path d="M29 22 L37 46 L63 46 L71 22 L60 37 L56 17 L50 35 L44 17 L40 37 Z"/><circle cx="29" cy="20" r="4.5"/><circle cx="44" cy="15" r="4.5"/><circle cx="56" cy="15" r="4.5"/><circle cx="71" cy="20" r="4.5"/>',
'K': '<path d="M35 79 Q42 63 41 52 L59 52 Q58 63 65 79 Z"/><rect x="32" y="46" width="36" height="8" rx="4"/><path d="M35 47 C27 37 33 25 50 29 C67 25 73 37 65 47 Z"/><rect x="47" y="5" width="6" height="22" rx="2"/><rect x="40" y="11" width="20" height="6" rx="2"/>',
'N': '<path d="M31 79 C30 67 38 60 45 53 C38 55 31 57 26 52 C21 47 24 41 31 36 C36 32 40 25 42 18 L46 12 L50 19 C64 21 74 35 73 54 L70 79 Z"/><circle class="eye" cx="44" cy="31" r="2.6"/>',
}
for k in 'BQKN': PC[k] += BASE
DETAIL = {'B': '<path d="M53 26 L45 37" fill="none" stroke-width="3.5" stroke-linecap="round"/>',
          'N': '<path d="M34 45 L28 47" fill="none" stroke-width="3" stroke-linecap="round"/>'}
def piece(letter, x, y, s, white=True):
    L = letter.upper()
    fill, line = ("#FCF7EC", "#2B3A35") if white else ("#34423C", "#1C2622")
    eye = "#2B3A35" if white else "#FCF7EC"
    inner = PC[L].replace('class="eye"', f'fill="{eye}" stroke="none"')
    det = DETAIL.get(L, "").replace('fill="none"', f'fill="none" stroke="{eye}"')
    sc = s / 100
    return (f'<g transform="translate({x:.1f},{y:.1f}) scale({sc:.4f})" fill="{fill}" stroke="{line}" stroke-width="{3.6}" '
            f'stroke-linejoin="round">{inner}{det}</g>')
