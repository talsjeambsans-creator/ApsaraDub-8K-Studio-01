import {
  AD_THEME_PRESETS,
  isAdBannerVisibleAt,
  type AdBannerConfig,
  type AdBannerMotionStyle,
  type AdMediaAnimationStyle,
} from "../types/drama";

export type AdMediaSource =
  | HTMLImageElement
  | HTMLVideoElement
  | HTMLCanvasElement
  | ImageBitmap
  | null;

export interface DecodedGifFrame {
  canvas: HTMLCanvasElement;
  durationMs: number;
}

export function getAdMediaAnimationClass(anim: AdMediaAnimationStyle): string {
  switch (anim) {
    case "pulse_zoom":
      return "animate-ad-zoom";
    case "float":
      return "animate-logo-float";
    case "bounce":
      return "animate-logo-bounce";
    case "swing":
      return "animate-logo-swing";
    case "shimmer":
      return "animate-logo-shimmer";
    case "slide_in":
      return "animate-ad-slide-in";
    default:
      return "";
  }
}

export function getAdBannerMotionClass(anim: AdBannerMotionStyle): string {
  switch (anim) {
    case "slide_in":
      return "animate-ad-slide-in";
    case "float":
      return "animate-logo-float";
    case "pulse":
      return "animate-logo-pulse";
    case "shimmer":
      return "animate-logo-shimmer";
    default:
      return "";
  }
}

export async function extractGifFramesIfAnimated(
  dataUrl: string
): Promise<DecodedGifFrame[] | null> {
  if (!dataUrl.startsWith("data:image/gif")) return null;
  const ImageDecoderCtor = (
    window as unknown as {
      ImageDecoder?: new (init: {
        data: BufferSource;
        type: string;
      }) => {
        tracks: {
          ready: Promise<void>;
          selectedTrack?: { frameCount?: number } | null;
        };
        decode: (opts: { frameIndex: number }) => Promise<{
          image: {
            displayWidth: number;
            displayHeight: number;
            duration?: number | null;
            close: () => void;
          };
        }>;
        close?: () => void;
      };
    }
  ).ImageDecoder;

  if (!ImageDecoderCtor) return null;

  try {
    const resp = await fetch(dataUrl);
    const buffer = await resp.arrayBuffer();
    const decoder = new ImageDecoderCtor({ data: buffer, type: "image/gif" });
    await decoder.tracks.ready;
    const frameCount = decoder.tracks.selectedTrack?.frameCount ?? 1;
    if (frameCount <= 1) {
      decoder.close?.();
      return null;
    }

    const frames: DecodedGifFrame[] = [];
    const maxFrames = Math.min(frameCount, 240);
    for (let i = 0; i < maxFrames; i++) {
      const { image } = await decoder.decode({ frameIndex: i });
      const c = document.createElement("canvas");
      c.width = Math.max(1, image.displayWidth);
      c.height = Math.max(1, image.displayHeight);
      const ctx2d = c.getContext("2d");
      if (ctx2d) {
        ctx2d.drawImage(image as unknown as CanvasImageSource, 0, 0, c.width, c.height);
      }
      const durationMs = Math.max(20, Math.round((image.duration ?? 100_000) / 1000));
      image.close();
      frames.push({ canvas: c, durationMs });
    }
    decoder.close?.();
    return frames.length > 1 ? frames : null;
  } catch {
    return null;
  }
}

export function pickGifFrameAtTime(
  frames: DecodedGifFrame[],
  elapsedSec: number
): HTMLCanvasElement | null {
  if (!frames.length) return null;
  const totalMs = frames.reduce((acc, f) => acc + f.durationMs, 0);
  if (totalMs <= 0) return frames[0].canvas;
  let targetMs = (Math.max(0, elapsedSec) * 1000) % totalMs;
  for (const f of frames) {
    if (targetMs < f.durationMs) return f.canvas;
    targetMs -= f.durationMs;
  }
  return frames[frames.length - 1].canvas;
}

function getMediaNaturalSize(media: AdMediaSource): { w: number; h: number } {
  if (!media) return { w: 0, h: 0 };
  if (typeof HTMLVideoElement !== "undefined" && media instanceof HTMLVideoElement) {
    return { w: media.videoWidth || 0, h: media.videoHeight || 0 };
  }
  if (typeof HTMLImageElement !== "undefined" && media instanceof HTMLImageElement) {
    return { w: media.naturalWidth || 0, h: media.naturalHeight || 0 };
  }
  return { w: media.width || 0, h: media.height || 0 };
}

function fillRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawShimmerSweep(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  progress01: number
) {
  const sweepW = w * 0.52;
  const startX = x - sweepW * 1.1 + progress01 * (w + sweepW * 2.2);
  ctx.save();
  ctx.translate(startX + sweepW / 2, y + h / 2);
  ctx.transform(1, 0, -0.38, 1, 0, 0);
  const grad = ctx.createLinearGradient(-sweepW / 2, 0, sweepW / 2, 0);
  grad.addColorStop(0, "rgba(255,255,255,0)");
  grad.addColorStop(0.5, "rgba(255,255,255,0.42)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(-sweepW / 2, -h * 0.9, sweepW, h * 1.8);
  ctx.restore();
}

function computeBannerMotion(
  anim: AdBannerMotionStyle,
  activeElapsedSec: number,
  unit: number
) {
  let offsetY = 0;
  let scale = 1;
  let alphaMul = 1;
  let shimmerT = -1;

  if (anim === "slide_in") {
    const t = Math.min(1, Math.max(0, activeElapsedSec / 0.48));
    const ease = 1 - Math.pow(1 - t, 3);
    offsetY = (1 - ease) * (16 * unit);
    scale = 0.95 + 0.05 * ease;
    alphaMul = ease;
  } else if (anim === "float") {
    offsetY = Math.sin((activeElapsedSec / 2.8) * Math.PI * 2) * (-6 * unit * 1.2);
  } else if (anim === "pulse") {
    scale = 1 + 0.05 * (0.5 - 0.5 * Math.cos((activeElapsedSec / 2.1) * Math.PI * 2));
  } else if (anim === "shimmer") {
    const p = (activeElapsedSec % 2.6) / 2.6;
    if (p < 0.55) {
      shimmerT = p / 0.55;
    }
  }

  return { offsetY, scale, alphaMul, shimmerT };
}

function drawAnimatedAdMedia(
  ctx: CanvasRenderingContext2D,
  media: NonNullable<AdMediaSource>,
  mw: number,
  mh: number,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  anim: AdMediaAnimationStyle,
  activeElapsedSec: number,
  unit: number,
  fitMode: "cover" | "contain" = "cover"
) {
  let offsetY = 0;
  let scaleX = 1;
  let scaleY = 1;
  let rotRad = 0;
  let alpha = 1;
  let shimmerT = -1;

  if (anim === "pulse_zoom") {
    const s = 1 + 0.13 * (0.5 - 0.5 * Math.cos((activeElapsedSec / 3.2) * Math.PI * 2));
    scaleX = s;
    scaleY = s;
  } else if (anim === "float") {
    offsetY = Math.sin((activeElapsedSec / 2.8) * Math.PI * 2) * (-5 * unit);
  } else if (anim === "bounce") {
    const p = (activeElapsedSec % 1.8) / 1.8;
    if (p < 0.3) {
      const k = Math.sin((p / 0.3) * (Math.PI / 2));
      offsetY = -9 * unit * k;
      scaleX = 1 + 0.04 * k;
      scaleY = 1 - 0.03 * k;
    } else if (p < 0.55) {
      const k = (p - 0.3) / 0.25;
      offsetY = -9 * unit * (1 - k);
      scaleX = 1 - 0.03 * k;
      scaleY = 1 + 0.03 * k;
    } else if (p < 0.75) {
      const k = Math.sin(((p - 0.55) / 0.2) * Math.PI);
      offsetY = -3.5 * unit * k;
    }
  } else if (anim === "swing") {
    rotRad = Math.sin((activeElapsedSec / 2.6) * Math.PI * 2) * ((6 * Math.PI) / 180);
  } else if (anim === "shimmer") {
    const p = (activeElapsedSec % 2.6) / 2.6;
    if (p < 0.55) shimmerT = p / 0.55;
  } else if (anim === "slide_in") {
    const t = Math.min(1, Math.max(0, activeElapsedSec / 0.48));
    const ease = 1 - Math.pow(1 - t, 3);
    offsetY = (1 - ease) * (10 * unit);
    scaleX = 0.92 + 0.08 * ease;
    scaleY = 0.92 + 0.08 * ease;
    alpha = ease;
  }

  ctx.save();
  fillRoundedRect(ctx, x, y, w, h, radius);
  ctx.clip();

  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x + w / 2, y + h / 2 + offsetY);
  ctx.rotate(rotRad);
  ctx.scale(scaleX, scaleY);

  const s =
    fitMode === "contain"
      ? Math.min(w / mw, h / mh)
      : Math.max(w / mw, h / mh);
  const dw = mw * s;
  const dh = mh * s;
  ctx.drawImage(media as CanvasImageSource, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();

  if (shimmerT >= 0) {
    drawShimmerSweep(ctx, x, y, w, h, shimmerT);
  }

  ctx.restore();
}

export function drawAdBannerOnCanvas(
  ctx: CanvasRenderingContext2D,
  ad: AdBannerConfig,
  media: AdMediaSource,
  canvasW: number,
  canvasH: number,
  elapsedSec: number
) {
  if (!isAdBannerVisibleAt(ad, elapsedSec)) return;

  const theme = AD_THEME_PRESETS[ad.theme] || AD_THEME_PRESETS.dark_gold;
  const shortEdge = Math.min(canvasW, canvasH);
  const unit = shortEdge / 1080;
  const cx = (ad.xPct / 100) * canvasW;
  const cy = (ad.yPct / 100) * canvasH;
  const { w: mw, h: mh } = getMediaNaturalSize(media);
  const hasMedia = Boolean(media && mw > 0 && mh > 0);
  const badge = ad.sponsorBadge.trim();
  const headline = ad.headline.trim();
  const subtext = ad.subtext.trim();
  const cta = ad.ctaText.trim();

  const activeElapsedSec =
    ad.timingMode === "range" ? Math.max(0, elapsedSec - ad.startSec) : elapsedSec;
  const motion = computeBannerMotion(ad.bannerAnimation || "none", activeElapsedSec, unit);
  const imgScale = Math.min(2.4, Math.max(0.6, ad.imageScale ?? 1));

  ctx.save();
  ctx.globalAlpha = Math.min(1, Math.max(0.2, ad.opacity)) * motion.alphaMul;
  ctx.translate(cx, cy + motion.offsetY);
  ctx.scale(ad.scale * motion.scale, ad.scale * motion.scale);

  // Full Image / Animated Banner Layout
  if (ad.layout === "image_banner") {
    const maxW = Math.min(canvasW * 0.96, 860 * unit * imgScale);
    const maxH = Math.min(canvasH * 0.78, 360 * unit * imgScale);
    let boxW = maxW;
    let boxH = Math.min(maxH, 240 * unit * imgScale);
    if (hasMedia) {
      const ratio = mw / mh;
      boxW = maxW;
      boxH = boxW / ratio;
      if (boxH > maxH) {
        boxH = maxH;
        boxW = boxH * ratio;
      }
      boxW = Math.max(120 * unit, boxW);
      boxH = Math.max(64 * unit, boxH);
    }
    const x0 = -boxW / 2;
    const y0 = -boxH / 2;
    const radius = 16 * unit;

    ctx.save();
    fillRoundedRect(ctx, x0, y0 + 3 * unit, boxW, boxH, radius);
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.fill();
    fillRoundedRect(ctx, x0, y0, boxW, boxH, radius);
    ctx.fillStyle = theme.bg;
    ctx.fill();

    if (hasMedia && media) {
      drawAnimatedAdMedia(
        ctx,
        media,
        mw,
        mh,
        x0,
        y0,
        boxW,
        boxH,
        radius,
        ad.imageAnimation || "none",
        activeElapsedSec,
        unit,
        "cover"
      );
    } else {
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `700 ${Math.round(28 * unit)}px 'Kantumruy Pro', sans-serif`;
      ctx.fillStyle = theme.text;
      ctx.fillText(headline || "ផ្ទាំង Banner ពាណិជ្ជកម្ម", 0, subtext ? -12 * unit : 0, boxW - 40 * unit);
      if (subtext) {
        ctx.font = `500 ${Math.round(20 * unit)}px 'Kantumruy Pro', sans-serif`;
        ctx.fillStyle = theme.subtext;
        ctx.fillText(subtext, 0, 20 * unit, boxW - 40 * unit);
      }
    }

    if (motion.shimmerT >= 0) {
      ctx.save();
      fillRoundedRect(ctx, x0, y0, boxW, boxH, radius);
      ctx.clip();
      drawShimmerSweep(ctx, x0, y0, boxW, boxH, motion.shimmerT);
      ctx.restore();
    }

    fillRoundedRect(ctx, x0, y0, boxW, boxH, radius);
    ctx.lineWidth = Math.max(1.5, 2.5 * unit);
    ctx.strokeStyle = theme.border;
    ctx.stroke();

    if (badge) {
      ctx.font = `700 ${Math.round(18 * unit)}px 'Kantumruy Pro', sans-serif`;
      const bw = Math.min(boxW * 0.45, ctx.measureText(badge).width + 22 * unit);
      const bh = 28 * unit;
      fillRoundedRect(ctx, x0 + 12 * unit, y0 + 12 * unit, bw, bh, 7 * unit);
      ctx.fillStyle = theme.accentBg;
      ctx.fill();
      ctx.fillStyle = theme.accentText;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(badge, x0 + 12 * unit + bw / 2, y0 + 12 * unit + bh / 2, bw - 10 * unit);
    }

    if (cta) {
      ctx.font = `700 ${Math.round(19 * unit)}px 'Kantumruy Pro', sans-serif`;
      const cw = Math.min(boxW * 0.45, ctx.measureText(cta).width + 28 * unit);
      const ch = 32 * unit;
      const cxBtn = x0 + boxW - 12 * unit - cw;
      const cyBtn = y0 + boxH - 12 * unit - ch;
      fillRoundedRect(ctx, cxBtn, cyBtn, cw, ch, 8 * unit);
      ctx.fillStyle = theme.accentBg;
      ctx.fill();
      ctx.fillStyle = theme.accentText;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(cta, cxBtn + cw / 2, cyBtn + ch / 2, cw - 12 * unit);
    }

    ctx.restore();
    ctx.restore();
    return;
  }

  if (ad.layout === "ticker") {
    const barW = Math.min(canvasW * 0.94, canvasW * 0.92);
    const thumb = hasMedia ? Math.min(130 * unit, 48 * unit * imgScale) : 0;
    const barH = Math.max(40, Math.max(62 * unit, hasMedia ? thumb + 14 * unit : 0));
    const x0 = -barW / 2;
    const y0 = -barH / 2;

    ctx.save();
    fillRoundedRect(ctx, x0, y0 + 2.5 * unit, barW, barH, 10 * unit);
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.fill();
    fillRoundedRect(ctx, x0, y0, barW, barH, 10 * unit);
    ctx.fillStyle = theme.bg;
    ctx.fill();
    ctx.lineWidth = Math.max(1.2, 2 * unit);
    ctx.strokeStyle = theme.border;
    ctx.stroke();

    ctx.clip();

    let trackStartX = x0 + 14 * unit;
    if (hasMedia && media) {
      drawAnimatedAdMedia(
        ctx,
        media,
        mw,
        mh,
        x0 + 8 * unit,
        -thumb / 2,
        thumb,
        thumb,
        6 * unit,
        ad.imageAnimation || "none",
        activeElapsedSec,
        unit
      );
      trackStartX = x0 + thumb + 18 * unit;
    }

    if (badge) {
      ctx.font = `700 ${Math.round(22 * unit)}px 'Kantumruy Pro', sans-serif`;
      const bw = ctx.measureText(badge).width + 26 * unit;
      fillRoundedRect(ctx, trackStartX - 4 * unit, y0 + 8 * unit, bw, barH - 16 * unit, 6 * unit);
      ctx.fillStyle = theme.accentBg;
      ctx.fill();
      ctx.fillStyle = theme.accentText;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(badge, trackStartX - 4 * unit + bw / 2, 0);
      trackStartX += bw + 12 * unit;
    }

    const tickerStr = [headline, subtext, cta ? `[ ${cta} ]` : ""]
      .filter(Boolean)
      .join("   •   ");
    ctx.font = `600 ${Math.round(25 * unit)}px 'Kantumruy Pro', sans-serif`;
    const textW = ctx.measureText(tickerStr).width;
    const trackW = x0 + barW - trackStartX - 12 * unit;
    const cycleSec = 16;
    const progress = (elapsedSec % cycleSec) / cycleSec;
    const scrollX = trackStartX + trackW - progress * (trackW + textW);

    ctx.save();
    ctx.beginPath();
    ctx.rect(trackStartX, y0, Math.max(40, trackW), barH);
    ctx.clip();
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = theme.text;
    ctx.fillText(tickerStr, scrollX, 0);
    ctx.restore();

    if (motion.shimmerT >= 0) {
      drawShimmerSweep(ctx, x0, y0, barW, barH, motion.shimmerT);
    }

    ctx.restore();
    ctx.restore();
    return;
  }

  if (ad.layout === "corner_card") {
    const pad = 16 * unit;
    const imgSize = hasMedia ? 88 * unit * imgScale : 0;
    const extraW = Math.max(0, imgSize - 88 * unit);
    const cardW = Math.min(canvasW * 0.72, 470 * unit + extraW);
    const textColW = cardW - pad * 2 - (hasMedia ? imgSize + 14 * unit : 0);
    const cardH = Math.max(hasMedia ? imgSize + pad * 2 : 0, 128 * unit);
    const x0 = -cardW / 2;
    const y0 = -cardH / 2;

    fillRoundedRect(ctx, x0, y0 + 3 * unit, cardW, cardH, 16 * unit);
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.fill();
    fillRoundedRect(ctx, x0, y0, cardW, cardH, 16 * unit);
    ctx.fillStyle = theme.bg;
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, 2.2 * unit);
    ctx.strokeStyle = theme.border;
    ctx.stroke();

    if (motion.shimmerT >= 0) {
      ctx.save();
      fillRoundedRect(ctx, x0, y0, cardW, cardH, 16 * unit);
      ctx.clip();
      drawShimmerSweep(ctx, x0, y0, cardW, cardH, motion.shimmerT);
      ctx.restore();
    }

    let tx = x0 + pad;
    if (hasMedia && media) {
      drawAnimatedAdMedia(
        ctx,
        media,
        mw,
        mh,
        x0 + pad,
        -imgSize / 2,
        imgSize,
        imgSize,
        10 * unit,
        ad.imageAnimation || "none",
        activeElapsedSec,
        unit
      );
      tx += imgSize + 14 * unit;
    }

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    let cyCursor = y0 + pad;

    if (badge) {
      ctx.font = `700 ${Math.round(18 * unit)}px 'Kantumruy Pro', sans-serif`;
      const bw = Math.min(textColW, ctx.measureText(badge).width + 18 * unit);
      fillRoundedRect(ctx, tx, cyCursor, bw, 26 * unit, 6 * unit);
      ctx.fillStyle = theme.accentBg;
      ctx.fill();
      ctx.fillStyle = theme.accentText;
      ctx.textBaseline = "middle";
      ctx.fillText(badge, tx + 9 * unit, cyCursor + 13 * unit, bw - 12 * unit);
      cyCursor += 32 * unit;
    }

    if (headline) {
      ctx.font = `700 ${Math.round(24 * unit)}px 'Kantumruy Pro', sans-serif`;
      ctx.fillStyle = theme.text;
      ctx.textBaseline = "top";
      ctx.fillText(headline, tx, cyCursor, textColW);
      cyCursor += 30 * unit;
    }

    if (subtext) {
      ctx.font = `500 ${Math.round(19 * unit)}px 'Kantumruy Pro', sans-serif`;
      ctx.fillStyle = theme.subtext;
      ctx.fillText(subtext, tx, cyCursor, textColW);
    }

    if (cta) {
      ctx.font = `700 ${Math.round(18 * unit)}px 'Kantumruy Pro', sans-serif`;
      const cw = Math.min(textColW, ctx.measureText(cta).width + 24 * unit);
      const ch = 28 * unit;
      const cxBtn = x0 + cardW - pad - cw;
      const cyBtn = y0 + cardH - pad - ch;
      fillRoundedRect(ctx, cxBtn, cyBtn, cw, ch, 7 * unit);
      ctx.fillStyle = theme.accentBg;
      ctx.fill();
      ctx.fillStyle = theme.accentText;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(cta, cxBtn + cw / 2, cyBtn + ch / 2);
    }

    ctx.restore();
    return;
  }

  // Standard Wide Broadcast Strip ("lower_strip" or "top_ribbon")
  const isRibbon = ad.layout === "top_ribbon";
  const stripW = Math.min(canvasW * 0.94, 1320 * unit);
  const baseThumb = (isRibbon ? 54 : 76) * unit;
  const thumbSize = hasMedia ? baseThumb * imgScale : 0;
  const stripH = Math.max((isRibbon ? 74 : 96) * unit, hasMedia ? thumbSize + 20 * unit : 0);
  const padX = 18 * unit;
  const x0 = -stripW / 2;
  const y0 = -stripH / 2;

  fillRoundedRect(ctx, x0, y0 + 3 * unit, stripW, stripH, (isRibbon ? 12 : 16) * unit);
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.fill();
  fillRoundedRect(ctx, x0, y0, stripW, stripH, (isRibbon ? 12 : 16) * unit);
  ctx.fillStyle = theme.bg;
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, 2 * unit);
  ctx.strokeStyle = theme.border;
  ctx.stroke();

  if (motion.shimmerT >= 0) {
    ctx.save();
    fillRoundedRect(ctx, x0, y0, stripW, stripH, (isRibbon ? 12 : 16) * unit);
    ctx.clip();
    drawShimmerSweep(ctx, x0, y0, stripW, stripH, motion.shimmerT);
    ctx.restore();
  }

  let leftCursor = x0 + padX;
  if (hasMedia && media) {
    drawAnimatedAdMedia(
      ctx,
      media,
      mw,
      mh,
      leftCursor,
      -thumbSize / 2,
      thumbSize,
      thumbSize,
      10 * unit,
      ad.imageAnimation || "none",
      activeElapsedSec,
      unit
    );
    leftCursor += thumbSize + 16 * unit;
  }

  let rightLimit = x0 + stripW - padX;
  if (cta) {
    ctx.font = `700 ${Math.round((isRibbon ? 22 : 24) * unit)}px 'Kantumruy Pro', sans-serif`;
    const ctaW = Math.min(stripW * 0.28, ctx.measureText(cta).width + 34 * unit);
    const ctaH = stripH - 30 * unit;
    const ctaX = x0 + stripW - padX - ctaW;
    const ctaY = -ctaH / 2;
    fillRoundedRect(ctx, ctaX, ctaY, ctaW, ctaH, 10 * unit);
    ctx.fillStyle = theme.accentBg;
    ctx.fill();
    ctx.fillStyle = theme.accentText;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(cta, ctaX + ctaW / 2, 0, ctaW - 14 * unit);
    rightLimit = ctaX - 16 * unit;
  }

  const maxTextW = Math.max(80 * unit, rightLimit - leftCursor);
  ctx.textAlign = "left";

  if (isRibbon) {
    let textX = leftCursor;
    if (badge) {
      ctx.font = `700 ${Math.round(20 * unit)}px 'Kantumruy Pro', sans-serif`;
      const bw = Math.min(maxTextW * 0.36, ctx.measureText(badge).width + 22 * unit);
      fillRoundedRect(ctx, textX, -15 * unit, bw, 30 * unit, 6 * unit);
      ctx.fillStyle = theme.accentBg;
      ctx.fill();
      ctx.fillStyle = theme.accentText;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(badge, textX + bw / 2, 0, bw - 10 * unit);
      textX += bw + 14 * unit;
      ctx.textAlign = "left";
    }
    const ribbonLine = [headline, subtext].filter(Boolean).join(" · ");
    if (ribbonLine) {
      ctx.font = `600 ${Math.round(25 * unit)}px 'Kantumruy Pro', sans-serif`;
      ctx.fillStyle = theme.text;
      ctx.textBaseline = "middle";
      ctx.fillText(ribbonLine, textX, 0, Math.max(60 * unit, rightLimit - textX));
    }
  } else {
    let topX = leftCursor;
    const topY = subtext ? -16 * unit : 0;
    if (badge) {
      ctx.font = `700 ${Math.round(19 * unit)}px 'Kantumruy Pro', sans-serif`;
      const bw = Math.min(maxTextW * 0.35, ctx.measureText(badge).width + 20 * unit);
      fillRoundedRect(ctx, topX, topY - 14 * unit, bw, 28 * unit, 6 * unit);
      ctx.fillStyle = theme.accentBg;
      ctx.fill();
      ctx.fillStyle = theme.accentText;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(badge, topX + bw / 2, topY, bw - 10 * unit);
      topX += bw + 12 * unit;
      ctx.textAlign = "left";
    }
    if (headline) {
      ctx.font = `700 ${Math.round(27 * unit)}px 'Kantumruy Pro', sans-serif`;
      ctx.fillStyle = theme.text;
      ctx.textBaseline = "middle";
      ctx.fillText(headline, topX, topY, Math.max(60 * unit, rightLimit - topX));
    }
    if (subtext) {
      ctx.font = `500 ${Math.round(21 * unit)}px 'Kantumruy Pro', sans-serif`;
      ctx.fillStyle = theme.subtext;
      ctx.textBaseline = "middle";
      ctx.fillText(subtext, leftCursor, 21 * unit, maxTextW);
    }
  }

  ctx.restore();
}
