"""Faceless flat editorial figures. Palette strictly from style.css."""
INK, WINE, WINED, GOLD, GOLDI, GSOFT = "#22131A", "#6B1F30", "#3D0F1B", "#A88443", "#7A5122", "#EAD9B8"
IVORY, PAPER, LINE, MUTED, CREAM = "#F8F2E9", "#FCFAF8", "#E4D8D2", "#5E4E55", "#FFFDF9"
GREEN, GREEND, BLUE, BLUED, SAND = "#2E6B50", "#1C4433", "#2F5C7A", "#1D3A4F", "#CDAE76"
BROWN, DARK = "#4E3315", "#4A3A30"
GTINT, BTINT, WTINT, LGREEN, WARM = "#E3EEE7", "#E2EBF1", "#F3E6E5", "#D7E4DB", "#EFE7E2"
# skin tones (light to deep), all from the palette
SK = dict(a=GSOFT, b=SAND, c=GOLD, d=GOLDI, e=BROWN, f=DARK)

GEO = {  # hip, shoulder, head centre, head r, torso half width, limb width
    "child": dict(hip=42, sh=76, hc=88, r=11, tw=12, lw=7),
    "adult": dict(hip=62, sh=110, hc=124, r=12.5, tw=15, lw=8),
}

def _pl(pts):
    return "M" + " L".join(f"{x:g},{y:g}" for x, y in pts)

def person(x, y, *, kind="child", skin=SK["c"], top=WINE, bottom=INK, head="hair", hair=INK,
           scarf=None, long=False, legs="walk", arms=None, flip=False, s=1.0, extra="", shoe=INK):
    g = GEO[kind]
    hip, sh, hc, r, tw, lw = g["hip"], g["sh"], g["hc"], g["r"], g["tw"], g["lw"]
    out = []
    # legs
    if legs == "walk":
        L = [[(-4, -hip), (-10, -3)], [(4, -hip), (11, -3)]]
    elif legs == "stand":
        L = [[(-5, -hip), (-5, -3)], [(5, -hip), (5, -3)]]
    elif legs == "sit":  # seated on something at height hip*0.55
        k = hip * 0.52
        L = [[(-4, -k), (hip * 0.42, -k), (hip * 0.42, -3)], [(4, -k), (hip * 0.5, -k), (hip * 0.5, -3)]]
    else:
        L = legs
    lc = skin if long else bottom
    for pts in L:
        out.append(f'<path d="{_pl(pts)}" fill="none" stroke="{lc}" stroke-width="{lw}" stroke-linecap="round" stroke-linejoin="round"/>')
        fx, fy = pts[-1]
        out.append(f'<path d="M{fx-2:g},{fy+1:g}h{lw*0.9+2:g}" stroke="{shoe}" stroke-width="{lw*0.75:g}" stroke-linecap="round"/>')
    # torso
    top_y = -sh
    sitting = legs == "sit"
    hy = -(hip * 0.52) if sitting else -hip
    if long and not sitting:
        hem = -9 if kind == "adult" else -12
        flare = 8 if kind == "adult" else 6
        out.append(f'<path d="M{-tw},{top_y+10} Q{-tw},{top_y} {-tw+9},{top_y} H{tw-9} Q{tw},{top_y} {tw},{top_y+10} L{tw+flare},{hem} H{-tw-flare} Z" fill="{top}"/>')
    elif long and sitting:
        out.append(f'<path d="M{-tw},{top_y+10} Q{-tw},{top_y} {-tw+9},{top_y} H{tw-9} Q{tw},{top_y} {tw},{top_y+10} L{tw+2},{hy-2} L{hip*0.56},{hy-3} Q{hip*0.62},{hy+6} {hip*0.5},{hy+8} L{-tw},{hy+6} Z" fill="{top}"/>')
    else:
        out.append(f'<path d="M{-tw},{top_y+10} Q{-tw},{top_y} {-tw+9},{top_y} H{tw-9} Q{tw},{top_y} {tw},{top_y+10} L{tw+1},{hy+3} H{-tw-1} Z" fill="{top}"/>')
    # head
    if head == "scarf":
        sc = scarf or GOLD
        out.append(f'<path d="M{-r-2.5},{-hc+1} A{r+2.5},{r+2.5} 0 0 1 {r+2.5},{-hc+1} L{r+4},{top_y+9} Q0,{top_y+15} {-r-4},{top_y+9} Z" fill="{sc}"/>')
        out.append(f'<ellipse cx="1.5" cy="{-hc+0.5}" rx="{r*0.66:g}" ry="{r*0.82:g}" fill="{skin}"/>')
    else:
        out.append(f'<rect x="-3.5" y="{-hc+r-3}" width="7" height="{hc-r-sh+6}" fill="{skin}"/>')
        out.append(f'<circle cx="0" cy="{-hc}" r="{r}" fill="{skin}"/>')
        if head == "hair":
            out.append(f'<path d="M{-r-0.6},{-hc+2} A{r+0.6},{r+0.6} 0 0 1 {r+0.6},{-hc-1} C{r*0.4},{-hc-r*0.45} {-r*0.3},{-hc-r*0.2} {-r-0.6},{-hc+2} Z" fill="{hair}"/>')
        elif head == "cap":
            out.append(f'<path d="M{-r+0.5},{-hc-3} Q0,{-hc-r-6} {r-0.5},{-hc-3} Z" fill="{hair}"/>')
    # arms: list of point lists relative to body (y up negative)
    for pts in (arms or []):
        side = 1 if pts[0][0] > 0 else -1
        p0 = (side * (tw - 3), top_y + 7)
        P = [p0] + pts
        out.append(f'<path d="{_pl(P)}" fill="none" stroke="{top}" stroke-width="{lw}" stroke-linecap="round" stroke-linejoin="round"/>')
        hx, hy2 = P[-1]
        out.append(f'<circle cx="{hx:g}" cy="{hy2:g}" r="{lw*0.52:g}" fill="{skin}"/>')
    out.append(extra)
    sx = -s if flip else s
    return f'<g transform="translate({x},{y}) scale({sx:g},{s:g})">{"".join(out)}</g>'

