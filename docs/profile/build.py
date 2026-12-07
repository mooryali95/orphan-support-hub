import re, random, json, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import figures as FG
REPO = pathlib.Path(__file__).resolve().parents[2]
OUT = pathlib.Path(__file__).parent
src = (REPO / "src/components/brand/KahataynMark.tsx").read_text()
def grab(n): return re.search(r'const ' + n + r' =\s*"([^"]+)"', src).group(1)
DISC, RING, CRES = grab("DISC"), grab("RING"), grab("CRESCENT")
brand = json.loads((REPO / "src/config/brand.json").read_text())
OWNER = brand["owner"]
import os
LANG = os.environ.get("PROFILE_LANG", "ar")
FONTS = REPO / "src/assets/fonts"
WAMY = (REPO / "public/brand/wamy-logo.png").as_uri()

def mark(size, disc="#6B1F30", cres="#5E1A28", ring="#F8F2E9"):
    return (f'<svg class="mark" viewBox="-102 -102 220 204" style="height:{size}px" aria-hidden="true">'
            f'<path d="{DISC}" fill="{disc}"/><path d="{RING}" fill="{ring}" opacity=".9"/>'
            f'<path d="{CRES}" fill="{cres}"/></svg>')

# ---------- deckled edge polygons (deterministic) ----------
def deckle(seed, amp=0.9, n=34):
    r = random.Random(seed)
    j = lambda: r.uniform(0, amp)
    pts = []
    for i in range(n + 1): pts.append((i * 100 / n, j()))            # top
    for i in range(1, n + 1): pts.append((100 - j(), i * 100 / n))   # left side (x=100)
    for i in range(1, n + 1): pts.append((100 - i * 100 / n, 100 - j()))
    for i in range(1, n): pts.append((j(), 100 - i * 100 / n))
    return "polygon(" + ",".join(f"{x:.2f}% {y:.2f}%" for x, y in pts) + ")"

CH = {
    1: dict(name="من نحن", ord="الفصل الأول", c="#6B1F30", deep="#3D0F1B", tint="#F3E6E5"),
    2: dict(name="كيف نعمل", ord="الفصل الثاني", c="#7A5122", deep="#4E3315", tint="#F3E9D8"),
    3: dict(name="أين نعمل", ord="الفصل الثالث", c="#2E6B50", deep="#1C4433", tint="#E3EEE7"),
    4: dict(name="الثقة والحوكمة", ord="الفصل الرابع", c="#2F5C7A", deep="#1D3A4F", tint="#E2EBF1"),
}

