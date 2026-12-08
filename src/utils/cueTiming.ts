import type { DramaCue } from "../types/drama";

export const DEFAULT_CUE_GAP_SEC = 0.08;
export const MIN_CUE_DURATION_SEC = 0.45;

export interface OverlapSummary {
  overlappingIds: Set<string>;
  overlapCount: number;
  firstOverlapCueId: string | null;
}

/**
 * Detects spoken cues whose timeline intervals collide or leave less than minGapSec.
 */
export function findOverlappingCueIds(
  cues: DramaCue[],
  minGapSec = 0.02
): OverlapSummary {
  const overlappingIds = new Set<string>();
  if (cues.length < 2) {
    return { overlappingIds, overlapCount: 0, firstOverlapCueId: null };
  }

  const sorted = [...cues].sort((a, b) => a.startSec - b.startSec || a.endSec - b.endSec);
  let overlapPairs = 0;
  let firstOverlapCueId: string | null = null;

  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i];
    const aEnd = a.endSec;
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j];
      if (b.startSec >= aEnd - minGapSec) break;
      overlappingIds.add(a.id);
      overlappingIds.add(b.id);
      overlapPairs++;
      if (!firstOverlapCueId) firstOverlapCueId = b.id;
    }
  }

  return {
    overlappingIds,
    overlapCount: overlappingIds.size > 0 ? Math.max(overlapPairs, overlappingIds.size) : 0,
    firstOverlapCueId,
  };
}

/**
 * Clamps drag/stretch timing live so the dragged cue never overlaps any other cue.
 */
export function smartClampCueDrag(
  cues: DramaCue[],
  cueId: string,
  desiredStart: number,
  desiredEnd: number,
  mode: "move" | "stretch-left" | "stretch-right",
  durationSec: number,
  gapSec = 0.06
): { startSec: number; endSec: number } {
  const others = cues
    .filter((c) => c.id !== cueId)
    .sort((a, b) => a.startSec - b.startSec || a.endSec - b.endSec);

  const current = cues.find((c) => c.id === cueId);
  const safeDur = Math.max(durationSec, 12);

  if (!current || others.length === 0) {
    const s = Math.max(0, Math.min(safeDur - MIN_CUE_DURATION_SEC, desiredStart));
    const e = Math.max(s + MIN_CUE_DURATION_SEC, Math.min(safeDur, desiredEnd));
    return { startSec: Number(s.toFixed(2)), endSec: Number(e.toFixed(2)) };
  }

  if (mode === "stretch-left") {
    const prev = [...others].reverse().find((c) => c.endSec <= current.endSec - MIN_CUE_DURATION_SEC + 0.02);
    const minStart = prev ? Math.min(current.endSec - MIN_CUE_DURATION_SEC, prev.endSec + gapSec) : 0;
    const clampedStart = Math.max(minStart, Math.min(current.endSec - MIN_CUE_DURATION_SEC, desiredStart));
    return {
      startSec: Number(clampedStart.toFixed(2)),
      endSec: Number(current.endSec.toFixed(2)),
    };
  }

  if (mode === "stretch-right") {
    const next = others.find((c) => c.startSec >= current.startSec + MIN_CUE_DURATION_SEC - 0.02);
    const maxEnd = next ? Math.max(current.startSec + MIN_CUE_DURATION_SEC, next.startSec - gapSec) : safeDur;
    const clampedEnd = Math.min(maxEnd, Math.max(current.startSec + MIN_CUE_DURATION_SEC, desiredEnd));
    return {
      startSec: Number(current.startSec.toFixed(2)),
      endSec: Number(clampedEnd.toFixed(2)),
    };
  }

  // mode === "move": find valid non-overlapping free intervals >= cue length
  const len = Math.max(MIN_CUE_DURATION_SEC, desiredEnd - desiredStart);
  const intervals: Array<{ minStart: number; maxStart: number }> = [];

  let cursor = 0;
  for (const other of others) {
    const gapEnd = other.startSec - gapSec;
    if (gapEnd - cursor >= len) {
      intervals.push({ minStart: cursor, maxStart: gapEnd - len });
    }
    cursor = Math.max(cursor, other.endSec + gapSec);
  }
  const tailLimit = Math.max(safeDur, cursor + len);
  if (tailLimit - cursor >= len) {
    intervals.push({ minStart: cursor, maxStart: tailLimit - len });
  }

  if (intervals.length === 0) {
    return { startSec: current.startSec, endSec: current.endSec };
  }

  let bestStart = intervals[0].minStart;
  let bestDist = Infinity;

  for (const iv of intervals) {
    const candidate = Math.max(iv.minStart, Math.min(iv.maxStart, desiredStart));
    const dist = Math.abs(candidate - desiredStart);
    if (dist < bestDist) {
      bestDist = dist;
      bestStart = candidate;
    }
  }

  return {
    startSec: Number(bestStart.toFixed(2)),
    endSec: Number((bestStart + len).toFixed(2)),
  };
}