def svg(vb, body, w, h=None, cls="fig"):
    vx, vy, vw, vh = vb if len(vb) == 4 else (0, 0) + tuple(vb)
    style = f"width:{w}px;height:{h or round(w*vh/vw)}px"
    return f'<svg class="{cls}" viewBox="{vx} {vy} {vw} {vh}" style="{style}" aria-hidden="true">{body}</svg>'

def ground(x1, x2, y, c):
    return f'<path d="M{x1},{y}H{x2}" stroke="{c}" stroke-width="3" stroke-linecap="round"/>'

def book(x, y, w=22, c=WINE, p=CREAM, rot=0):
    return (f'<g transform="translate({x},{y}) rotate({rot})"><path d="M0,0 L{-w/2},-3 V{-w*0.62} L0,{-w*0.62+3}Z" fill="{p}" stroke="{c}" stroke-width="2" stroke-linejoin="round"/>'
            f'<path d="M0,0 L{w/2},-3 V{-w*0.62} L0,{-w*0.62+3}Z" fill="{p}" stroke="{c}" stroke-width="2" stroke-linejoin="round"/></g>')

def envelope(x, y, w=22, c=WINE, p=CREAM, rot=0):
    h = w * 0.66
    return (f'<g transform="translate({x},{y}) rotate({rot})"><rect x="{-w/2}" y="{-h/2}" width="{w}" height="{h}" rx="2" fill="{p}" stroke="{c}" stroke-width="2"/>'
            f'<path d="M{-w/2+1},{-h/2+1} L0,{h*0.1} L{w/2-1},{-h/2+1}" fill="none" stroke="{c}" stroke-width="2" stroke-linejoin="round"/></g>')

def parcel(x, y, w=30, c=GOLDI, p=SAND, tape=GREEN):
    h = w * 0.78
    return (f'<g transform="translate({x},{y})"><rect x="{-w/2}" y="{-h}" width="{w}" height="{h}" rx="2" fill="{p}" stroke="{c}" stroke-width="2.2"/>'
            f'<path d="M0,{-h}V0" stroke="{tape}" stroke-width="4"/><path d="M{-w/2},{-h*0.62}H{w/2}" stroke="{c}" stroke-width="1.6"/></g>')

