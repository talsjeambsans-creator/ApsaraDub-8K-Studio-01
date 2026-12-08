import type React from "react";
import type { TextMaskConfig } from "../types/drama";

let maskMidCanvas: HTMLCanvasElement | null = null;
let maskMidCtx: CanvasRenderingContext2D | null = null;
let maskTinyCanvas: HTMLCanvasElement | null = null;
let maskTinyCtx: CanvasRenderingContext2D | null = null;
let maskWorkCanvas: HTMLCanvasElement | null = null;
let maskWorkCtx: CanvasRenderingContext2D | null = null;
let maskFeatherCanvas: HTMLCanvasElement | null = null;
let maskFeatherKey = "";

export function buildTextMaskEdgeCss(featherPct: number): React.CSSProperties {
  const f = Math.min(48, Math.max(5, featherPct));
  const hGrad = `linear-gradient(to right, transparent 0%, black ${f}%, black ${100 - f}%, transparent 100%)`;
  const vGrad = `linear-gradient(to bottom, transparent 0%, black ${f}%, black ${100 - f}%, transparent 100%)`;
  return {
    maskImage: `${hGrad}, ${vGrad}`,
    WebkitMaskImage: `${hGrad}, ${vGrad}`,
    maskComposite: "intersect",
    WebkitMaskComposite: "source-in",
  };
}

