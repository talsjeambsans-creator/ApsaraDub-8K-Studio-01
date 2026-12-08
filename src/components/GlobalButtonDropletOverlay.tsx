import React, { useEffect, useRef, useState } from "react";
import { Droplets } from "lucide-react";
import type { ZoomTooltipAccent } from "./ZoomHoverTooltip";

interface ActiveDroplet {
  id: number;
  x: number;
  y: number;
  placement: "bottom" | "top";
  title: string;
  detail?: string;
  accent: ZoomTooltipAccent;
}

interface RippleBurst {
  id: number;
  x: number;
  y: number;
  accent: ZoomTooltipAccent;
}

const RIPPLE_BORDER: Record<ZoomTooltipAccent, string> = {
  sky: "border-sky-300/85 shadow-[0_0_14px_rgba(56,189,248,0.65)]",
  amber: "border-amber-300/85 shadow-[0_0_14px_rgba(245,158,11,0.65)]",
  emerald: "border-emerald-300/85 shadow-[0_0_14px_rgba(16,185,129,0.65)]",
  violet: "border-violet-300/85 shadow-[0_0_14px_rgba(168,85,247,0.65)]",
  rose: "border-rose-300/85 shadow-[0_0_14px_rgba(244,63,94,0.65)]",
  slate: "border-sky-200/80 shadow-[0_0_12px_rgba(186,230,253,0.55)]",
};

const DROPLET_PALETTE: Record<
  ZoomTooltipAccent,
  { card: string; icon: string; detail: string; dot: string }
> = {
  sky: {
    card: "water-droplet-sky border-sky-300/55",
    icon: "bg-sky-400/20 text-sky-200 border-sky-300/45",
    detail: "text-sky-200/95",
    dot: "bg-sky-300/85",
  },
  amber: {
    card: "water-droplet-amber border-amber-300/50",
    icon: "bg-amber-400/20 text-amber-200 border-amber-300/45",
    detail: "text-amber-200/95",
    dot: "bg-amber-300/85",
  },
  emerald: {
    card: "water-droplet-emerald border-emerald-300/50",
    icon: "bg-emerald-400/20 text-emerald-200 border-emerald-300/45",
    detail: "text-emerald-200/95",
    dot: "bg-emerald-300/85",
  },
  violet: {
    card: "water-droplet-violet border-violet-300/50",
    icon: "bg-violet-400/20 text-violet-200 border-violet-300/45",
    detail: "text-violet-200/95",
    dot: "bg-violet-300/85",
  },
  rose: {
    card: "water-droplet-rose border-rose-300/50",
    icon: "bg-rose-400/20 text-rose-200 border-rose-300/45",
    detail: "text-rose-200/95",
    dot: "bg-rose-300/85",
  },
  slate: {
    card: "water-droplet-slate border-sky-200/45",
    icon: "bg-sky-300/18 text-sky-100 border-sky-200/40",
    detail: "text-sky-100/90",
    dot: "bg-sky-200/85",
  },
};

function detectButtonAccent(el: HTMLElement): ZoomTooltipAccent {
  const cls = typeof el.className === "string" ? el.className : "";
  const parentCls =
    el.parentElement && typeof el.parentElement.className === "string"
      ? el.parentElement.className
      : "";
  const combined = `${cls} ${parentCls}`;
  if (/(rose|red)-/.test(combined)) return "rose";
  if (/(emerald|green|teal)-/.test(combined)) return "emerald";
  if (/(violet|purple|fuchsia)-/.test(combined)) return "violet";
  if (/(amber|yellow|orange)-/.test(combined)) return "amber";
  if (/(sky|cyan|blue)-/.test(combined)) return "sky";
  return "sky";
}

function extractButtonCopy(el: HTMLElement): { title: string; detail?: string } | null {
  const storedTitle = el.getAttribute("data-orig-title") || el.getAttribute("title") || "";
  const ariaLabel = el.getAttribute("aria-label") || "";
  const rawText = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();

  const cleanText = rawText.length > 0 && rawText.length <= 64 ? rawText : "";
  const cleanTitle = storedTitle.replace(/\s+/g, " ").trim();
  const cleanAria = ariaLabel.replace(/\s+/g, " ").trim();

  const primary = cleanText || cleanAria || cleanTitle;
  if (!primary) return null;

  let detail: string | undefined;
  if (cleanTitle && cleanTitle !== primary && !primary.includes(cleanTitle)) {
    detail = cleanTitle.length > 110 ? `${cleanTitle.slice(0, 108)}…` : cleanTitle;
  } else if (cleanAria && cleanAria !== primary && !primary.includes(cleanAria)) {
    detail = cleanAria.length > 110 ? `${cleanAria.slice(0, 108)}…` : cleanAria;
  }

  return {
    title: primary.length > 56 ? `${primary.slice(0, 54)}…` : primary,
    detail,
  };
}

