import type { LogoAnimationStyle, LogoOverlayConfig, LogoShapeStyle } from "../types/drama";

export function getLogoAnimationClass(animation: LogoAnimationStyle): string {
  switch (animation) {
    case "float":
      return "animate-logo-float";
    case "pulse":
      return "animate-logo-pulse";
    case "spin":
      return "animate-logo-spin";
    case "bounce":
      return "animate-logo-bounce";
    case "swing":
      return "animate-logo-swing";
    case "shimmer":
      return "animate-logo-shimmer";
    default:
      return "";
  }
}

export function traceLogoShapePath(
  ctx: CanvasRenderingContext2D,
  shape: LogoShapeStyle,
  half: number
) {
  ctx.beginPath();
  if (shape === "circle") {
    ctx.arc(0, 0, half, 0, Math.PI * 2);
  } else if (shape === "diamond") {
    ctx.moveTo(0, -half);
    ctx.lineTo(half, 0);
    ctx.lineTo(0, half);
    ctx.lineTo(-half, 0);
    ctx.closePath();
  } else if (shape === "rounded" || shape === "badge") {
    const r = half * (shape === "badge" ? 0.56 : 0.44);
    const x = -half;
    const y = -half;
    const w = half * 2;
    const h = half * 2;
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  } else {
    ctx.rect(-half, -half, half * 2, half * 2);
  }
}