/**
 * Resolves overlapping cues cleanly while keeping each cue's start time anchored
 * to the video's original dialogue onset so dubbed speech stays synced with actor
 * lip/action movements. When `fitToDubDuration` is enabled, cues only expand into
 * unused silent gaps before the next cue (never pushing later actors out of sync).
 */
export function resolveAllCueOverlaps(
  cues: DramaCue[],
  durationSec: number,
  options?: {
    gapSec?: number;
    fitToDubDuration?: boolean;
  }
): { cues: DramaCue[]; maxEndSec: number; adjustedCount: number } {
  if (cues.length === 0) {
    return { cues: [], maxEndSec: durationSec, adjustedCount: 0 };
  }

  const gapSec = options?.gapSec ?? DEFAULT_CUE_GAP_SEC;
  const fitToDub = Boolean(options?.fitToDubDuration);

  const indexed = cues.map((cue, idx) => ({ cue, idx }));
  indexed.sort((a, b) => a.cue.startSec - b.cue.startSec || a.idx - b.idx);

  const origStarts = indexed.map(({ cue }) => cue.startSec);
  const origEnds = indexed.map(({ cue }) => cue.endSec);
  const arranged = indexed.map(({ cue }) => ({ ...cue }));

  // Pass 1: Fix any actual overlaps from raw transcription while preserving each cue's startSec anchor
  for (let i = 0; i < arranged.length; i++) {
    const cur = arranged[i];
    const cueLen = Math.max(MIN_CUE_DURATION_SEC, cur.endSec - cur.startSec);
    let nextStart = Math.max(0, cur.startSec);

    if (i > 0) {
      const prev = arranged[i - 1];
      const minAllowedStart = prev.endSec + gapSec;
      if (nextStart < minAllowedStart) {
        const prevMinEnd = prev.startSec + MIN_CUE_DURATION_SEC;
        const targetPrevEnd = nextStart - gapSec;
        if (targetPrevEnd >= prevMinEnd) {
          prev.endSec = Number(targetPrevEnd.toFixed(2));
        } else {
          prev.endSec = Number(prevMinEnd.toFixed(2));
          nextStart = prev.endSec + gapSec;
        }
      }
    }

    cur.startSec = Number(nextStart.toFixed(2));
    cur.endSec = Number(Math.max(nextStart + MIN_CUE_DURATION_SEC, nextStart + cueLen).toFixed(2));
  }

  // Pass 2: If fitToDubDuration is enabled, expand each cue only into the free silent gap
  // before the next cue (and within durationSec) — never shifting subsequent cues later!
  if (fitToDub) {
    const safeTimelineEnd = Math.max(durationSec, ...arranged.map((c) => c.endSec));
    for (let i = 0; i < arranged.length; i++) {
      const cur = arranged[i];
      if (!cur.dubDurationSec || cur.dubDurationSec <= MIN_CUE_DURATION_SEC) continue;

      const maxAllowedEnd =
        i < arranged.length - 1
          ? Math.max(cur.endSec, arranged[i + 1].startSec - gapSec)
          : Math.max(cur.endSec, safeTimelineEnd);

      const desiredEnd = cur.startSec + cur.dubDurationSec;
      const clampedEnd = Math.min(maxAllowedEnd, Math.max(cur.endSec, desiredEnd));
      cur.endSec = Number(Math.max(cur.startSec + MIN_CUE_DURATION_SEC, clampedEnd).toFixed(2));
    }
  }

  let adjustedCount = 0;
  for (let i = 0; i < arranged.length; i++) {
    if (
      Math.abs(arranged[i].startSec - origStarts[i]) > 0.01 ||
      Math.abs(arranged[i].endSec - origEnds[i]) > 0.01
    ) {
      adjustedCount++;
    }
  }

  const maxEndSec = Math.max(
    durationSec,
    ...arranged.map((c) => c.endSec)
  );

  return {
    cues: arranged,
    maxEndSec: Number(maxEndSec.toFixed(2)),
    adjustedCount,
  };
}

/**
 * Stretches a single cue to match its ApsaraVox dubbed duration and cleanly ripples
 * subsequent cues forward if anti-overlap is active.
 */
export function stretchCueWithoutOverlap(
  cues: DramaCue[],
  cueId: string,
  durationSec: number,
  antiOverlap: boolean,
  gapSec = DEFAULT_CUE_GAP_SEC
): { cues: DramaCue[]; maxEndSec: number } {
  const stretched = cues.map((c) => {
    if (c.id !== cueId || !c.dubDurationSec) return c;
    return {
      ...c,
      endSec: Number(
        Math.max(c.startSec + MIN_CUE_DURATION_SEC, c.startSec + c.dubDurationSec).toFixed(2)
      ),
    };
  });

  if (!antiOverlap) {
    const maxEndSec = Math.max(durationSec, ...stretched.map((c) => c.endSec + 0.5));
    return { cues: stretched, maxEndSec };
  }

  const res = resolveAllCueOverlaps(stretched, durationSec, {
    gapSec,
    fitToDubDuration: false,
  });
  return { cues: res.cues, maxEndSec: res.maxEndSec };
}