def backpack(c=GOLD, d=GOLDI):
    return f'<rect x="-21" y="-71" width="11" height="24" rx="4" fill="{c}"/><path d="M-12,-72 Q-6,-76 -2,-70" fill="none" stroke="{d}" stroke-width="2.4"/>'

# ------------------------------------------------------------------ scenes
def cover(w=330):
    """Caregiver and child walking to school, on dark wine."""
    b = []
    b.append(f'<path d="M20,214 Q170,196 330,206 L330,222 L20,222Z" fill="{WINED}"/>')
    # school, small, set back on the left
    b.append(f'<g transform="translate(58,0)"><path d="M-40,206V150L0,124L40,150V206Z" fill="{GSOFT}"/>'
             f'<path d="M-46,152 L0,120 L46,152" fill="none" stroke="{SAND}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>'
             f'<path d="M-10,206V180a10,10 0 0 1 20,0V206Z" fill="{WINE}"/>'
             f'<rect x="-30" y="160" width="13" height="13" rx="2" fill="{GOLD}"/><rect x="17" y="160" width="13" height="13" rx="2" fill="{GOLD}"/>'
             f'<circle cx="0" cy="145" r="6" fill="{IVORY}"/></g>')
    b.append(f'<path d="M110,208 Q200,204 318,210" fill="none" stroke="{GOLD}" stroke-width="3" stroke-linecap="round" stroke-dasharray="0 12"/>')
    # caregiver (walking left, so flipped)
    b.append(person(232, 210, kind="adult", skin=SK["d"], top=IVORY, head="scarf", scarf=SAND, long=True,
                    legs=[[(-4, -30), (-9, -3)], [(4, -30), (10, -3)]], shoe=GOLD,
                    arms=[[(16, -72), (27, -54)], [(-19, -92), (-20, -62)]], flip=True))
    # child, holding caregiver hand
    b.append(person(186, 210, kind="child", skin=SK["e"], top=GOLD, bottom=GSOFT, head="hair", hair=INK,
                    legs="walk", shoe=IVORY, arms=[[(20, -54), (21, -46)], [(-15, -58), (-16, -44)]], flip=True,
                    extra=backpack(c=WINE, d=WINE).replace("-21", "17").replace("M-12,-72 Q-6,-76 -2,-70", "M12,-72 Q6,-76 2,-70")))
    return svg((340, 230), "".join(b), w)

def _disc(c, cx=200, cy=150, r=136):
    return f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{c}"/>'

def reading(w=560, tint=WTINT, c=WINE, deep=WINED):
    b = [_disc(tint)]
    # shelf
    b.append(f'<g transform="translate(278,96)"><rect x="0" y="0" width="70" height="6" rx="2" fill="{deep}"/>'
             f'<rect x="6" y="-30" width="9" height="30" fill="{c}"/><rect x="16" y="-26" width="9" height="26" fill="{GOLD}"/><rect x="26" y="-32" width="9" height="32" fill="{GREEN}"/>'
             f'<path d="M40,0 L49,-28 L57,-26 L48,0Z" fill="{BLUE}"/></g>')
    # bench
    b.append(f'<rect x="128" y="226" width="150" height="9" rx="3" fill="{GOLDI}"/><path d="M140,235V262M266,235V262" stroke="{GOLDI}" stroke-width="7" stroke-linecap="round"/>')
    b.append(ground(70, 330, 264, deep))
    # child sitting reading (girl, scarf)
    b.append(person(170, 262, kind="child", s=1.6, skin=SK["c"], top=c, head="scarf", scarf=GSOFT, long=True, legs="sit",
                    shoe=deep, arms=[[(16, -50), (24, -55)], [(-6, -52), (20, -58)]],
                    extra=book(23, -52, w=26, c=deep, p=CREAM, rot=-12)))
    # smaller boy reading beside
    b.append(person(236, 262, kind="child", s=1.45, skin=SK["e"], top=GREEN, bottom=deep, head="cap", hair=CREAM, legs="sit",
                    shoe=deep, arms=[[(14, -48), (22, -54)], [(-6, -50), (18, -56)]], flip=False,
                    extra=book(21, -51, w=24, c=deep, p=GSOFT, rot=-14)))
    return svg((400, 290), "".join(b), w)