# ---------- flat illustrations, objects only ----------
def ill(kind, c="#6B1F30", g="#C9A160", p="#F8F2E9", deep="#3D0F1B", size=160):
    body = {
    "house": f'''<path d="M30 92 100 36l70 56" fill="none" stroke="{deep}" stroke-width="10" stroke-linejoin="round" stroke-linecap="round"/>
      <rect x="46" y="88" width="108" height="78" rx="4" fill="{p}" stroke="{deep}" stroke-width="5"/>
      <path d="M86 166v-40a14 14 0 0 1 28 0v40z" fill="{c}"/>
      <rect x="58" y="104" width="20" height="20" rx="2" fill="{g}"/><rect x="122" y="104" width="20" height="20" rx="2" fill="{g}"/>
      <rect x="132" y="44" width="14" height="30" fill="{deep}"/>
      <path d="M22 168h156" stroke="{deep}" stroke-width="5" stroke-linecap="round"/>''',
    "book": f'''<path d="M100 60C78 46 50 44 26 50v100c24-6 52-4 74 10z" fill="{p}" stroke="{deep}" stroke-width="5" stroke-linejoin="round"/>
      <path d="M100 60c22-14 50-16 74-10v100c-24-6-52-4-74 10z" fill="{g}" stroke="{deep}" stroke-width="5" stroke-linejoin="round"/>
      <path d="M40 74c16-3 32-2 46 4M40 92c16-3 32-2 46 4M40 110c16-3 32-2 46 4" stroke="{c}" stroke-width="4" stroke-linecap="round" fill="none"/>
      <path d="M100 60v100" stroke="{deep}" stroke-width="5"/>
      <path d="M140 50v40l8-7 8 7V48" fill="{c}"/>''',
    "hands": f'''<path d="M100 92c-8-16-34-14-34 6 0 18 34 36 34 36s34-18 34-36c0-20-26-22-34-6z" fill="{c}"/>
      <path d="M18 120c18-4 34 4 46 16l26 20c6 5 4 14-4 14H50l-32-10z" fill="{g}" stroke="{deep}" stroke-width="5" stroke-linejoin="round"/>
      <path d="M182 120c-18-4-34 4-46 16l-26 20c-6 5-4 14 4 14h36l32-10z" fill="{p}" stroke="{deep}" stroke-width="5" stroke-linejoin="round"/>''',
    "envelope": f'''<rect x="24" y="52" width="152" height="104" rx="8" fill="{p}" stroke="{deep}" stroke-width="5"/>
      <path d="M28 58l72 56 72-56" fill="none" stroke="{deep}" stroke-width="5" stroke-linejoin="round"/>
      <path d="M28 152l52-44M172 152l-52-44" stroke="{deep}" stroke-width="4"/>
      <circle cx="100" cy="114" r="14" fill="{c}"/><path d="M93 114l5 5 9-10" stroke="{p}" stroke-width="4" fill="none" stroke-linecap="round"/>''',
    "map": f'''<path d="M24 52l48-16 56 16 48-16v116l-48 16-56-16-48 16z" fill="{p}" stroke="{deep}" stroke-width="5" stroke-linejoin="round"/>
      <path d="M72 36v116M128 52v116" stroke="{deep}" stroke-width="4"/>
      <path d="M40 120c14-10 26 6 40-4s22-22 40-10 26 4 40-6" stroke="{g}" stroke-width="5" fill="none" stroke-linecap="round" stroke-dasharray="2 9"/>
      <path d="M128 112c-16-20-24-30-24-42a24 24 0 0 1 48 0c0 12-8 22-24 42z" fill="{c}"/><circle cx="128" cy="70" r="9" fill="{p}"/>''',
    "shield": f'''<path d="M100 26l62 22v46c0 40-28 66-62 80-34-14-62-40-62-80V48z" fill="{p}" stroke="{deep}" stroke-width="5" stroke-linejoin="round"/>
      <path d="M100 42l46 16v36c0 30-20 50-46 62z" fill="{g}"/>
      <rect x="74" y="90" width="52" height="40" rx="5" fill="{c}"/><path d="M84 90V78a16 16 0 0 1 32 0v12" fill="none" stroke="{deep}" stroke-width="6"/>
      <circle cx="100" cy="108" r="5" fill="{p}"/><path d="M100 110v10" stroke="{p}" stroke-width="4"/>''',
    "ledger": f'''<rect x="40" y="28" width="120" height="148" rx="6" fill="{p}" stroke="{deep}" stroke-width="5"/>
      <rect x="40" y="28" width="120" height="26" rx="6" fill="{c}"/>
      <g stroke-linecap="round" stroke-width="5"><path d="M58 76h60M58 100h72M58 124h52M58 148h66" stroke="{deep}" opacity=".35"/></g>
      <circle cx="140" cy="76" r="6" fill="{g}"/><circle cx="140" cy="124" r="6" fill="{g}"/><circle cx="140" cy="148" r="6" fill="{c}"/>''',
    "globe": f'''<circle cx="100" cy="100" r="70" fill="{p}" stroke="{deep}" stroke-width="5"/>
      <path d="M58 64c14 6 20 0 30 8s-2 20 10 26 20-4 22 10-14 16-8 30M126 40c-6 12 6 18 18 16s18 12 22 22" fill="none" stroke="{g}" stroke-width="10" stroke-linecap="round"/>
      <ellipse cx="100" cy="100" rx="30" ry="70" fill="none" stroke="{deep}" stroke-width="3" opacity=".35"/>
      <path d="M30 100h140" stroke="{deep}" stroke-width="3" opacity=".35"/>
      <circle cx="132" cy="120" r="8" fill="{c}"/><circle cx="76" cy="82" r="8" fill="{c}"/>''',
    "coin": f'''<ellipse cx="100" cy="138" rx="56" ry="16" fill="{g}" stroke="{deep}" stroke-width="5"/>
      <path d="M44 138v-22c0 9 25 16 56 16s56-7 56-16v22" fill="{g}" stroke="{deep}" stroke-width="5"/>
      <ellipse cx="100" cy="116" rx="56" ry="16" fill="{p}" stroke="{deep}" stroke-width="5"/>
      <ellipse cx="100" cy="70" rx="40" ry="40" fill="{c}"/><path d="M100 50v40M86 60h22a8 8 0 0 1 0 16H92a8 8 0 0 0 0 16h22" stroke="{p}" stroke-width="5" fill="none" stroke-linecap="round" opacity="0"/>
      <circle cx="100" cy="70" r="26" fill="none" stroke="{p}" stroke-width="4"/>''',
    "box": f'''<path d="M100 40l64 28v68l-64 28-64-28V68z" fill="{g}" stroke="{deep}" stroke-width="5" stroke-linejoin="round"/>
      <path d="M36 68l64 28 64-28M100 96v68" fill="none" stroke="{deep}" stroke-width="5" stroke-linejoin="round"/>
      <path d="M100 96l64-28v68l-64 28z" fill="{p}" stroke="{deep}" stroke-width="5" stroke-linejoin="round"/>
      <path d="M68 54l64 28v22" fill="none" stroke="{c}" stroke-width="8"/>''',
    "steps": f'''<path d="M24 164h40v-36h36V92h36V56h40" fill="none" stroke="{deep}" stroke-width="6" stroke-linejoin="round"/>
      <rect x="24" y="128" width="40" height="36" fill="{p}"/><rect x="64" y="92" width="36" height="72" fill="{g}"/><rect x="100" y="56" width="36" height="108" fill="{c}"/>
      <circle cx="156" cy="40" r="12" fill="{g}"/>''',
    }[kind]
    return f'<svg class="ill" viewBox="0 0 200 200" style="width:{size}px;height:{size}px" aria-hidden="true">{body}</svg>'

def tile(kind, ch, size=56):
    k = CH[ch]
    return f'<span class="tile" style="background:{k["tint"]}">{ill(kind, c=k["c"], deep=k["deep"], size=size)}</span>'

# ---------- page chrome ----------
def tabs(active):
    out = []
    for i in (1, 2, 3, 4):
        k = CH[i]
        on = i == active
        st = f'background:{k["c"]};color:#F8F2E9' if on else f'background:{k["tint"]};color:{k["c"]}'
        out.append(f'<span class="tab{" on" if on else ""}" style="{st}">{k["name"]}</span>')
    return '<nav class="tabs">' + "".join(out) + "</nav>"

def lockup_small(on_dark=False):
    ink = "#F8F2E9" if on_dark else "#6B1F30"
    return (f'<span class="lock-s"><span class="plate"><img src="{WAMY}" alt="{OWNER["logoAlt"]}"></span>'
            f'<span class="hair"></span>{mark(20, disc=ink, cres=ink, ring=("#3D0F1B" if on_dark else "#F8F2E9"))}'
            f'<b style="color:{ink}">كهاتين</b></span>')

def footer(n, on_dark=False):
    return (f'<footer class="foot{" dark" if on_dark else ""}"><span class="pn">{n:02d}</span>'
            f'<span class="pub">كهاتين · الملف التعريفي</span><span class="sp"></span>{lockup_small(on_dark)}</footer>')

