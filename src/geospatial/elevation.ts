import type { Sample } from './process-gps.js';

type Height = { sequence: number; meters: number; accuracy: number };

function median(values: number[]) {
  values.sort((a, b) => a - b);
  const middle = Math.floor(values.length / 2);
  return values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
}

export function elevationProfile(segments: Sample[][]) {
  const heights: Height[] = [];
  let gain = 0, loss = 0, reliableRuns = 0;
  let run: Height[] = [];

  function finishRun() {
    if (run.length < 3) {
      run = [];
      return;
    }
    const contour = run.map((point, index) => ({
      ...point, meters: index === 0 || index === run.length - 1 ? point.meters :
        median(run.slice(index - 1, index + 2).map(item => item.meters)),
    }));
    for (const point of contour) heights.push(point);
    reliableRuns++;
    const threshold = Math.max(1.5, Math.min(5, median(run.map(point => point.accuracy)) * .4));
    let low = contour[0].meters;
    let high = low;
    let direction = 0;
    for (const { meters } of contour) {
      if (direction === 0) {
        low = Math.min(low, meters);
        high = Math.max(high, meters);
        if (high - low >= threshold) direction = meters === high ? 1 : -1;
      } else if (direction === 1) {
        high = Math.max(high, meters);
        if (high - meters >= threshold) {
          gain += high - low;
          low = meters;
          direction = -1;
        }
      } else {
        low = Math.min(low, meters);
        if (meters - low >= threshold) {
          loss += high - low;
          high = meters;
          direction = 1;
        }
      }
    }
    if (direction === 1) gain += high - low;
    if (direction === -1) loss += high - low;
    run = [];
  }

  for (const segment of segments) {
    for (const point of segment) {
      if (point.altitude == null || !Number.isFinite(point.altitude) ||
          point.verticalAccuracy == null || point.verticalAccuracy <= 0 || point.verticalAccuracy > 12) {
        finishRun();
      } else {
        run.push({ sequence: point.sequenceNumber, meters: point.altitude, accuracy: point.verticalAccuracy });
      }
    }
    finishRun();
  }

  let min: number | null = null;
  let max: number | null = null;
  for (const { meters } of heights) {
    min = Math.min(min ?? meters, meters);
    max = Math.max(max ?? meters, meters);
  }
  return { heights, min, max, gain: reliableRuns ? gain : null, loss: reliableRuns ? loss : null };
}