export function drawLogoOnCanvas(
  ctx: CanvasRenderingContext2D,
  logo: LogoOverlayConfig,
  img: HTMLImageElement | null,
  canvasW: number,
  canvasH: number,
  elapsedSec: number
) {
  if (!logo.enabled) return;
  const hasImg = Boolean(img && img.naturalWidth > 0 && img.naturalHeight > 0);
  const label = logo.brandText.trim();
  if (!hasImg && !label) return;

  const shortEdge = Math.min(canvasW, canvasH);
  const unit = shortEdge / 1080;
  const size = Math.max(24, (logo.sizePct / 100) * shortEdge);
  const half = size / 2;
  const cx = (logo.xPct / 100) * canvasW;
  const cy = (logo.yPct / 100) * canvasH;

  // Frame-accurate animation transform matching CSS keyframes
  let offsetY = 0;
  let scaleX = 1;
  let scaleY = 1;
  let rotRad = 0;
  let shimmerT = -1;

  if (logo.animation === "float") {
    offsetY = Math.sin((elapsedSec / 2.8) * Math.PI * 2) * (-6 * unit * 1.4);
  } else if (logo.animation === "pulse") {
    const s = 1 + 0.08 * (0.5 - 0.5 * Math.cos((elapsedSec / 2.1) * Math.PI * 2));
    scaleX = s;
    scaleY = s;
  } else if (logo.animation === "spin") {
    rotRad = ((elapsedSec % 7) / 7) * Math.PI * 2;
  } else if (logo.animation === "bounce") {
    const p = (elapsedSec % 1.8) / 1.8;
    if (p < 0.3) {
      const k = Math.sin((p / 0.3) * (Math.PI / 2));
      offsetY = -14 * unit * k;
      scaleX = 1 + 0.04 * k;
      scaleY = 1 - 0.03 * k;
    } else if (p < 0.55) {
      const k = (p - 0.3) / 0.25;
      offsetY = -14 * unit * (1 - k);
      scaleX = 1 - 0.03 * k;
      scaleY = 1 + 0.03 * k;
    } else if (p < 0.75) {
      const k = Math.sin(((p - 0.55) / 0.2) * Math.PI);
      offsetY = -5 * unit * k;
    }
  } else if (logo.animation === "swing") {
    rotRad = Math.sin((elapsedSec / 2.6) * Math.PI * 2) * ((7 * Math.PI) / 180);
  } else if (logo.animation === "shimmer") {
    const p = (elapsedSec % 2.6) / 2.6;
    if (p < 0.55) {
      shimmerT = p / 0.55; // 0..1 sweep
    }
  }

  ctx.save();
  ctx.globalAlpha = Math.min(1, Math.max(0.15, logo.opacity));
  ctx.translate(cx, cy + offsetY);
  ctx.rotate(rotRad);
  ctx.scale(scaleX, scaleY);

  const renderShapeFrame = () => {
    // Backdrop for badge/framed shapes or text-only logo
    if (logo.shape === "badge" || (!hasImg && logo.shape !== "original")) {
      ctx.save();
      traceLogoShapePath(ctx, logo.shape, half);
      ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
      ctx.translate(0, 3 * unit);
      ctx.fill();
      ctx.translate(0, -3 * unit);
      ctx.fillStyle =
        logo.shape === "badge" ? "rgba(15, 20, 30, 0.86)" : "rgba(15, 20, 30, 0.72)";
      ctx.fill();
      ctx.restore();
    }

    if (hasImg && img) {
      ctx.save();
      if (logo.shape !== "original") {
        traceLogoShapePath(ctx, logo.shape, half);
        ctx.clip();
      }

      const iw = img.naturalWidth;
      const ih = img.naturalHeight;
      if (logo.shape === "original") {
        const aspect = iw / ih;
        const drawW = aspect >= 1 ? size : size * aspect;
        const drawH = aspect >= 1 ? size / aspect : size;
        ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
      } else {
        const innerPad = logo.shape === "badge" ? size * 0.1 : 0;
        const box = size - innerPad * 2;
        const coverScale = Math.max(box / iw, box / ih);
        const drawW = iw * coverScale;
        const drawH = ih * coverScale;
        ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
      }

      if (shimmerT >= 0) {
        const sx = -size + shimmerT * (size * 2.2);
        const grad = ctx.createLinearGradient(sx - half * 0.5, -half, sx + half * 0.5, half);
        grad.addColorStop(0, "rgba(255,255,255,0)");
        grad.addColorStop(0.5, "rgba(255,255,255,0.45)");
        grad.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = grad;
        ctx.fillRect(-half, -half, size, size);
      }
      ctx.restore();
    } else if (label) {
      // Styled emblem text when user uses brand text without uploading an image
      ctx.save();
      if (logo.shape !== "original") {
        traceLogoShapePath(ctx, logo.shape, half);
        ctx.clip();
      }
      const monogram = label.slice(0, 3).toUpperCase();
      ctx.font = `700 ${Math.round(size * 0.34)}px 'Outfit', 'Kantumruy Pro', sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = logo.textColor || "#FCD34D";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "rgba(0,0,0,0.85)";
      ctx.lineWidth = Math.max(2, 3 * unit);
      ctx.strokeText(monogram, 0, 0);
      ctx.fillText(monogram, 0, 0);

      if (shimmerT >= 0) {
        const sx = -size + shimmerT * (size * 2.2);
        const grad = ctx.createLinearGradient(sx - half * 0.5, -half, sx + half * 0.5, half);
        grad.addColorStop(0, "rgba(255,255,255,0)");
        grad.addColorStop(0.5, "rgba(255,255,255,0.45)");
        grad.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = grad;
        ctx.fillRect(-half, -half, size, size);
      }
      ctx.restore();
    }

    // Crisp rim border for framed shapes
    if (logo.shape !== "original") {
      ctx.save();
      traceLogoShapePath(ctx, logo.shape, half);
      ctx.lineWidth = Math.max(1.5, (logo.shape === "badge" ? 2.6 : 1.8) * unit);
      ctx.strokeStyle =
        logo.shape === "badge"
          ? "rgba(251, 191, 36, 0.85)"
          : "rgba(255, 255, 255, 0.45)";
      ctx.stroke();
      ctx.restore();
    }
  };

  renderShapeFrame();

  // Brand text caption underneath the logo mark (or solo text if shape === "original" & !hasImg)
  if (label && (hasImg || label.length > 3)) {
    const fontSize = Math.max(12, Math.round(size * 0.22));
    ctx.font = `700 ${fontSize}px 'Kantumruy Pro', 'Outfit', sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = logo.textColor || "#FCD34D";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(0, 0, 0, 0.9)";
    ctx.lineWidth = Math.max(2.5, 4 * unit);
    ctx.strokeText(label, 0, half + 6 * unit);
    ctx.fillText(label, 0, half + 6 * unit);
  }

  ctx.restore();
}