def page(body, n, ch=None, cls="", dark=False, chrome=True):
    t = tabs(ch) if chrome else ""
    f = footer(n, dark) if chrome else ""
    return f'<section class="page {cls}">{t}<div class="inner">{body}</div>{f}</section>'

def card(inner, seed, cls="", style=""):
    return f'<div class="dk {cls}" style="clip-path:{deckle(seed)};{style}">{inner}</div>'

def sticker(text, ch, seed, rot=-1.2, big=False):
    k = CH[ch]
    return (f'<span class="stk{" big" if big else ""}" style="transform:rotate({rot}deg)"><span class="stk-in" '
            f'style="clip-path:{deckle(seed, 2.2, 14)};background:{k["tint"]};color:{k["deep"]}">{text}</span></span>')

def head(kicker, title, ch, seed, lede=None):
    k = CH[ch]
    l = f'<p class="lede">{lede}</p>' if lede else ""
    return (f'<header class="ph"><p class="kick" style="color:{k["c"]}">{kicker}</p>'
            f'{sticker(title, ch, seed, big=True)}{l}</header>')

HADITH = "«أنا وكافلُ اليتيمِ في الجنّةِ هكذا»"
HSRC = "رواه البخاري (6005) عن سهل بن سعد رضي الله عنه"

pages = []

# 1 cover --------------------------------------------------------------------
pages.append(f'''<section class="page cover">
  <div class="cv-top">
    <span class="lock-l"><span class="plate big"><img src="{WAMY}" alt="{OWNER["logoAlt"]}"></span>
      <span class="hair tall"></span>{mark(56)}<span class="lk-t"><b>كهاتين</b><small>{brand["tagline"]}</small></span></span>
  </div>
  <div class="cv-field">
    <div class="cv-ill">{FG.cover(390)}</div>
    {card(f"""<p class="kick" style="color:#7A5122">الملف التعريفي · الإصدار الثاني</p>
      <h1 class="t-display">منصّة كهاتين<br>لكفالة الأيتام</h1>
      <p class="cv-own">{OWNER["lockup"]}</p>""", 11, "cv-card")}
    <div class="cv-h"><p class="hq">{HADITH}</p><p class="hs">{HSRC}</p></div>
  </div>
</section>''')

# 2 how to read ---------------------------------------------------------------
howrows = "".join(f'''<div class="how-row"><span class="how-n" style="background:{CH[i]["c"]}">{CH[i]["name"]}</span>
  <p><b>{CH[i]["ord"]}.</b> {d}</p></div>''' for i, d in [
    (1, "من نحن، ولماذا اخترنا اسم «كهاتين»، ورسالتنا ورؤيتنا."),
    (2, "التزاماتنا الأربعة، ومسار الكفالة في خمس خطوات، وأنواع العطاء الثلاثة."),
    (3, "دول التركيز الخمس، وشبكة مكاتب الندوة التي تعمل المنصّة ضمنها."),
    (4, "ما يراه الداعم في صفحته، والضوابط المبنيّة في تصميم المنصّة."),
])
pages.append(page(f'''{head("قبل أن تبدأ", "كيف تقرأ هذا الملف", 1, 21)}
<div class="how">
  <div class="how-col">
    <h3 class="t-h3">أربعة فصول بأربعة ألوان</h3>
    <p class="body">لكل فصلٍ لون، يظهر في الشريط أعلى الصفحة.<br>وتختم الملفَّ صفحتان عمليّتان: كيف تكفل، وأسئلة شائعة.</p>
    <div class="how-tabs">{tabs(2)}</div>
    {howrows}
  </div>
  <div class="how-col side">
    <div class="stamps"><span class="stamp">أرقامٌ حقيقية فقط</span><span class="stamp">رسومٌ لا صور أطفال</span></div>
    <div class="note">{tile("ledger", 4, 48)}<div><h4 class="t-title">بيانٌ قيد الاعتماد</h4><p class="small">ما يحمل وسم <span class="pend">قيد الاعتماد</span> ينتظر إقرار الندوة الرسمي، كعنوان المنصّة والبريد، ولا نضع مكانه بيانًا مؤقّتًا.</p></div></div>
  </div>
</div>
<div class="band">{ill('house',size=96)}{ill('book',size=96)}{ill('hands',size=96)}{ill('envelope',size=96)}{ill('map',size=96)}</div>
<p class="fig-cap">رسومٌ توضيحية، وليست صورًا لأطفالٍ حقيقيين</p>''', 2, None))

# 3 contents -------------------------------------------------------------------
def toc_block(ch, pg, items):
    k = CH[ch]
    its = "".join(f'<div class="ti">{tile(kd, ch, 44)}<span>{t}</span></div>' for kd, t in items)
    return card(f'''<div class="tb-h"><span class="tb-o" style="color:{k["c"]}">{k["ord"]}</span>
      <span class="tb-t">{k["name"]}</span><span class="tb-p" style="background:{k["c"]}">{pg:02d}</span></div>
      <div class="tb-i">{its}</div>''', 30 + ch, "tb", f"border-inline-start:6px solid {k['c']}")

pages.append(page(f'''{head("الفهرس", "المحتوى", 1, 31)}
<div class="toc">
{toc_block(1, 4, [("hands","من نحن ولماذا «كهاتين»"),("book","الرسالة والرؤية")])}
{toc_block(2, 6, [("shield","أربعة التزامات"),("steps","مسار الكفالة"),("box","ثلاثة أنواع للعطاء")])}
{toc_block(3, 10, [("globe","الأرقام"),("map","الدول")])}
{toc_block(4, 13, [("ledger","ما يراه الداعم"),("shield","الحوكمة"),("steps","اكفل في ثلاث خطوات"),("book","أسئلة شائعة")])}
</div>
<p class="toc-end">والصفحة الأخيرة للتواصل معنا · 18</p>''', 3, None))