function findButtonTarget(node: EventTarget | null): HTMLElement | null {
  if (!(node instanceof Element)) return null;
  const btn = node.closest("button, [role='button'], a[href]");
  if (!(btn instanceof HTMLElement)) return null;
  if (btn.hasAttribute("data-no-droplet")) return null;
  // Skip giant full-width trigger bars or stage cards (> 480px wide) so they don't float a redundant chip
  const rect = btn.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0 || rect.width > 520 || rect.height > 140) {
    return null;
  }
  return btn;
}

function restoreTitleAttr(el: HTMLElement | null) {
  if (!el) return;
  const orig = el.getAttribute("data-orig-title");
  if (orig !== null) {
    el.setAttribute("title", orig);
    el.removeAttribute("data-orig-title");
  }
}

export const GlobalButtonDropletOverlay: React.FC = () => {
  const [droplet, setDroplet] = useState<ActiveDroplet | null>(null);
  const [ripples, setRipples] = useState<RippleBurst[]>([]);
  const activeBtnRef = useRef<HTMLElement | null>(null);
  const seqRef = useRef(0);
  const rafCheckRef = useRef<number | null>(null);
  const touchHideTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const clearPending = () => {
      if (rafCheckRef.current !== null) {
        window.cancelAnimationFrame(rafCheckRef.current);
        rafCheckRef.current = null;
      }
      if (touchHideTimerRef.current !== null) {
        window.clearTimeout(touchHideTimerRef.current);
        touchHideTimerRef.current = null;
      }
    };

    const hideDroplet = () => {
      clearPending();
      restoreTitleAttr(activeBtnRef.current);
      activeBtnRef.current = null;
      setDroplet(null);
    };

    const showForButton = (btn: HTMLElement, autoHideMs?: number) => {
      if (activeBtnRef.current && activeBtnRef.current !== btn) {
        restoreTitleAttr(activeBtnRef.current);
      }
      activeBtnRef.current = btn;

      // Suppress native gray browser tooltip while showing our crystal water-droplet panel
      const nativeTitle = btn.getAttribute("title");
      if (nativeTitle && !btn.hasAttribute("data-orig-title")) {
        btn.setAttribute("data-orig-title", nativeTitle);
        btn.removeAttribute("title");
      }

      const copy = extractButtonCopy(btn);
      if (!copy) {
        setDroplet(null);
        return;
      }

      clearPending();
      // Wait 1 frame so any manual ZoomHoverTooltip or header droplet menu mounts first, preventing duplicates
      rafCheckRef.current = window.requestAnimationFrame(() => {
        if (activeBtnRef.current !== btn) return;
        const hasManualTooltip = Boolean(
          document.querySelector('[data-manual-droplet="true"]')
        );
        if (hasManualTooltip) {
          setDroplet(null);
          return;
        }
        // If hovering a top-level header menu trigger whose droplet menu is already open, yield to that menu
        if (btn.getAttribute("aria-expanded") === "true") {
          setDroplet(null);
          return;
        }

        const rect = btn.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) {
          setDroplet(null);
          return;
        }

        const spaceBelow = window.innerHeight - rect.bottom;
        const placement: "bottom" | "top" = spaceBelow < 96 && rect.top > 96 ? "top" : "bottom";
        const x = rect.left + rect.width / 2;
        const y = placement === "bottom" ? rect.bottom + 12 : rect.top - 12;

        seqRef.current += 1;
        setDroplet({
          id: seqRef.current,
          x,
          y,
          placement,
          title: copy.title,
          detail: copy.detail,
          accent: detectButtonAccent(btn),
        });

        if (autoHideMs) {
          touchHideTimerRef.current = window.setTimeout(() => {
            if (activeBtnRef.current === btn) {
              hideDroplet();
            }
          }, autoHideMs);
        }
      });
    };

    const onPointerOver = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const btn = findButtonTarget(e.target);
      if (!btn) {
        if (activeBtnRef.current) hideDroplet();
        return;
      }
      if (btn === activeBtnRef.current) return;
      showForButton(btn);
    };

    const onPointerOut = (e: PointerEvent) => {
      const current = activeBtnRef.current;
      if (!current) return;
      const related = e.relatedTarget;
      if (related instanceof Node && current.contains(related)) return;
      hideDroplet();
    };

    const onPointerDown = (e: PointerEvent) => {
      const btn = findButtonTarget(e.target);
      if (!btn) {
        if (activeBtnRef.current) hideDroplet();
        return;
      }
      const accent = detectButtonAccent(btn);
      seqRef.current += 1;
      const burstId = seqRef.current;
      const bx = e.clientX || btn.getBoundingClientRect().left + btn.getBoundingClientRect().width / 2;
      const by = e.clientY || btn.getBoundingClientRect().top + btn.getBoundingClientRect().height / 2;
      setRipples((prev) => [...prev.slice(-4), { id: burstId, x: bx, y: by, accent }]);
      window.setTimeout(() => {
        setRipples((prev) => prev.filter((r) => r.id !== burstId));
      }, 540);

      if (e.pointerType === "touch") {
        showForButton(btn, 1450);
      }
    };

    const onFocusIn = (e: FocusEvent) => {
      const btn = findButtonTarget(e.target);
      if (!btn) return;
      // Show on keyboard focus-visible
      if (btn.matches(":focus-visible")) {
        showForButton(btn);
      }
    };

    const onFocusOut = () => {
      hideDroplet();
    };

    const onScrollOrBlur = () => {
      if (activeBtnRef.current) hideDroplet();
    };

    document.addEventListener("pointerover", onPointerOver, true);
    document.addEventListener("pointerout", onPointerOut, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("focusin", onFocusIn, true);
    document.addEventListener("focusout", onFocusOut, true);
    window.addEventListener("scroll", onScrollOrBlur, true);
    window.addEventListener("blur", onScrollOrBlur);

    return () => {
      hideDroplet();
      document.removeEventListener("pointerover", onPointerOver, true);
      document.removeEventListener("pointerout", onPointerOut, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("focusin", onFocusIn, true);
      document.removeEventListener("focusout", onFocusOut, true);
      window.removeEventListener("scroll", onScrollOrBlur, true);
      window.removeEventListener("blur", onScrollOrBlur);
    };
  }, []);

  const clampedX =
    droplet && typeof window !== "undefined"
      ? Math.min(window.innerWidth - 135, Math.max(135, droplet.x))
      : droplet?.x ?? 0;
  const tipOffsetPx = droplet ? Math.max(-68, Math.min(68, droplet.x - clampedX)) : 0;
  const palette = droplet ? DROPLET_PALETTE[droplet.accent] : DROPLET_PALETTE.sky;

  return (
    <>
      {/* Expanding crystal water-splash ripple rings on every button tap/click */}
      {ripples.map((r) => (
        <span
          key={r.id}
          aria-hidden="true"
          style={{ left: `${r.x}px`, top: `${r.y}px` }}
          className={`fixed z-[140] w-9 h-9 rounded-full pointer-events-none animate-droplet-ripple border ${RIPPLE_BORDER[r.accent]}`}
        />
      ))}

      {/* Global water-droplet floating panel for every hovered/touched button */}
      {droplet && (
        <div
          key={droplet.id}
          role="tooltip"
          style={{ left: `${clampedX}px`, top: `${droplet.y}px` }}
          className={`fixed z-[128] pointer-events-none ${
            droplet.placement === "top"
              ? "animate-droplet-pop-up"
              : "animate-tooltip-zoom-out"
          }`}
        >
          <div
            className={`water-droplet-card ${palette.card} px-3.5 py-2 min-w-[126px] max-w-[260px]`}
          >
            {/* Pointed teardrop liquid tip */}
            <span
              aria-hidden="true"
              style={{ left: `calc(50% + ${tipOffsetPx}px)` }}
              className={
                droplet.placement === "top"
                  ? "water-droplet-tip-bottom"
                  : "water-droplet-tip-top"
              }
            />

            {/* Floating micro-droplet shimmer */}
            <span
              aria-hidden="true"
              className={`absolute -top-1.5 right-5 w-1.5 h-1.5 rounded-full ${palette.dot} shadow-[0_0_8px_rgba(186,230,253,0.95)] animate-micro-drop`}
            />
            <span
              aria-hidden="true"
              className="absolute top-2 left-3.5 w-1 h-1 rounded-full bg-white/85 pointer-events-none"
            />

            <div className="relative z-[1] flex items-center gap-2">
              <div
                className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 shadow-[inset_0_1px_2px_rgba(255,255,255,0.45)] ${palette.icon}`}
              >
                <Droplets className="w-3 h-3" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11.5px] font-semibold text-white leading-snug drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]">
                  {droplet.title}
                </div>
                {droplet.detail && (
                  <div className={`text-[10px] mt-0.5 leading-snug ${palette.detail}`}>
                    {droplet.detail}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
