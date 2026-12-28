import { defineCopy, useCopy } from "@/lib/locale";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/home/CrossingStrip", {
  ar: {
    label: "رحلة العطاء: من شطّ الفقد إلى شطّ العمران في ثلاث محطّات",
    from: "شطّ الفقد",
    to: "شطّ العمران",
    steps: ["ملفٌّ موثّق", "كفالةٌ شهرية", "تسليمٌ بمستند"],
  },
  en: {
    label: "The journey of a gift: from the shore of loss to the shore of thriving in three stops",
    from: "Shore of loss",
    to: "Shore of thriving",
    steps: ["A documented file", "Monthly sponsorship", "Delivery on record"],
  },
});

/** نقاط المحطّات على المنحنى (t = ربع، نصف، ثلاثة أرباع) بإحداثيات الـviewBox. */
const STOPS = [
  { x: 747, y: 80 },
  { x: 500, y: 49 },
  { x: 253, y: 70 },
];

/**
 * العبور مرسوماً: الاستعارة الحاكمة للهوية (شطّان ومضيق) كخطٍّ واحد يرسم نفسه مرّةً عند فتح
 * الصفحة، وعليه محطّات الرحلة الثلاث. الحركة من نظام motion.css وحده (mo-draw، mo-settle،
 * mo-rise): لا تكرار، وتقليل الحركة يرى الحالة الأخيرة. النصوص HTML لا SVG فتبقى بمقاس السلّم.
 * الرسم يبدأ من جهة بداية القراءة: يميناً في العربية، ويُعكس في الإنجليزية.
 */
export function CrossingStrip({ className, deep = false }: { className?: string; deep?: boolean }) {
  const c = useCopy(COPY);
  const ring = deep ? "var(--primary)" : "var(--background)";
  return (
    <figure
      data-home-crossing
      aria-label={c.label}
      className={cn("crossing-strip relative select-none", className)}
    >
      <div className="relative">
        <svg
          viewBox="0 0 1000 190"
          className="block h-auto w-full overflow-visible ltr:-scale-x-100"
          aria-hidden="true"
          focusable="false"
        >
          <defs>
            <linearGradient id="crossing-water" x1="1" x2="0" y1="0" y2="0">
              <stop offset="0" stopColor="var(--shore-need)" stopOpacity={deep ? 0.5 : 0.26} />
              <stop offset="0.5" stopColor="var(--bridge)" stopOpacity={deep ? 0.34 : 0.2} />
              <stop offset="1" stopColor="var(--shore-thrive)" stopOpacity={deep ? 0.6 : 0.3} />
            </linearGradient>
            <linearGradient id="crossing-fade" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#fff" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
            <mask id="crossing-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="1000" height="190">
              <rect x="0" y="20" width="1000" height="170" fill="url(#crossing-fade)" />
            </mask>
          </defs>
          {/* ما تحت الجسر: المضيق، بلون الشطّين يلتقيان، ويذوب نزولاً */}
          <path
            className="mo-settle"
            d="M970 165 C700 15 300 15 30 140 L30 190 L970 190 Z"
            fill="url(#crossing-water)"
            mask="url(#crossing-mask)"
            style={{ transformBox: "fill-box", transformOrigin: "50% 100%" }}
          />
          <path
            className="mo-draw"
            pathLength={1}
            d="M970 165 C700 15 300 15 30 140"
            fill="none"
            stroke={deep ? "var(--bridge-bright)" : "var(--bridge)"}
            strokeWidth={5}
            strokeLinecap="round"
            style={{ ["--mo-delay" as string]: "160ms" }}
          />
          <circle cx={970} cy={165} r={11} fill="var(--shore-need)" stroke={ring} strokeWidth={3} />
          <circle
            className="mo-settle"
            cx={30}
            cy={140}
            r={11}
            fill="var(--shore-thrive)"
            stroke={ring}
            strokeWidth={3}
            style={{ animationDelay: "760ms", transformBox: "fill-box", transformOrigin: "center" }}
          />
          {STOPS.map((p, i) => (
            <g
              key={p.x}
              className="mo-settle"
              style={{
                animationDelay: `${320 + i * 150}ms`,
                transformBox: "fill-box",
                transformOrigin: "center",
              }}
            >
              <circle
                cx={p.x}
                cy={p.y}
                r={17}
                fill={deep ? "var(--primary)" : "var(--card)"}
                stroke={deep ? "var(--bridge-bright)" : "var(--bridge)"}
                strokeWidth={4}
              />
              <circle
                cx={p.x}
                cy={p.y}
                r={6}
                fill={deep ? "var(--bridge-bright)" : "var(--primary)"}
              />
            </g>
          ))}
        </svg>
        {/* تسميات المحطّات تحت نقاطها مباشرةً: ربع، نصف، ثلاثة أرباع من جهة البداية */}
        <ol className="absolute inset-0 text-caption font-semibold sm:text-small">
          {c.steps.map((s, i) => (
            <li
              key={s}
              className="crossing-stop mo-rise absolute w-[24%] text-center leading-5 text-balance sm:w-[30%]"
              style={{
                insetInlineStart: `${25 * (i + 1)}%`,
                top: `${((STOPS[i]!.y + 30) / 190) * 100}%`,
                ["--i" as string]: i + 1,
                ["--mo-delay" as string]: "300ms",
              }}
            >
              <span className="numeral me-1 text-bridge-ink in-data-[tone=deep]:text-bridge-bright">
                {i + 1}
              </span>
              {s}
            </li>
          ))}
        </ol>
      </div>
      <div className="mt-7 flex items-center justify-between text-caption font-semibold sm:mt-2 sm:text-small">
        <span className="mo-rise" style={{ ["--i" as string]: 0 }}>
          {c.from}
        </span>
        <span className="mo-rise" style={{ ["--i" as string]: 5 }}>
          {c.to}
        </span>
      </div>
    </figure>
  );
}