# chapter openers --------------------------------------------------------------
def opener(ch, n, lede, kind):
    k = CH[ch]
    scene = {1: FG.reading, 2: FG.letter, 3: FG.together, 4: FG.certificate}[ch](600)
    return f'''<section class="page opener" style="background:{k["deep"]}">{tabs(ch)}
  <div class="op-ill">{scene}</div>
  {card(f"""<p class="op-k" style="color:{k["c"]}">{k["ord"]}</p><h1 class="t-display op-t" style="color:{k["deep"]}">{k["name"]}</h1>
    <p class="op-l">{lede}</p>""", 40 + ch, "op-card")}
  {footer(n, True)}</section>'''

pages.append(opener(1, 4, "منصّةٌ تملكها الندوة العالمية للشباب الإسلامي، لتكون الكفالة واضحةً من أوّلها إلى أثرها.", "house"))

# 5 who we are + mission/vision -------------------------------------------------
pages.append(page(f'''{head("من نحن", "منصّةٌ تملكها الندوة", 1, 51,
  "«كهاتين» منصّة رقمية لكفالة الأيتام ودعمهم، تملكها الندوة العالمية للشباب الإسلامي (WAMY). تنظّم العلاقة بين مكاتب الندوة وشركائها الميدانيين والداعمين والإدارة في مسارٍ واحد موثّق، فلا يصل ملفٌّ إلى الداعم قبل التحقّق منه واعتماده.")}
<div class="why">
  {card(f"""<p class="kick" style="color:#7A5122">لماذا «كهاتين»؟</p>
    <p class="hq dark">{HADITH}</p><p class="hs dark">{HSRC}</p>""", 52, "why-q")}
  <div class="why-t">
    <p class="body">أشار النبي صلى الله عليه وسلم بإصبعيه السبّابة والوسطى. ومن هاتين الإصبعين المتجاورتين جاءت علامة المنصّة: قرصٌ يعبره شقّان متوازيان، الكافل واليتيم جنبًا إلى جنب.</p>
    <p class="body">ولذلك شعارنا «{brand["tagline"]}»: الكفالة عندنا ليست مبلغًا يُدفع فحسب، بل رعايةٌ تبني الأهليّة وتُرى نتائجها.</p>
  </div>
</div>
<div class="mv">
  <div class="mv-b" style="border-color:#6B1F30">{tile("hands",1,52)}<div><p class="kick" style="color:#6B1F30">الرسالة</p>
    <p class="t-title">أن يكفل الداعم يتيمًا بملفٍّ موثّق، ويرى أثر عطائه بوضوح، دون أن تُمسّ خصوصية الطفل أو كرامته.</p></div></div>
  <div class="mv-b" style="border-color:#A88443">{tile("steps",2,52)}<div><p class="kick" style="color:#7A5122">الرؤية</p>
    <p class="t-title">رعايةٌ تبني الأهليّة: منظومةٌ يكون اليتيم في قلبها، وتُرى فيها الرعاية من الميدان إلى القرار.</p></div></div>
</div>
<p class="rights">{OWNER["rights"]}</p>''', 5, 1))

pages.append(opener(2, 6, "مسارٌ واحد موثّق، من الجهة الميدانية إلى الداعم، تحكمه أربعة التزامات.", "steps"))

# 7 commitments -------------------------------------------------------------------
com = [
  ("shield", "خصوصية الطفل من التصميم", "بيانات عامة تُعرض للجمهور، وبيانات حسّاسة تبقى محجوبة في سجلٍّ خاص. الصور والمواقع الخاصة لا تُفتح إلا لمن له صلاحية.", "بطاقة عامة بأعمدة مسموحة فقط، ورسائل الضيوف لا تحمل اسم طفل ولا صورته."),
  ("ledger", "ملفٌّ موثّق بمستويات تحقّق", "الندوة هي المصدر الأوّل للسجل، ومنصّة المكتب تتحقّق منه. يرى الداعم مستوى التحقّق وشهره، ولا يُقبل دعمٌ جديد لملفٍّ عليه تنبيه.", "ثلاثة مستويات تحقّق تعني التحقّق على المنصّة وفق قواعدها، لا تدقيقًا خارجيًا."),
  ("coin", "الدفع بعملة الداعم بلا تحويلٍ صامت", "تتبع طرق الدفع والعملة المعروضة بلد الداعم. وإن لم تتوفّر عملته، يُعرض المبلغ التقريبي مع عملة الخصم وتاريخ السعر.", "لا يُحوَّل المبلغ المتعهَّد به ولا عملته، والكفالة الشهرية تبقى بمبلغها دون موافقة جديدة."),
  ("book", "تقارير المكاتب وسجلّ الأثر", "تكتب المكاتب تقاريرها وتراجعها الإدارة قبل نشرها، ويجد الداعم كل عطاء في «سجلّ الأثر» ومعه رابط دليله.", "نشر التقرير بعد مراجعة الإدارة، وسجلّ زمني لكل صفٍّ فيه دليله الخاص."),
]
cards = "".join(card(f'''<div class="cm-h"><span class="cm-n">{i+1}</span>{tile(kd,2,52)}</div>
  <h3 class="t-h3">{t}</h3><p class="small">{d}</p><p class="mech"><b>الآلية:</b> {m}</p>''', 70+i, "cm") for i,(kd,t,d,m) in enumerate(com))
pages.append(page(f'''{head("التزاماتنا", "أربعة التزامات يمكن التحقّق منها", 2, 71,
  "لكل التزام آليةٌ تعمل داخل المنصّة نفسها، لا وعدٌ على الورق.")}
<div class="cms">{cards}</div>
<p class="foot-note">ويجمعها مبدأ الضبط بشخصين: التغييرات الحسّاسة، كنشر طرق الدفع ورفع التعليق واعتماد القوالب، يطلبها شخصٌ ويعتمدها آخر.</p>''', 7, 2))