def letter(w=560, tint="#F3E9D8", c=GOLDI, deep=BROWN):
    b = [_disc(tint)]
    b.append(ground(70, 330, 264, deep))
    # adult man in thobe handing an envelope (on the right, facing left)
    b.append(person(258, 264, kind="adult", s=1.35, skin=SK["b"], top=IVORY, head="cap", hair=WINE, long=True, legs="stand",
                    shoe=deep, arms=[[(19, -92), (20, -62)], [(-26, -88), (-44, -84)]], flip=False))
    # child receiving, both hands up
    b.append(person(150, 264, kind="child", s=1.5, skin=SK["f"], top=GREEN, bottom=deep, head="hair", hair=INK, legs="stand",
                    shoe=deep, arms=[[(20, -66), (30, -72)], [(10, -60), (30, -64)]],
                    extra=envelope(40, -72, w=24, c=deep, p=CREAM, rot=-8)))
    # floating envelope/stamp detail kept quiet: small heart-free seal
    return svg((400, 290), "".join(b), w)

def together(w=600, tint=GTINT, c=GREEN, deep=GREEND):
    b = [_disc(tint, r=140)]
    b.append(ground(50, 350, 262, deep))
    kids = [  # x, skin, top, bottom, head, hair/scarf
        (98, SK["d"], BLUE, deep, "scarf", WINE),       # Senegal
        (158, SK["b"], WINE, deep, "cap", IVORY),       # Pakistan
        (218, SK["f"], GOLD, deep, "scarf", GREEN),     # Sudan
        (278, SK["a"], GREEN, GOLDI, "hair", INK),      # Thailand
        (334, SK["c"], SAND, deep, "scarf", BLUE),      # Sri Lanka
    ]
    for i, (x, sk, tp, bt, hd, hc) in enumerate(kids):
        tall = 1.5 if i % 2 == 0 else 1.42
        arms = [[(19, -50), (26, -42)], [(-19, -50), (-26, -42)]]
        if i == 0: arms = [[(19, -50), (26, -42)], [(-15, -58), (-16, -44)]]
        if i == len(kids) - 1: arms = [[(15, -58), (16, -44)], [(-19, -50), (-26, -42)]]
        b.append(person(x, 262, kind="child", s=tall, skin=sk, top=tp, bottom=bt, head=hd,
                        hair=hc if hd != "scarf" else INK, scarf=hc if hd == "scarf" else None,
                        long=(hd == "scarf"), legs="stand", shoe=deep, arms=arms))
    return svg((420, 290), "".join(b), w)

def certificate(w=560, tint=BTINT, c=BLUE, deep=BLUED):
    b = [_disc(tint)]
    b.append(ground(70, 330, 264, deep))
    # caregiver, hand on shoulder
    b.append(person(250, 264, kind="adult", s=1.35, skin=SK["c"], top=c, head="scarf", scarf=WINE, long=True, legs="stand",
                    shoe=deep, arms=[[(19, -92), (20, -62)], [(-24, -96), (-38, -90)]]))
    cert = (f'<g transform="translate(0,-54) rotate(-4)"><rect x="-26" y="-18" width="52" height="36" rx="2" fill="{CREAM}" stroke="{GOLD}" stroke-width="2.4"/>'
            f'<path d="M-16,-8H16M-16,0H10" stroke="{deep}" stroke-width="2.2" stroke-linecap="round"/>'
            f'<circle cx="12" cy="9" r="5" fill="{GOLD}"/><path d="M9,13 7,22M15,13 17,22" stroke="{GOLD}" stroke-width="2.4" stroke-linecap="round"/></g>')
    b.append(person(178, 264, kind="child", s=1.5, skin=SK["d"], top=GOLD, bottom=deep, head="hair", hair=INK, legs="stand",
                    shoe=deep, arms=[[(18, -62), (12, -54)], [(-18, -62), (-12, -54)]], extra=cert))
    return svg((400, 290), "".join(b), w)