export function drawTextMaskOnCanvas(
  ctx: CanvasRenderingContext2D,
  sourceCanvas: HTMLCanvasElement,
  canvasW: number,
  canvasH: number,
  config?: TextMaskConfig | null
): void {
  if (!config || !config.enabled) return;

  const rawW = (config.widthPct / 100) * canvasW;
  const rawH = (config.heightPct / 100) * canvasH;
  const rawX = (config.xPct / 100) * canvasW - rawW / 2;
  const rawY = (config.yPct / 100) * canvasH - rawH / 2;

  const boxX = Math.max(0, Math.round(rawX));
  const boxY = Math.max(0, Math.round(rawY));
  const boxW = Math.min(canvasW - boxX, Math.round(rawW));
  const boxH = Math.min(canvasH - boxY, Math.round(rawH));
  if (boxW < 8 || boxH < 8) return;

  if (!maskMidCanvas) {
    maskMidCanvas = document.createElement("canvas");
    maskMidCtx = maskMidCanvas.getContext("2d", { alpha: false });
  }
  if (!maskTinyCanvas) {
    maskTinyCanvas = document.createElement("canvas");
    maskTinyCtx = maskTinyCanvas.getContext("2d", { alpha: false });
  }
  if (!maskWorkCanvas) {
    maskWorkCanvas = document.createElement("canvas");
    maskWorkCtx = maskWorkCanvas.getContext("2d", { alpha: true });
  }

  if (!maskMidCtx || !maskTinyCtx || !maskWorkCtx) return;

  const strength = Math.min(36, Math.max(4, config.blurStrength));
  const divisor = 2 + strength * 0.8;
  const tinyW = Math.max(14, Math.round(boxW / divisor));
  const tinyH = Math.max(4, Math.round(boxH / divisor));
  const midW = Math.max(tinyW * 2, Math.min(boxW, tinyW * 3));
  const midH = Math.max(tinyH * 2, Math.min(boxH, tinyH * 3));

  if (maskMidCanvas.width !== midW || maskMidCanvas.height !== midH) {
    maskMidCanvas.width = midW;
    maskMidCanvas.height = midH;
  }
  if (maskTinyCanvas.width !== tinyW || maskTinyCanvas.height !== tinyH) {
    maskTinyCanvas.width = tinyW;
    maskTinyCanvas.height = tinyH;
  }
  if (maskWorkCanvas.width !== boxW || maskWorkCanvas.height !== boxH) {
    maskWorkCanvas.width = boxW;
    maskWorkCanvas.height = boxH;
  }

  const fRatio = Math.min(0.48, Math.max(0.05, config.featherPct / 100));
  const fKey = `${boxW}x${boxH}x${fRatio.toFixed(3)}`;
  if (!maskFeatherCanvas || maskFeatherKey !== fKey) {
    if (!maskFeatherCanvas) {
      maskFeatherCanvas = document.createElement("canvas");
    }
    maskFeatherCanvas.width = boxW;
    maskFeatherCanvas.height = boxH;
    const fCtx = maskFeatherCanvas.getContext("2d", { alpha: true });
    if (fCtx) {
      fCtx.clearRect(0, 0, boxW, boxH);
      const gradH = fCtx.createLinearGradient(0, 0, boxW, 0);
      gradH.addColorStop(0, "rgba(0,0,0,0)");
      gradH.addColorStop(fRatio, "rgba(0,0,0,1)");
      gradH.addColorStop(1 - fRatio, "rgba(0,0,0,1)");
      gradH.addColorStop(1, "rgba(0,0,0,0)");
      fCtx.fillStyle = gradH;
      fCtx.fillRect(0, 0, boxW, boxH);

      fCtx.globalCompositeOperation = "destination-in";
      const gradV = fCtx.createLinearGradient(0, 0, 0, boxH);
      gradV.addColorStop(0, "rgba(0,0,0,0)");
      gradV.addColorStop(fRatio, "rgba(0,0,0,1)");
      gradV.addColorStop(1 - fRatio, "rgba(0,0,0,1)");
      gradV.addColorStop(1, "rgba(0,0,0,0)");
      fCtx.fillStyle = gradV;
      fCtx.fillRect(0, 0, boxW, boxH);
      fCtx.globalCompositeOperation = "source-over";
    }
    maskFeatherKey = fKey;
  }

  // Two-step bilinear downscale smoothly erases original text while preserving local scene palette (<0.2ms)
  maskMidCtx.imageSmoothingEnabled = true;
  maskMidCtx.drawImage(sourceCanvas, boxX, boxY, boxW, boxH, 0, 0, midW, midH);

  maskTinyCtx.imageSmoothingEnabled = true;
  maskTinyCtx.drawImage(maskMidCanvas, 0, 0, midW, midH, 0, 0, tinyW, tinyH);

  maskWorkCtx.globalCompositeOperation = "source-over";
  maskWorkCtx.clearRect(0, 0, boxW, boxH);
  maskWorkCtx.imageSmoothingEnabled = true;
  maskWorkCtx.drawImage(maskTinyCanvas, 0, 0, tinyW, tinyH, 0, 0, boxW, boxH);

  if (maskFeatherCanvas) {
    maskWorkCtx.globalCompositeOperation = "destination-in";
    maskWorkCtx.drawImage(maskFeatherCanvas, 0, 0, boxW, boxH);
    maskWorkCtx.globalCompositeOperation = "source-over";
  }

  ctx.save();
  ctx.globalAlpha = Math.min(1, Math.max(0.1, config.opacity));
  ctx.drawImage(maskWorkCanvas, boxX, boxY, boxW, boxH);
  ctx.restore();
}

export function disposeTextMaskCanvases(): void {
  if (maskMidCanvas) {
    maskMidCanvas.width = 0;
    maskMidCanvas.height = 0;
    maskMidCanvas = null;
    maskMidCtx = null;
  }
  if (maskTinyCanvas) {
    maskTinyCanvas.width = 0;
    maskTinyCanvas.height = 0;
    maskTinyCanvas = null;
    maskTinyCtx = null;
  }
  if (maskWorkCanvas) {
    maskWorkCanvas.width = 0;
    maskWorkCanvas.height = 0;
    maskWorkCanvas = null;
    maskWorkCtx = null;
  }
  if (maskFeatherCanvas) {
    maskFeatherCanvas.width = 0;
    maskFeatherCanvas.height = 0;
    maskFeatherCanvas = null;
    maskFeatherKey = "";
  }
}