# 8 steps ---------------------------------------------------------------------------
steps = [
  ("تسجيل الجهة الميدانية واعتمادها", "تراجع الإدارة بيانات تسجيل الجهة ووثائقها قبل السماح برفع الملفات."),
  ("إنشاء ملفّ اليتيم", "بيانات عامة تُعرض للجمهور، وبيانات حسّاسة تبقى محجوبة في سجلٍّ خاص."),
  ("مراجعة الإدارة", "اعتماد الملفّ أو رفضه مع سببٍ واضح، ثم نشره في الدليل العام."),
  ("اختيار الكافل والدفع", "كفالة شهرية أو دعمٌ لمرّة واحدة، بطرق دفعٍ تتبع بلد الداعم وعملته."),
  ("المتابعة والتقارير", "تقارير عن التعليم والصحة حين ترفعها الجهة وتعتمدها الإدارة، تصل إلى «أثري»."),
]
tints = ["#F3E9D8", "#EBDCC2", "#E2CDA8", "#D6BC8E", "#C9A160"]
st = "".join(f'''<div class="st" style="clip-path:{deckle(80+i,0.6,24)};background:{tints[i]};margin-inline-end:{(4-i)*18}mm">
  <span class="st-n">{i+1}</span><div><h3 class="t-title">{t}</h3><p class="small">{d}</p></div></div>''' for i,(t,d) in enumerate(steps))
pages.append(page(f'''{head("مسار الكفالة", "خمس خطوات، من الميدان إلى الداعم", 2, 81,
  "تنظّم المنصّة العلاقة بين أربعة أطراف: الجهة الميدانية، وولي الأمر، والكافل، والإدارة.")}
<div class="steps-wrap"><div class="sts">{st}</div><div class="st-ill">{ill("steps", c="#7A5122", g="#C9A160", deep="#4E3315", size=170)}</div></div>
<p class="foot-note">يستطيع الكافل إنهاء الكفالة متى شاء، فتنتهي بعد آخر شهرٍ مدفوع. ولا يتوقّف الدفع على إنشاء حساب: يدفع الضيف أولًا، ثم يربط دعمه بحسابه إن شاء.</p>''', 8, 2))

# 9 support kinds ---------------------------------------------------------------------
kinds = [
  ("house", 1, "كفالة مادية", "كفالةٌ شهرية ليتيمٍ محدّد بملفٍّ موثّق، تُتابَع بتقارير الجهة الميدانية بعد اعتمادها. وتكون دائمًا ليتيمٍ بعينه، ولو بلا حساب.", "ليتيمٍ محدّد · شهرية"),
  ("book", 2, "تأهيل", "دعمٌ لبرامج تأهيلٍ تبني أهليّة الأيتام، يُوجَّه إلى دولةٍ من دول شبكة الندوة.", "لبرامج تأهيل · في دولة يختارها الداعم"),
  ("box", 3, "عيني", "دعمٌ عيني يُوجَّه إلى دولةٍ من دول شبكة الندوة، ويظهر في السجلّ بعلامته ودليله.", "دعم عيني · في دولة يختارها الداعم"),
]
kc = "".join(card(f'''<div class="kd-ill" style="background:{CH[ch]["tint"]}">{ {"house": FG.k_learning, "book": FG.k_skill, "box": FG.k_parcel}[kd](190)}</div>
  <div class="kd-b"><h3 class="t-h2" style="color:{CH[ch]["c"]}">{t}</h3><p class="small">{d}</p><p class="chip" style="color:{CH[ch]["deep"]};background:{CH[ch]["tint"]}">{m}</p></div>''', 90+i, "kd") for i,(kd,ch,t,d,m) in enumerate(kinds))
pages.append(page(f'''{head("أنواع العطاء", "ثلاثة مسارات للعطاء", 2, 91,
  "يختار الداعم المسار الذي يناسبه، ويظهر كل مسار في «أثري» بعلامته وسجلّه، دون جمعٍ أو تحويل بين أنواعها.")}
<div class="kds">{kc}</div>''', 9, 2))

pages.append(opener(3, 10, "خمس دول في التركيز الحالي، ضمن شبكة مكاتب الندوة الأوسع.", "globe"))

# 11 numbers spread ------------------------------------------------------------------
segs = "".join(f'<i class="{"on" if i < 5 else ""}"></i>' for i in range(22))
pages.append(page(f'''{head("بالأرقام", "ما نعرفه بدقّة", 3, 111)}
<div class="nums">
  <div class="nb" style="clip-path:{deckle(112,0.5,26)};background:#2E6B50;width:100%">
    <span class="nn">22</span><div class="nc"><b>دولةً فيها مكتبٌ للندوة</b><span>مع المقرّ الرئيس في الرياض</span></div>{ill("globe", c="#C9A160", g="#EAD9B8", p="#2E6B50", deep="#F8F2E9", size=96)}</div>
  <div class="nb" style="clip-path:{deckle(113,0.5,26)};background:#A88443;width:78%">
    <span class="nn">5</span><div class="nc"><b>دول في التركيز الحالي</b><span>تعرضها المنصّة في وضعها الحقيقي</span></div>{ill("map", c="#6B1F30", g="#F8F2E9", p="#EAD9B8", deep="#4E3315", size=96)}</div>
  <div class="nb" style="clip-path:{deckle(114,0.5,26)};background:#6B1F30;width:58%">
    <span class="nn">3</span><div class="nc"><b>أنواع للعطاء</b><span>كفالة · تأهيل · عيني</span></div></div>
</div>
<div class="bar-wrap">
  <p class="kick" style="color:#2E6B50">دول التركيز من شبكة المكاتب</p>
  <div class="segbar">{segs}</div>
  <div class="bar-leg"><span><i class="on"></i>5 دول تركيز، وكلّها فيها مكتب للندوة</span><span><i></i>17 دولة أخرى فيها مكتب</span></div>
  <p class="src">العدد من سجلّ حضور الندوة في المنصّة، ويشمل المكاتب فقط دون الحضور الميداني.</p>
</div>''', 11, 3))