# support kinds (square tiles)
def k_learning(size=150, c=WINE, deep=WINED):
    b = [f'<rect x="96" y="112" width="82" height="7" rx="2" fill="{GOLDI}"/><path d="M106,119V166M168,119V166" stroke="{GOLDI}" stroke-width="5" stroke-linecap="round"/>',
         f'<rect x="38" y="128" width="34" height="6" rx="2" fill="{GOLDI}"/><path d="M44,134V166M66,134V166" stroke="{GOLDI}" stroke-width="5" stroke-linecap="round"/>',
         ground(20, 184, 168, deep),
         person(58, 166, kind="child", s=1.2, skin=SK["e"], top=c, head="scarf", scarf=GSOFT, long=True, legs="sit", shoe=deep,
                arms=[[(22, -52), (40, -46)], [(24, -56), (44, -50)]]),
         book(120, 111, w=30, c=deep, p=CREAM),
         f'<rect x="146" y="98" width="22" height="13" rx="2" fill="{GREEN}"/><path d="M146,104H168" stroke="{CREAM}" stroke-width="2"/>']
    return svg((10, 50, 184, 128), "".join(b), size)

def k_skill(size=150, c=GOLDI, deep=BROWN):
    saw = f'<path d="M54,-80 L84,-74 L82,-68 L54,-71Z" fill="{LINE}" stroke="{deep}" stroke-width="1.6"/><rect x="44" y="-81" width="12" height="10" rx="3" fill="{WINE}"/>'
    b = [f'<rect x="92" y="114" width="92" height="9" rx="2" fill="{GOLDI}"/><path d="M100,123V166M176,123V166" stroke="{GOLDI}" stroke-width="5" stroke-linecap="round"/>',
         f'<rect x="104" y="104" width="70" height="10" rx="1" fill="{SAND}"/>',
         ground(16, 186, 168, deep),
         person(70, 166, kind="adult", s=0.9, skin=SK["b"], top=BLUE, bottom=deep, head="cap", hair=IVORY, legs="stand", shoe=deep,
                arms=[[(24, -84), (40, -72)], [(28, -92), (50, -76)]], extra=saw)]
    return svg((10, 50, 184, 128), "".join(b), size)

def k_parcel(size=150, c=GREEN, deep=GREEND):
    b = [ground(14, 188, 170, deep),
         person(132, 168, kind="adult", s=0.88, skin=SK["d"], top=WINE, head="scarf", scarf=GOLD, long=True, legs="stand", shoe=deep,
                arms=[[(-24, -90), (-36, -82)], [(-26, -84), (-38, -78)]], flip=False),
         person(160, 168, kind="child", s=0.8, skin=SK["d"], top=c, bottom=deep, head="hair", legs="stand", shoe=deep,
                arms=[[(15, -58), (16, -44)], [(-15, -58), (-16, -44)]]),
         parcel(92, 102, w=32),
         person(56, 168, kind="adult", s=0.88, skin=SK["a"], top=GREEN, head="cap", hair=CREAM, long=True, legs="stand", shoe=deep,
                arms=[[(24, -90), (32, -84)], [(26, -84), (34, -80)]])]
    return svg((10, 50, 184, 128), "".join(b), size)

def governance(w=300, c=BLUE, deep=BLUED):
    """Two staff reviewing one record together at a table."""
    b = [ground(10, 290, 150, deep),
         f'<rect x="96" y="96" width="108" height="8" rx="2" fill="{GOLDI}"/><path d="M106,104V148M194,104V148" stroke="{GOLDI}" stroke-width="5" stroke-linecap="round"/>',
         person(64, 148, kind="adult", s=0.95, skin=SK["e"], top=c, head="cap", hair=IVORY, long=True, legs="stand", shoe=deep,
                arms=[[(26, -90), (44, -54)], [(-19, -92), (-20, -62)]]),
         person(236, 148, kind="adult", s=0.95, skin=SK["b"], top=WINE, head="scarf", scarf=GSOFT, long=True, legs="stand", shoe=deep,
                arms=[[(-26, -90), (-44, -56)], [(19, -92), (20, -62)]]),
         f'<g transform="translate(150,94)"><rect x="-26" y="-6" width="52" height="7" rx="1" fill="{CREAM}" stroke="{deep}" stroke-width="1.6"/>'
         f'<path d="M-12,-3H4M8,-3H18" stroke="{deep}" stroke-width="1.6" stroke-linecap="round"/></g>',
]
    return svg((300, 160), "".join(b), w)
