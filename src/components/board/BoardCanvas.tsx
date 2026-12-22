import { useNavigate } from "@tanstack/react-router";
import {
  GraduationCap,
  HeartHandshake,
  Minus,
  Package,
  Plus,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";

import { BOARD_COPY } from "@/components/board/board.copy";
import { GIVING_TRACKS, type GivingTrack } from "@/config/giving-tracks";
import {
  between,
  clampCamera,
  fitRect,
  HOME,
  levelOf,
  moveMs,
  panBy,
  toScreen,
  toWorld,
  zoomAt,
  type Camera,
} from "@/lib/board/camera";
import { drawScene, type DrawText, type Palette } from "@/lib/board/draw";
import { buildGrid, hitTest } from "@/lib/board/hit";
import { layoutScene, type SceneNode } from "@/lib/board/layout";
import { bandOf, LENSES, parseColor, type Lens, type RGB } from "@/lib/board/lenses";
import { UNIT_OF, type BoardDoor, type BoardRegionId, type BoardTile } from "@/lib/board/model";
import { countryName } from "@/lib/countries";
import { useCopy, useLocale } from "@/lib/locale";
import { cn } from "@/lib/utils";

const ICON: Record<GivingTrack, LucideIcon> = {
  monthly: HeartHandshake,
  qualification: GraduationCap,
  in_kind: Package,
};
const STRIP: Record<GivingTrack, string> = {
  monthly: "bg-kind-monthly",
  qualification: "bg-kind-qualification",
  in_kind: "bg-kind-in-kind",
};

const OVERLAY_CAP = 200;
const PATTERNS_KEY = "kh-board-patterns";

const BTN =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-3 text-small font-bold hover:bg-secondary focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none";

function media(q: string) {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(q)
    : null;
}

/** reads the product palette from the page, or the system colours under forced colours */
function readPalette(el: HTMLElement, patterns: boolean): Palette {
  const probe = document.createElement("span");
  probe.style.display = "none";
  el.appendChild(probe);
  const forced = !!media("(forced-colors: active)")?.matches;
  const contrast = !!media("(prefers-contrast: more)")?.matches;
  const read = (v: string, under?: RGB) => {
    probe.style.color = "";
    probe.style.color = v;
    return parseColor(getComputedStyle(probe).color, under);
  };
  const card = read(forced ? "Canvas" : "var(--card)");
  const fg = read(forced ? "CanvasText" : "var(--foreground)", card);
  const kinds = Object.fromEntries(
    GIVING_TRACKS.map((k) => [k, forced ? fg : read(`var(--kind-${k.replace("_", "-")})`, card)]),
  ) as Record<GivingTrack, RGB>;
  const pal: Palette = {
    kinds,
    card,
    fg,
    muted: read(forced ? "CanvasText" : "var(--muted-foreground)", card),
    gold: read(forced ? "CanvasText" : "var(--gold-line)", card),
    forced,
    contrast,
    patterns,
  };
  probe.remove();
  return pal;
}

type Props = {
  doors: BoardDoor[];
  vertical: boolean;
  phone: boolean;
  height: number;
  lens: Lens;
  onLens: (lens: Lens) => void;
  names: Record<string, string>;
  sessions: number;
  tileHref: (tile: BoardTile) => string;
  /** tiles the personal sentence's amount covers (a 2px frame) */
  framed?: ReadonlySet<string>;
  /** where to land from the link (`link-state`): a country, its region, a level, an open tile */
  focus?: BoardFocus;
  /** where the reader went by a deliberate move (enter, leave, home, a tile's card) */
  onView?: (view: BoardFocus) => void;
};

export type BoardFocus = { c?: string; z?: 0 | 1 | 2 | 3; sel?: string };

/**
 * محرّك «لوحة الانتظار» (`docs/design/waiting-board.ar.md` 6 و7 و8 و10): لوحة رسمٍ واحدة،
 * كاميرا مستمرّة، طبقةٌ متاحة من الأزرار فوقها للوحة المفاتيح وقارئ الشاشة، شريطٌ عائم، بطاقة
 * شرح العدسة، بطاقة المربّع، و«كيف أقرأها؟». تقليل الحركة: لا انزلاق، القفز مباشرة.
 */
export default function BoardCanvas(props: Props) {
  const { doors, vertical, phone, height, lens, onLens, names, sessions, tileHref } = props;
  const { framed, focus, onView } = props;
  const t = useCopy(BOARD_COPY);
  const locale = useLocale();
  const navigate = useNavigate();
  const rtl = locale === "ar";
  const n = useCallback(
    (v: number) => v.toLocaleString(locale, { numberingSystem: "latn" }),
    [locale],
  );

  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [vw, setVw] = useState(0);
  const vh = height;
  const cam = useRef<Camera>(HOME);
  const anim = useRef(0);
  const frame = useRef(0);
  const [settled, setSettled] = useState(0);
  const [patterns, setPatterns] = useState(false);
  const [palette, setPalette] = useState<Palette | null>(null);
  const [reduced, setReduced] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const pending = useRef<{ key: string; child: boolean } | null>(null);
  const [say, setSay] = useState("");
  const [card, setCard] = useState<number | null>(null);
  const [menu, setMenu] = useState<"lens" | "more" | null>(null);
  const [caption, setCaption] = useState(false);
  const firstLens = useRef(true);
  const dialog = useRef<HTMLDialogElement>(null);
  const overlay = useRef<HTMLDivElement>(null);

  const scene = useMemo(
    () => layoutScene(doors, vw, vh, { gap: 16, vertical }),
    [doors, vw, vh, vertical],
  );
  const grid = useMemo(() => buildGrid(scene), [scene]);
  const view = useMemo(() => ({ w: vw, h: vh }), [vw, vh]);

  // size, motion preference, patterns preference
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const read = () => setVw(el.clientWidth);
    read();
    if (typeof ResizeObserver !== "function") return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    try {
      setPatterns(localStorage.getItem(PATTERNS_KEY) === "1");
    } catch {
      /* private window: patterns stay off */
    }
    const mq = media("(prefers-reduced-motion: reduce)");
    const apply = () => setReduced(!!mq?.matches);
    apply();
    mq?.addEventListener?.("change", apply);
    return () => mq?.removeEventListener?.("change", apply);
  }, []);
  useEffect(() => {
    wrap.current
      ?.closest("[data-board]")
      ?.setAttribute("data-board-patterns", patterns ? "on" : "off");
  }, [patterns]);
  // palette follows the theme, forced colours and contrast
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const apply = () => setPalette(readPalette(el, patterns));
    apply();
    const qs = [
      "(forced-colors: active)",
      "(prefers-contrast: more)",
      "(prefers-color-scheme: dark)",
    ]
      .map(media)
      .filter((q): q is MediaQueryList => !!q);
    qs.forEach((q) => q.addEventListener?.("change", apply));
    const mo = typeof MutationObserver === "function" ? new MutationObserver(apply) : null;
    mo?.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme"],
    });
    return () => {
      qs.forEach((q) => q.removeEventListener?.("change", apply));
      mo?.disconnect();
    };
  }, [patterns]);

  const regionName = (id: string) => t.regions[id as BoardRegionId] ?? id;
  const coName = (co: string) => countryName(co, locale);
  const what = (kind: GivingTrack, count: number) => t.unit[UNIT_OF[kind]](n(count));

  const bandText = (tile: BoardTile, l: Lens) => {
    const band = bandOf(tile, l);
    if (band === null) return t.notApplicable;
    if (l === "kind") return t.kinds[tile.kind];
    if (l === "stage")
      return (tile.kind === "qualification" ? t.groupStages : t.childStages)[band] ?? "";
    return t.bands[l][band] ?? "";
  };
  const tileLabel = (tile: BoardTile) => {
    const lv = t.lensValue(t.lenses[lens], bandText(tile, lens));
    if (tile.kind === "qualification")
      return t.tileGroup(names[tile.id] ?? tile.id, n(tile.count), n(tile.of ?? 0), lv);
    if (tile.kind === "in_kind")
      return t.tileNeed(
        t.items[tile.item ?? "bags"],
        `${names[tile.region ?? ""] ?? ""}، ${coName(tile.co)}`,
        n(tile.count),
        n(tile.of ?? 0),
        lv,
      );
    const state = tile.state === "partial" ? t.partial : t.waitingAny;
    const marks = tile.mark ? `، ${t[tile.mark]}` : "";
    return t.tileChild(state, n(tile.waitingDays ?? 0), lv) + marks;
  };
  const nodeLabel = (node: SceneNode) => {
    if (node.tile) return tileLabel(node.tile);
    const partial = node.partial > 0 ? `، ${t.partialOf(n(node.partial))}` : "";
    if (node.depth === 1)
      return `${t.kinds[node.kind]}، ${t.region(regionName(node.id), what(node.kind, node.count), n(node.children.length))}${partial}`;
    if (node.depth === 2)
      return `${t.kinds[node.kind]}، ${t.country(coName(node.id), what(node.kind, node.count))}${partial}`;
    return `${t.kinds[node.kind]}: ${what(node.kind, node.count)}`;
  };

  const draw = useCallback(() => {
    const el = canvas.current;
    if (!el || !palette || vw <= 0) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (el.width !== Math.round(vw * dpr) || el.height !== Math.round(vh * dpr)) {
      el.width = Math.round(vw * dpr);
      el.height = Math.round(vh * dpr);
    }
    const ctx = el.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const c = cam.current;
    const font = getComputedStyle(el).fontFamily || "sans-serif";
    const text: DrawText = {
      font,
      rtl,
      locale: rtl ? "ar" : "en",
      label: (node) => {
        const r = toScreen(c, node);
        const firstTile = (k: SceneNode): SceneNode | undefined =>
          k.tile ? k : k.children.length ? firstTile(scene.nodes[k.children[0]!]!) : undefined;
        const tile = firstTile(node);
        const tileSide = tile ? Math.min(toScreen(c, tile).w, toScreen(c, tile).h) : 0;
        if (tileSide >= 40) return null;
        if (node.depth === 2)
          return Math.min(r.w, r.h) >= 80 ? `${coName(node.id)} ${n(node.count)}` : null;
        const countriesBig = node.children.some((k) => {
          const cr = toScreen(c, scene.nodes[k]!);
          return Math.min(cr.w, cr.h) >= 80;
        });
        return countriesBig ? null : `${regionName(node.id)} ${n(node.count)}`;
      },
      caption: (node, level) => {
        const tile = node.tile!;
        if (level === 2) {
          if (tile.kind === "monthly") return [t.waitedDays(n(tile.waitingDays ?? 0))];
          if (tile.kind === "qualification") return [t.seatsOf(n(tile.count), n(tile.of ?? 0))];
          return [t.itemsOf(n(tile.count), t.items[tile.item ?? "bags"])];
        }
        if (tile.kind === "monthly")
          return [
            tile.id,
            t.ageLine(bandText(tile, "age")),
            t.stageLine(bandText(tile, "stage")),
            t.waitedDays(n(tile.waitingDays ?? 0)),
            t.gapLine(bandText(tile, "gap")),
          ];
        if (tile.kind === "qualification")
          return [
            names[tile.id] ?? tile.id,
            t.sessionsLine(n(sessions), n(tile.nextSession ?? 1)),
            t.seatsOf(n(tile.count), n(tile.of ?? 0)),
          ];
        return [
          t.items[tile.item ?? "bags"],
          names[tile.region ?? ""] ?? "",
          t.itemsOf(`${n(tile.count)} / ${n(tile.of ?? 0)}`, ""),
        ].filter(Boolean);
      },
    };
    drawScene(ctx, scene, c, vw, vh, lens, palette, { ...text, ...(framed ? { framed } : {}) });
    // names, captions and lens are read through closures each frame
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [palette, vw, vh, scene, lens, rtl, locale, names, sessions, framed]);

  const requestDraw = useCallback(() => {
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      draw();
    });
  }, [draw]);
  useEffect(() => {
    draw();
  }, [draw]);
  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      cancelAnimationFrame(anim.current);
    },
    [],
  );
  // a new layout (kind or size) starts from the whole board
  useEffect(() => {
    cam.current = HOME;
    setSettled((s) => s + 1);
  }, [scene]);

  const moveTo = useCallback(
    (to: Camera, after?: () => void) => {
      cancelAnimationFrame(anim.current);
      const target = clampCamera(to, view);
      const from = cam.current;
      const ms = moveMs(reduced);
      const done = () => {
        cam.current = target;
        draw();
        setSettled((s) => s + 1);
        after?.();
      };
      if (ms === 0) return done();
      const start = performance.now();
      const step = (now: number) => {
        const k = (now - start) / ms;
        if (k >= 1) return done();
        cam.current = between(from, target, k);
        draw();
        anim.current = requestAnimationFrame(step);
      };
      anim.current = requestAnimationFrame(step);
    },
    [draw, reduced, view],
  );

  // the link's place: the camera starts from the whole board and comes down to it (480ms, a
  // jump under reduced motion); an open tile in the link opens its card. Once per layout.
  const landed = useRef("");
  const landKey = (f: BoardFocus) => `${vw}x${vh}:${scene.nodes.length}:${f.c}:${f.z}:${f.sel}`;
  /** a move the reader made is already where the link will say: no second landing */
  const report = (f: BoardFocus) => {
    landed.current = landKey(f);
    onView?.(f);
  };
  useEffect(() => {
    if (vw <= 0 || !focus || (!focus.c && !focus.sel)) return;
    const key = landKey(focus);
    if (landed.current === key) return;
    landed.current = key;
    const tile = focus.sel ? scene.nodes.find((k) => k.tile && k.id === focus.sel) : undefined;
    const country = tile
      ? scene.nodes[tile.parent]
      : scene.nodes.find((k) => k.depth === 2 && k.id === focus.c);
    if (!country) return;
    const target = focus.z === 1 && !tile ? scene.nodes[country.parent]! : country;
    moveTo(fitRect(target, view), () => {
      if (tile) setCard(scene.nodes.indexOf(tile));
    });
    setSay(`${nodeLabel(tile ?? target)}.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, vw, vh, focus?.c, focus?.z, focus?.sel]);

  /** where a node puts the reader, in the link's terms */
  const viewOf = (node: SceneNode | undefined): BoardFocus => {
    if (!node || node.depth === 0) return node ? { z: 0 } : {};
    if (node.depth === 1) {
      const first = scene.nodes[node.children[0]!];
      return node.children.length === 1 && first ? { c: first.id, z: 1 } : { z: 1 };
    }
    if (node.depth === 2) return { c: node.id, z: 2 };
    return { c: node.tile!.co, z: 3, sel: node.id };
  };

  // the accessible overlay: the deepest visible level whose items are big enough to press
  const items = useMemo(() => {
    void settled;
    const c = cam.current;
    const visible = (d: number) =>
      scene.nodes
        .map((node, i) => ({ node, i, r: toScreen(c, node) }))
        .filter(
          ({ node, r }) =>
            node.depth === d && r.x < vw && r.y < vh && r.x + r.w > 0 && r.y + r.h > 0,
        );
    const median = (list: { r: { w: number; h: number } }[]) => {
      const s = list.map(({ r }) => Math.min(r.w, r.h)).sort((a, b) => a - b);
      return s[Math.floor(s.length / 2)] ?? 0;
    };
    let list = visible(1);
    for (const d of [3, 2]) {
      const v = visible(d);
      if (v.length > 0 && v.length <= OVERLAY_CAP && median(v) >= 24) {
        list = v;
        break;
      }
    }
    return list
      .map(({ node, i, r }) => {
        const x = Math.max(0, r.x);
        const y = Math.max(0, r.y);
        return { node, i, x, y, w: Math.min(vw, r.x + r.w) - x, h: Math.min(vh, r.y + r.h) - y };
      })
      .sort((a, b) => Math.round(a.y) - Math.round(b.y) || (rtl ? b.x - a.x : a.x - b.x));
  }, [settled, scene, vw, vh, rtl]);

  // after a move: land the focus where the reader asked, and say where they are
  useEffect(() => {
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    const target = p.child
      ? (items.find((it) => it.node.key.startsWith(`${p.key}/`)) ?? items[0])
      : (items.find((it) => it.node.key === p.key) ?? items[0]);
    if (!target) return;
    setActive(target.node.key);
    const level = levelOf(Math.min(target.w, target.h));
    const node = p.child ? scene.nodes.find((k) => k.key === p.key) : target.node;
    setSay(
      `${node ? nodeLabel(node) : ""}. ${t.levelOf(n(Math.max(1, level + (target.node.tile ? 0 : 1))))}`,
    );
    requestAnimationFrame(() =>
      overlay.current
        ?.querySelector<HTMLElement>(`[data-key="${CSS.escape(target.node.key)}"]`)
        ?.focus(),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  const enter = (node: SceneNode, viaKeys: boolean) => {
    report(viewOf(node));
    if (node.tile) {
      setCard(scene.nodes.indexOf(node));
      return;
    }
    if (viaKeys) pending.current = { key: node.key, child: true };
    moveTo(fitRect(node, view));
  };
  const leave = (node: SceneNode) => {
    const parent = scene.nodes[node.parent];
    const up = parent ? scene.nodes[parent.parent] : undefined;
    pending.current = { key: parent && parent.depth > 0 ? parent.key : node.key, child: false };
    report(up && up.depth > 0 ? viewOf(up) : {});
    moveTo(up && up.depth > 0 ? fitRect(up, view) : HOME);
  };
  const zoomBy = (f: number) => moveTo(zoomAt(cam.current, f, vw / 2, vh / 2, view));
  const home = () => {
    pending.current = null;
    report({});
    moveTo(HOME);
    setSay(`${t.home}. ${t.levelOf(n(1))}`);
  };

  const onKey = (e: ReactKeyboardEvent) => {
    const idx = items.findIndex((it) => it.node.key === active);
    const cur = items[idx] ?? items[0];
    const go = (to: (typeof items)[number] | undefined) => {
      if (!to) return;
      e.preventDefault();
      setActive(to.node.key);
      overlay.current
        ?.querySelector<HTMLElement>(`[data-key="${CSS.escape(to.node.key)}"]`)
        ?.focus();
    };
    const next = rtl ? "ArrowLeft" : "ArrowRight";
    const prev = rtl ? "ArrowRight" : "ArrowLeft";
    if (e.key === next) return go(items[(idx + 1) % items.length]);
    if (e.key === prev) return go(items[(idx - 1 + items.length) % items.length]);
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && cur) {
      const down = e.key === "ArrowDown";
      const cx = cur.x + cur.w / 2;
      const cy = cur.y + cur.h / 2;
      const cand = items
        .filter((it) => (down ? it.y >= cur.y + cur.h - 1 : it.y + it.h <= cur.y + 1))
        .sort(
          (a, b) =>
            Math.abs(a.y + a.h / 2 - cy) +
            Math.abs(a.x + a.w / 2 - cx) -
            (Math.abs(b.y + b.h / 2 - cy) + Math.abs(b.x + b.w / 2 - cx)),
        );
      return go(cand[0] ?? items[(idx + (down ? 1 : -1) + items.length) % items.length]);
    }
    if (e.key === "Escape" && cur) {
      if (card !== null) return;
      e.preventDefault();
      leave(cur.node);
      return;
    }
    if (e.key === "Home") {
      e.preventDefault();
      home();
      return;
    }
    if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      zoomBy(1.6);
      return;
    }
    if (e.key === "-") {
      e.preventDefault();
      zoomBy(1 / 1.6);
    }
  };

  // pointer: drag pans, two fingers pinch, a press opens or comes closer
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef({ moved: 0, pinch: 0 });
  const local = (e: { clientX: number; clientY: number }) => {
    const b = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  };
  const onDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    cancelAnimationFrame(anim.current);
    canvas.current?.setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, local(e));
    if (pointers.current.size === 1) gesture.current = { moved: 0, pinch: 0 };
  };
  const onMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const p = local(e);
    if (pointers.current.size === 1) {
      gesture.current.moved += Math.abs(p.x - prev.x) + Math.abs(p.y - prev.y);
      if (gesture.current.moved > 4)
        cam.current = panBy(cam.current, p.x - prev.x, p.y - prev.y, view);
    } else if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const other = a === prev ? b! : a!;
      const before = Math.hypot(prev.x - other.x, prev.y - other.y);
      const after = Math.hypot(p.x - other.x, p.y - other.y);
      if (before > 0)
        cam.current = zoomAt(
          cam.current,
          after / before,
          (p.x + other.x) / 2,
          (p.y + other.y) / 2,
          view,
        );
      gesture.current.moved += 10;
    }
    pointers.current.set(e.pointerId, p);
    requestDraw();
  };
  const onUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const p = pointers.current.get(e.pointerId);
    pointers.current.delete(e.pointerId);
    if (pointers.current.size > 0) return;
    if (p && gesture.current.moved <= 4) {
      const w = toWorld(cam.current, p.x, p.y);
      const i = hitTest(grid, w.x, w.y);
      const node = scene.nodes[i];
      if (node) {
        if (node.tile) {
          const r = toScreen(cam.current, node);
          if (Math.min(r.w, r.h) >= 40) enter(node, false);
          else enter(scene.nodes[node.parent]!, false);
        } else enter(node, false);
        return;
      }
    }
    setSettled((s) => s + 1);
  };
  // ctrl or trackpad pinch over the board zooms; a plain wheel still scrolls the page
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const b = el.getBoundingClientRect();
      cam.current = zoomAt(
        cam.current,
        Math.exp(-e.deltaY / 300),
        e.clientX - b.left,
        e.clientY - b.top,
        view,
      );
      requestDraw();
      clearTimeout((onWheel as { t?: number }).t);
      (onWheel as { t?: number }).t = window.setTimeout(() => setSettled((s) => s + 1), 160);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [view, requestDraw]);

  // the lens's explanation card: shown on a change, then folds back into the key after 4s
  useEffect(() => {
    if (firstLens.current) {
      firstLens.current = false;
      return;
    }
    setCaption(true);
    setSay(`${t.lensLabel}: ${t.lenses[lens]}. ${t.lensLines[lens]}`);
    const id = window.setTimeout(() => setCaption(false), 4000);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lens]);

  const setPatternsPref = (on: boolean) => {
    setPatterns(on);
    try {
      localStorage.setItem(PATTERNS_KEY, on ? "1" : "0");
    } catch {
      /* not remembered */
    }
  };

  const cardNode = card !== null ? scene.nodes[card] : undefined;
  const closeCard = () => {
    const key = cardNode?.key;
    setCard(null);
    if (cardNode) report(viewOf(scene.nodes[cardNode.parent]));
    if (key)
      requestAnimationFrame(() =>
        overlay.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)?.focus(),
      );
  };
  const cardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (cardNode) cardRef.current?.focus();
  }, [cardNode]);

  const activeKey = items.some((it) => it.node.key === active)
    ? active
    : ([...items].sort((a, b) => b.w * b.h - a.w * a.h)[0]?.node.key ?? null);
  const zoomed = cam.current.s > 1.001;

  const lensMenu = (
    <div
      role="group"
      aria-label={t.lensLabel}
      className="absolute bottom-full mb-2 flex w-60 flex-col gap-1 rounded-2xl border border-border bg-card p-2 shadow-lg ltr:left-1/2 ltr:-translate-x-1/2 rtl:right-1/2 rtl:translate-x-1/2"
    >
      {LENSES.map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={l === lens}
          onClick={() => {
            onLens(l);
            setMenu(null);
          }}
          className={cn(
            BTN,
            "justify-start rounded-xl",
            l === lens && "bg-foreground text-background hover:bg-foreground",
          )}
        >
          {t.lenses[l]}
        </button>
      ))}
    </div>
  );

  const openHow = () => {
    setMenu(null);
    dialog.current?.showModal?.();
  };

  return (
    <div className="space-y-2">
      <div
        ref={wrap}
        className="relative w-full overflow-hidden rounded-2xl border border-border bg-card"
        style={{ height: vh }}
      >
        <canvas
          ref={canvas}
          aria-hidden="true"
          className="absolute inset-0 size-full"
          style={{ touchAction: zoomed ? "none" : "pan-y" }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        />
        <div
          ref={overlay}
          role="application"
          aria-label={t.board}
          aria-roledescription={t.board}
          onKeyDown={onKey}
          className="pointer-events-none absolute inset-0"
        >
          {items.map((it) => (
            <button
              key={it.node.key}
              type="button"
              data-key={it.node.key}
              tabIndex={it.node.key === activeKey ? 0 : -1}
              aria-label={nodeLabel(it.node)}
              onFocus={() => setActive(it.node.key)}
              onClick={() => enter(it.node, true)}
              className="absolute rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              style={{ left: it.x, top: it.y, width: it.w, height: it.h }}
            />
          ))}
        </div>
        {caption && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-3 bottom-20 mx-auto max-w-sm rounded-2xl border border-border bg-card p-3 shadow-lg"
          >
            <p className="text-small font-bold">{t.lenses[lens]}</p>
            <p className="text-small text-muted-foreground">{t.lensLines[lens]}</p>
          </div>
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-2 pb-[env(safe-area-inset-bottom)]">
          <div
            role="toolbar"
            aria-label={t.board}
            className="pointer-events-auto relative flex min-h-11 items-center gap-0.5 rounded-full border border-border bg-card/92 p-1 shadow-lg backdrop-blur"
          >
            <button
              type="button"
              className={BTN}
              aria-label={t.zoomOut}
              onClick={() => zoomBy(1 / 1.6)}
            >
              <Minus aria-hidden="true" className="size-4" />
            </button>
            <button type="button" className={BTN} aria-label={t.zoomIn} onClick={() => zoomBy(1.6)}>
              <Plus aria-hidden="true" className="size-4" />
            </button>
            <div className="relative">
              <button
                type="button"
                className={BTN}
                aria-expanded={menu === "lens"}
                onClick={() => setMenu(menu === "lens" ? null : "lens")}
              >
                {phone ? t.colours : `${t.lensLabel}: ${t.lenses[lens]}`}
              </button>
              {menu === "lens" && lensMenu}
            </div>
            {phone ? (
              <div className="relative">
                <button
                  type="button"
                  className={BTN}
                  aria-expanded={menu === "more"}
                  onClick={() => setMenu(menu === "more" ? null : "more")}
                >
                  {t.more}
                </button>
                {menu === "more" && (
                  <div className="absolute bottom-full mb-2 flex w-48 flex-col gap-1 rounded-2xl border border-border bg-card p-2 shadow-lg ltr:right-0 rtl:left-0">
                    <button
                      type="button"
                      className={cn(BTN, "justify-start rounded-xl")}
                      onClick={() => {
                        setMenu(null);
                        home();
                      }}
                    >
                      {t.home}
                    </button>
                    <button
                      type="button"
                      className={cn(BTN, "justify-start rounded-xl")}
                      onClick={openHow}
                    >
                      {t.how}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <button type="button" className={BTN} onClick={home}>
                  {t.home}
                </button>
                <button type="button" className={BTN} onClick={openHow}>
                  {t.how}
                </button>
              </>
            )}
          </div>
        </div>
        {cardNode?.tile && (
          <TileCard
            ref={cardRef}
            tile={cardNode.tile}
            at={toScreen(cam.current, cardNode)}
            vw={vw}
            vh={vh}
            phone={phone}
            names={names}
            sessions={sessions}
            href={tileHref(cardNode.tile)}
            band={(l) => bandText(cardNode.tile!, l)}
            onClose={closeCard}
            onGo={(href) => void navigate({ href })}
          />
        )}
      </div>
      <p className="sr-only" aria-live="polite">
        {say}
      </p>
      <dialog
        ref={dialog}
        aria-labelledby="board-how"
        className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl border border-border bg-card p-5 text-foreground backdrop:bg-foreground/40"
      >
        <h2 id="board-how" className="text-h3 font-bold">
          {t.how}
        </h2>
        <svg aria-hidden="true" viewBox="0 0 120 40" className="mt-3 h-10 w-30">
          <rect x="0" y="0" width="56" height="40" rx="2" className="fill-kind-monthly" />
          <rect
            x="58"
            y="0"
            width="30"
            height="19"
            rx="2"
            className="fill-kind-monthly"
            fillOpacity="0.45"
          />
          <rect
            x="58"
            y="21"
            width="30"
            height="19"
            rx="2"
            className="fill-kind-monthly"
            fillOpacity="0.7"
          />
          <rect
            x="90"
            y="0"
            width="30"
            height="40"
            rx="2"
            className="fill-kind-monthly"
            fillOpacity="0.88"
          />
        </svg>
        <ol className="mt-3 list-decimal space-y-1 ps-5 text-small">
          {t.howLines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ol>
        <p className="mt-3 text-small text-muted-foreground">{t.keys}</p>
        <label className="mt-3 flex min-h-11 items-center gap-2 text-small font-semibold">
          <input
            type="checkbox"
            className="size-5"
            checked={patterns}
            onChange={(e) => setPatternsPref(e.target.checked)}
          />
          {t.patterns}
        </label>
        <form method="dialog" className="mt-3">
          <button type="submit" className={cn(BTN, "border border-input")}>
            {t.close}
          </button>
        </form>
      </dialog>
    </div>
  );
}

type CardProps = {
  tile: BoardTile;
  at: { x: number; y: number; w: number; h: number };
  vw: number;
  vh: number;
  phone: boolean;
  names: Record<string, string>;
  sessions: number;
  href: string;
  band: (l: Lens) => string;
  onClose: () => void;
  onGo: (href: string) => void;
  ref: React.Ref<HTMLDivElement>;
};

/** the tile's card: one main action, the shared support sheet; no countdown, no urgency */
function TileCard({
  tile,
  at,
  vw,
  vh,
  phone,
  names,
  sessions,
  href,
  band,
  onClose,
  onGo,
  ref,
}: CardProps) {
  const t = useCopy(BOARD_COPY);
  const locale = useLocale();
  const n = (v: number) => v.toLocaleString(locale, { numberingSystem: "latn" });
  const co = countryName(tile.co, locale);
  const Icon = ICON[tile.kind];
  const width = Math.min(320, vw - 16);
  const left = Math.min(Math.max(8, at.x + at.w / 2 - width / 2), vw - width - 8);
  const below = at.y + at.h + 8;
  const top = below + 220 < vh ? below : Math.max(8, at.y - 228);
  const lines =
    tile.kind === "monthly"
      ? [
          t.childTitle(co),
          t.childSince(n(tile.waitingDays ?? 0)),
          t.ageLine(band("age")),
          t.stageLine(band("stage")),
          t.gapLine(band("gap")),
        ]
      : tile.kind === "qualification"
        ? [
            t.groupTitle(co, n(tile.count), n(tile.of ?? 0)),
            t.sessionsLine(n(sessions), n(tile.nextSession ?? 1)),
          ]
        : [
            t.needTitle(
              t.items[tile.item ?? "bags"],
              names[tile.region ?? ""] ?? co,
              n(tile.count),
              n(tile.of ?? 0),
            ),
            t.needLine(co),
          ];
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={lines[0]}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
      }}
      className={cn(
        "z-20 overflow-hidden border border-border bg-card shadow-lg outline-none",
        phone
          ? "fixed inset-x-0 bottom-0 rounded-t-2xl pb-[env(safe-area-inset-bottom)]"
          : "absolute rounded-2xl",
      )}
      style={phone ? undefined : { left, top, width }}
    >
      <div aria-hidden="true" className={cn("h-1.5", STRIP[tile.kind])} />
      <div className="space-y-1 p-4">
        <div className="flex items-start gap-2">
          <Icon aria-hidden="true" className="mt-1 size-5 shrink-0" />
          <p className="min-w-0 flex-1 text-body font-bold">{lines[0]}</p>
          <button
            type="button"
            aria-label={t.close}
            onClick={onClose}
            className={cn(BTN, "-mt-2 -me-2 px-0")}
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
        {lines.slice(1).map((line) => (
          <p key={line} className="text-small text-muted-foreground">
            {line}
          </p>
        ))}
        <a
          href={href}
          onClick={(e) => {
            e.preventDefault();
            onGo(href);
          }}
          className="mt-3 inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-small font-bold text-primary-foreground focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none"
        >
          {t.act[tile.kind]}
        </a>
      </div>
    </div>
  );
}