# 12 countries --------------------------------------------------------------------------
focus = [("سريلانكا","مكتبٌ للندوة"),("باكستان","ومعها كشمير"),("تايلاند","مكتبٌ للندوة"),("السودان","مكتبٌ للندوة"),("السنغال","مكتبٌ للندوة")]
fc = "".join(card(f'<span class="fc-n">{i+1}</span><h3 class="t-h3">{n}</h3><p class="small">{s}</p>', 120+i, "fc") for i,(n,s) in enumerate(focus))
offices = ["السعودية","تشاد","النيجر","السودان","كينيا","جيبوتي","السنغال","غينيا","موريتانيا","مصر","نيجيريا","قيرغيزستان","تايلاند","الكاميرون","مالي","إندونيسيا","بنغلاديش","البوسنة والهرسك","البرازيل","فلسطين","سريلانكا","باكستان"]
fset = {"سريلانكا","باكستان","تايلاند","السودان","السنغال"}
ol = "".join(f'<li class="{"f" if o in fset else ""}">{o}{" · المقرّ" if o=="السعودية" else ""}</li>' for o in offices)
pages.append(page(f'''{head("الدول", "خمس دول في التركيز الحالي", 3, 121,
  "تعرض المنصّة في وضعها الحقيقي دول التركيز وحدها، حيث تعمل مكاتب الندوة وشركاؤها الميدانيون.")}
<div class="fcs">{fc}</div>
<div class="net">
  <div class="net-h">{tile("map",3,52)}<div><h3 class="t-h3">ضمن شبكة الندوة الأوسع</h3><p class="small">الدول الاثنتان والعشرون التي فيها مكتبٌ للندوة، ودول التركيز مميّزة بلونها.</p></div></div>
  <ul class="ol">{ol}</ul>
</div>''', 12, 3))

pages.append(opener(4, 13, "ما يراه الداعم، والضوابط المبنيّة في تصميم المنصّة.", "shield"))

# 14 what the sponsor sees ------------------------------------------------------------------
rows = [("كفالة","#6B1F30","تقرير المكتب"),("تأهيل","#7A5122","الدليل"),("عيني","#2E6B50","الإيصال"),("كفالة","#6B1F30","الإيصال"),("تأهيل","#7A5122","الإيصال"),("كفالة","#6B1F30","تقرير المكتب")]
mock = "".join(f'<div class="mr"><span class="mk" style="color:{c};border-color:{c}">{k}</span><span class="ml"></span><span class="mp">{p} ←</span></div>' for k,c,p in rows)
pages.append(page(f'''{head("ما يراه الداعم", "«أثري»: كشفٌ واضح لكل ما قدّمت", 4, 141,
  "صفحةٌ واحدة يجد فيها الداعم عطاءه كلّه، مرتّبًا ومثبتًا، بلغةٍ هادئة لا تَعِد بأكثر ممّا حدث.")}
<div class="see">
  <div class="see-l">
    <div class="sf">{tile("ledger",4,44)}<div><h3 class="t-title">سجلّ الأثر</h3><p class="small">سجلٌّ زمني واحد لكل عطاء، لكل صفٍّ فيه علامة نوعه بأيقونةٍ ونص.</p></div></div>
    <div class="sf">{tile("book",4,44)}<div><h3 class="t-title">رابط دليلٍ لكل صف</h3><p class="small">يحتفظ كل صفٍّ برابط دليله: تقرير المكتب المنشور أو الإيصال.</p></div></div>
    <div class="sf">{tile("coin",4,44)}<div><h3 class="t-title">إيصالات بالعملتين</h3><p class="small">يُظهر الإيصال المبلغ بعملة الدفع، ومعه ما رآه الداعم عند الدفع من سعرٍ وتاريخ، دون تغيير أيّ مبلغ.</p></div></div>
    <div class="sf">{tile("box",4,44)}<div><h3 class="t-title">لا جمع بين الأنواع</h3><p class="small">يسمّي الملخّص أنواع العطاء، ولا يجمعها أو يحوّلها في رقمٍ واحد.</p></div></div>
  </div>
  {card(f"""<p class="cap">رسمٌ توضيحي بلا بيانات</p><h3 class="t-h3">أثري</h3>
    <div class="chips"><span class="on">الكل</span><span>كفالة</span><span>تأهيل</span><span>عيني</span></div>
    <p class="kick" style="color:#2F5C7A">سجلّ الأثر</p>{mock}""", 142, "mock")}
</div>
<p class="foot-note">ومن يدعم دون حساب يرى المبلغ والمكان والإيصال، ولا يرى بيانات طفل. وإن ربط دعمه بحسابه لاحقًا، تبعته الكفالة وتقاريرها وفق صلاحيته.</p>''', 14, 4))

# 15 governance -------------------------------------------------------------------------------
gov = [
  ("hands","اعتمادٌ من مسؤولَين","نشر طرق الدفع، ورفع تعليق الدفع أو البريد، واعتماد القوالب والحملات، ودمج جهات الاتصال: يطلبها مسؤول ويعتمدها مسؤولٌ غيره."),
  ("shield","ضابط حماية الطفل","بلاغات الحماية في مسارٍ مقيّد لا يراه إلا مسؤولٌ يُمنح هذا الدور من مسؤولٍ آخر بسببٍ مكتوب. تبقى عاجلة بمهلة استجابة أولى مدّتها ساعة، ولا تُغلق إلا بعد تسجيل التصعيد."),
  ("map","فريق الدولة لا يرى إلا دولته","يصل فريق كل دولة إلى بياناتها فقط، والتغيير الحرج يعتمده غير من رفعه. وتُطلب المصادقة الثنائية للاعتماد."),
  ("ledger","سجلّات تدقيقٍ لا تقبل إلا الإضافة","تُسجَّل الإجراءات الحسّاسة في سجلّات لا تُعدَّل ولا تُحذف: إعدادات الدفع، والتعليق، والحماية، والاسترداد."),
]
gc = "".join(card(f'<div class="g-h">{tile(kd,4,48)}<h3 class="t-h3">{t}</h3></div><p class="small">{d}</p>', 150+i, "gv") for i,(kd,t,d) in enumerate(gov))
pages.append(page(f'''{head("الحوكمة والأمان", "ضوابط مبنيّة في تصميم المنصّة", 4, 151,
  "نصف هنا كيف صُمّمت المنصّة، لا شهادةً من جهةٍ خارجية؛ فهذه ضوابط تعمل داخل النظام نفسه.")}
<div class="gvs">{gc}</div>
<div class="gv-scene">{FG.governance(270)}<p class="small">اثنان يراجعان سجلًّا واحدًا: لا يُعتمد تغييرٌ حسّاس بيد من طلبه.</p></div>
<div class="env">{ill("envelope", c="#2F5C7A", deep="#1D3A4F", size=84)}<p class="body">التواصل مع الداعمين يمرّ ببوّابة موافقةٍ واحدة تحترم طلبات الإيقاف، ونصوص الحملات تُفحص لتجنّب الاستعجال والإلحاح والتأنيب.</p></div>''', 15, 4))


# 16 three steps ---------------------------------------------------------------
three = [
  ("hands", "اختر طفلًا", "تصفّح دليل الأيتام في دول التركيز، واختر طفلًا بعينه. ملفّه من سجلّ الندوة، راجعته الإدارة قبل نشره، ودرجة التحقّق وشهرها ظاهرةٌ عليه."),
  ("coin", "ادفع بعملة بلدك، بحسابٍ أو دونه", "تتبع طرق الدفع والعملة بلدك أنت. وإن لم تتوفّر عملتك ترى المبلغ التقريبي مع عملة الخصم وتاريخ السعر. ولا تحتاج حسابًا لتبدأ، وتحفظ كفالتك في حسابك لاحقًا بالبريد نفسه."),
  ("envelope", "تابع كل شهر", "يصلك إيصالٌ لكل دفعة شهرية، وتقارير الجهة الميدانية عن التعليم والصحة بعد اعتماد الإدارة، مجموعةً في «أثري» ومع كل صفٍّ رابط دليله."),
]
tc = "".join(card(f"""<span class="tr-n">{i+1}</span><div class="tr-ill">{ill(kd, c="#2F5C7A", g="#C9A160", deep="#1D3A4F", size=104)}</div>
  <div><h3 class="t-h2" style="color:#1D3A4F">{t}</h3><p class="body">{d}</p></div>""", 160+i, "tr") for i,(kd,t,d) in enumerate(three))
pages.append(page(f"""{head("ابدأ الآن", "اكفل في ثلاث خطوات", 4, 161,
  "من الاختيار إلى أوّل إيصال في دقائق، ومن غير أن يُشترط عليك حساب.")}
<div class="trs">{tc}</div>
<div class="qr-row">
  <div class="qr-ph"><span>QR</span><b>يُضاف عند الإطلاق</b></div>
  <div><p class="kick" style="color:#2F5C7A">رابط دليل الأيتام</p>
    <p class="t-h3"><span class="pend">يُضاف عند الإطلاق</span></p>
    <p class="small">يُطبع هنا رمز QR ورابطٌ قصير إلى دليل الأيتام حين يُعتمد عنوان المنصّة الرسمي.</p></div>
</div>""", 16, 4))

# 17 FAQ ------------------------------------------------------------------------
# The published monthly amount is written only when given at build time, copied from the
# admin's published amount (public_sponsorship_amount), e.g. PROFILE_SPONSORSHIP_AMOUNT="40 USD".
# Without it the honest wording stays: the amount is announced on each child's page.
def amount_note():
    v = os.environ.get("PROFILE_SPONSORSHIP_AMOUNT", "").strip()
    m = re.fullmatch(r"(\d{1,6})\s+([A-Z]{3})", v)
    if v and not m: sys.exit("PROFILE_SPONSORSHIP_AMOUNT must look like '40 USD'")
    if not m:
        return "مبلغ الكفالة يُعلن في صفحة كل طفلٍ بعملة بلدك، ويُكتب هنا بعد اعتماد المبالغ."
    amt, cur = m.group(1), m.group(2)
    if LANG == "en":
        return f"The approved monthly sponsorship amount is {amt} {cur} per child; each child’s page shows it in your country’s currency where one is published."
    return f"مبلغ الكفالة الشهرية المعتمد للطفل {amt} {cur}، وتعرضه صفحة كل طفلٍ بعملة بلدك حيث نُشر بها."
faq = [
  ("هل الطفل حقيقي؟", "نعم. الملفّ يأتي من سجلّ الندوة، وتتحقّق منه منصّة المكتب، وتراجعه الإدارة قبل نشره. ترى مستوى التحقّق وشهره، ولا يُقبل دعمٌ جديد لملفٍّ عليه تنبيه. وكل مثالٍ للتجربة يحمل وسم «عيّنة»."),
  ("كيف يصل المال؟", "تدفع على صفحة مزوّد الدفع، ويُسجَّل كل دفعٍ بإيصالٍ برقمه. وتصل تقارير الجهة الميدانية بعد اعتماد الإدارة إلى «أثري»، ولكل صفٍّ رابط دليله."),
  ("بأيّ عملة أدفع؟", "بعملة بلدك حين يتوفّر لها مسار دفع. وإلا ترى المبلغ التقريبي بعلامة ≈ مع عملة الخصم وتاريخ السعر. لا يتغيّر مبلغك ولا عملته دون علمك، وتبقى الكفالة الشهرية بمبلغها الأوّل."),
  ("كيف ألغي؟", "متى شئت، فتنتهي الكفالة بعد آخر شهرٍ مدفوع. ويستطيع من كفل دون حساب أن يلغي كفالته الشهرية دون حساب أيضًا."),
  ("ماذا يُعرف عنّي وعن الطفل؟", "لا تُعرض صور الأطفال ولا مواقعهم الخاصة إلا لمن له صلاحية، ولا تحمل الرسائل اسم طفلٍ ولا صورته. بريدك لا يظهر إلا مُقنَّعًا للفريق، ويمكنك إيقاف الرسائل غير الضرورية متى شئت."),
  ("ضيفًا أم بحساب؟", "تبدأ ضيفًا فترى المبلغ والمكان والإيصال، دون بيانات الطفل. وحين تحفظ كفالتك في حسابك برمزٍ يصل إلى بريد الدفع نفسه، تتبعك الكفالة وتقاريرها. وللكفالة الشهرية ضيفًا يُحجز لك الطفل، ولا تُخصم الدفعة الثانية قبل الحفظ في حساب."),
]
fq = "".join(f'<div class="fq"><h3 class="t-title">{q}</h3><p class="small">{a}</p></div>' for q,a in faq)
pages.append(page(f"""{head("قبل أن تكفل", "أسئلة شائعة", 4, 171)}
<div class="fqs">{fq}</div>
<p class="foot-note">{amount_note()}</p>""", 17, 4))

def contact(v, ltr=False):
    # Owner contact comes from brand.json only; empty shows the pending chip, never a made-up value.
    v = (v or "").strip()
    if not v: return '<span class="pend">قيد الاعتماد</span>'
    v = v.replace("&","&amp;").replace("<","&lt;")
    return f'<span class="ltr">{v}</span>' if ltr else v

# 18 contact ---------------------------------------------------------------------------------
pages.append(f'''<section class="page closing">
  <div class="cl-top">{ill("envelope", c="#6B1F30", g="#C9A160", p="#F8F2E9", deep="#CDAE76", size=150)}
    <p class="kick" style="color:#CDAE76">تواصل معنا</p><h1 class="t-display" style="color:#F8F2E9">نسعد بالتعرّف إليكم</h1>
    <p class="lede" style="color:#EAD9B8">للشراكات والاستفسارات، يمكن التواصل عبر نموذج التواصل في المنصّة.</p></div>
  {card(f"""<dl class="ct">
    <div><dt>عنوان المنصّة</dt><dd><span class="pend">قيد الاعتماد</span></dd></div>
    <div><dt>نموذج التواصل</dt><dd class="ltr">/contact</dd></div>
    <div><dt>البريد</dt><dd>{contact(OWNER["supportEmail"], ltr=True)}</dd></div>
    <div><dt>العنوان البريدي</dt><dd>{contact(OWNER["postalAddress"])}</dd></div></dl>""", 161, "ct-card")}
  <div class="cl-lock">
    <div class="letterhead"><span class="ln"></span><svg class="stroke-motif" viewBox="0 0 40 24" style="height:18px"><path d="M12 22 22 2M22 22 32 2" stroke="#CDAE76" stroke-width="4" stroke-linecap="round"/></svg><span class="ln"></span></div>
    <span class="lock-l"><span class="plate big"><img src="{WAMY}" alt="{OWNER["logoAlt"]}"></span><span class="hair tall"></span>{mark(52, disc="#F8F2E9", cres="#F8F2E9", ring="#3D0F1B")}<span class="lk-t"><b style="color:#F8F2E9">كهاتين</b><small style="color:#EAD9B8">{brand["tagline"]}</small></span></span>
    <p class="rights" style="color:#EAD9B8">{OWNER["rights"]}</p>
  </div>
  <footer class="foot dark"><span class="pn">18</span><span class="pub">كهاتين · الملف التعريفي</span></footer>
</section>''')

def face(w, f, rng):
    return f"@font-face{{font-family:Plex;font-weight:{w};src:url('{(FONTS/f).as_uri()}') format('woff2');unicode-range:{rng}}}"
AR = "U+0600-06FF,U+0750-077F,U+08A0-08FF,U+FB50-FDFF,U+FE70-FEFF,U+200C-200F,U+060C,U+061B,U+061F"
LAT = "U+0000-00FF,U+2000-206F,U+2190-21FF"
fonts = "".join(face(w, f"plex-{w}-ar.woff2", AR) + face(w, f"plex-{w}-lat.woff2", LAT) for w in (400, 600, 700))

css = (OUT / "style.css").read_text()
html = f'<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>كهاتين · الملف التعريفي</title><style>{fonts}{css}</style></head><body>{"".join(pages)}</body></html>'

# English edition (LANG=en): the same pages, every Arabic text node replaced from en.json.
# A node with no translation stops the build, so nothing ships half translated.
if LANG == "en":
    EN = json.loads((OUT / "en.json").read_text())
    AR_RE = re.compile("[\u0600-\u06FF]")
    missing = []
    def tr(t):
        k = t.strip()
        if not AR_RE.search(k): return t
        if k not in EN: missing.append(k); return t
        return t.replace(k, EN[k])
    html = re.sub(r">([^<>]+)<", lambda m: ">" + tr(m.group(1)) + "<", html)
    html = re.sub(r'(alt|title)="([^"]*)"', lambda m: f'{m.group(1)}="{tr(m.group(2))}"', html)
    if missing: sys.exit("untranslated: " + " | ".join(missing))
    html = html.replace('<html lang="ar" dir="rtl">', '<html lang="en" dir="ltr">', 1)
    html = html.replace("</style>", (OUT / "style.en.css").read_text() + "</style>", 1)
(OUT / "profile.html").write_text(html)
print("pages", len(pages), LANG)
