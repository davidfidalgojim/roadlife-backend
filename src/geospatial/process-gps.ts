export type Coordinate = [number, number];
export type Sample = {
  sequenceNumber: number; timestamp: string; latitude: number; longitude: number;
  altitude?: number | null; speed?: number | null; speedAccuracy?: number | null;
  horizontalAccuracy?: number | null; verticalAccuracy?: number | null;
  bearing?: number | null; bearingAccuracy?: number | null;
};
export type Pause = { startedAt: string; finishedAt: string };
export type GpsGap = { before: Sample; after: Sample; seconds: number };

export function haversine(a: Coordinate, b: Coordinate): number {
  const rad = Math.PI / 180;
  const h = Math.sin((b[1] - a[1]) * rad / 2) ** 2 +
    Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin((b[0] - a[0]) * rad / 2) ** 2;
  return 12742017.6 * Math.asin(Math.sqrt(Math.max(0, Math.min(1, h))));
}

export function coordinate(point: Sample): Coordinate {
  return [point.longitude, point.latitude];
}

const gapSeconds = 12;

function reliableStopped(sample: Sample): boolean {
  return sample.speed != null && sample.speed <= .35 &&
    sample.speedAccuracy != null && sample.speedAccuracy > 0 && sample.speedAccuracy <= .5;
}

export function processGps(samples: Sample[], pauses: Pause[], startedAt: Date, finishedAt: Date) {
  const startTime = startedAt.getTime();
  const finishTime = finishedAt.getTime();
  const limits = pauses.map(pause => [Date.parse(pause.startedAt), Date.parse(pause.finishedAt)] as const);
  const elapsed = Math.max(0, (finishTime - startTime) / 1000);
  const paused = limits.reduce((total, [start, end]) => total +
    Math.max(0, Math.min(end, finishTime) - Math.max(start, startTime)) / 1000, 0);
  const raw: Coordinate[][] = [];
  const validated: Sample[][] = [];
  const gaps: GpsGap[] = [];
  const quality: { seq: number; reason: string }[] = [];
  let previousOriginal: Sample | undefined;
  let previous: Sample | undefined;
  let distanceAnchor: Sample | undefined;
  let previousTime = -Infinity;
  let pauseIndex = 0;
  let breakAfterPause = false;
  let altAnchor: number | null = null;
  let distance = 0, moving = 0, gain = 0, loss = 0, unknown = 0;
  let validAltitudes = 0, altitudePairs = 0, speedCount = 0, gapCount = 0;
  let minAltitude: number | null = null, maxAltitude: number | null = null, maxSpeed: number | null = null;
  const maxAccuracy = Number(process.env.GPS_FILTER_MAX_ACCURACY_METERS ?? 35) || 35;

  function recordUnknown(from: number, to: number) {
    const start = Math.max(from, startTime);
    const end = Math.min(to, finishTime);
    if (end <= start) return;
    const excluded = limits.reduce((ms, [a, b]) =>
      ms + Math.max(0, Math.min(b, end) - Math.max(a, start)), 0);
    const seconds = (end - start - excluded) / 1000;
    if (seconds > 0) {
      unknown += seconds;
      gapCount++;
    }
  }

  for (const sample of samples) {
    const time = Date.parse(sample.timestamp);
    const previousTs = previous ? previousTime : startTime;
    let overlapsPause = false;
    while (limits[pauseIndex] && limits[pauseIndex][1] <= time) {
      if (limits[pauseIndex][1] > previousTs) overlapsPause = true;
      pauseIndex++;
    }
    const inPause = Boolean(limits[pauseIndex] && limits[pauseIndex][0] <= time && time < limits[pauseIndex][1]);
    const originalGap = previousOriginal ? (time - Date.parse(previousOriginal.timestamp)) / 1000 : 0;
    if (!previousOriginal || originalGap > gapSeconds || originalGap <= 0 || inPause || overlapsPause ||
      Math.abs(previousOriginal.longitude - sample.longitude) > 180) raw.push([]);
    raw.at(-1)?.push(coordinate(sample));
    previousOriginal = sample;
    breakAfterPause ||= inPause || overlapsPause;

    const rejection = inPause ? 'pause' :
      !Number.isFinite(time) || time <= previousTime || time < startTime - 2000 || time > finishTime + 2000 ? 'timestamp' :
      sample.horizontalAccuracy == null || sample.horizontalAccuracy <= 0 || sample.horizontalAccuracy > maxAccuracy ? 'accuracy' : null;
    if (rejection) {
      quality.push({ seq: sample.sequenceNumber, reason: rejection });
      continue;
    }

    const gap = (time - previousTs) / 1000;
    const crossesDateLine = previous && Math.abs(previous.longitude - sample.longitude) > 180;
    const split = !previous || gap > gapSeconds || breakAfterPause || crossesDateLine;
    if (previous && !split && haversine(coordinate(previous), coordinate(sample)) / gap > 75) {
      quality.push({ seq: sample.sequenceNumber, reason: 'outlier' });
      continue;
    }
    if (split) {
      if (gap > gapSeconds) recordUnknown(previousTs, time);
      if (previous && gap > gapSeconds && !breakAfterPause && !crossesDateLine) {
        gaps.push({ before: previous, after: sample, seconds: gap });
      }
      validated.push([]);
      distanceAnchor = sample;
      altAnchor = null;
    } else if (distanceAnchor) {
      // Keep short steps until their cumulative displacement clears GPS jitter.
      const displacement = haversine(coordinate(distanceAnchor), coordinate(sample));
      const accuracy = Math.max(distanceAnchor.horizontalAccuracy ?? 35, sample.horizontalAccuracy ?? 35);
      const threshold = Math.max(3, Math.min(12, accuracy * .8));
      if (reliableStopped(sample) && displacement < threshold * 1.5) {
        distanceAnchor = sample;
      } else if (displacement >= threshold) {
        distance += displacement;
        moving += Math.min((time - Date.parse(distanceAnchor.timestamp)) / 1000, displacement / .5);
        distanceAnchor = sample;
      }
    }

    quality.push({ seq: sample.sequenceNumber, reason: split && previous ? 'gap_start' : 'accepted' });
    validated.at(-1)?.push(sample);
    previous = sample;
    previousTime = time;
    breakAfterPause = false;
    const altitude = sample.altitude;
    if (altitude != null && sample.verticalAccuracy != null && sample.verticalAccuracy > 0 && sample.verticalAccuracy <= 12) {
      validAltitudes++;
      minAltitude = Math.min(minAltitude ?? altitude, altitude);
      maxAltitude = Math.max(maxAltitude ?? altitude, altitude);
      if (altAnchor != null) {
        altitudePairs++;
        if (Math.abs(altitude - altAnchor) >= 5) {
          gain += Math.max(0, altitude - altAnchor);
          loss += Math.max(0, altAnchor - altitude);
          altAnchor = altitude;
        }
      } else {
        altAnchor = altitude;
      }
    }
    if (sample.speed != null && sample.speed <= 75 && sample.speedAccuracy != null && sample.speedAccuracy <= 3) {
      speedCount++;
      maxSpeed = Math.max(maxSpeed ?? 0, sample.speed);
    }
  }
  if (!previous || (finishTime - previousTime) / 1000 > gapSeconds) {
    recordUnknown(previous ? previousTime : startTime, finishTime);
  }
  return {
    raw: raw.filter(chunk => chunk.length >= 2),
    validated: validated.filter(chunk => chunk.length >= 2),
    quality,
    gaps,
    stats: {
      distanceMeters: distance, elapsedTimeSeconds: elapsed, movingTimeSeconds: Math.min(moving, Math.max(0, elapsed - unknown - paused)),
      pausedTimeSeconds: paused, unknownTimeSeconds: unknown, gpsGapCount: gapCount, gpsPointCount: samples.length,
      acceptedPointCount: quality.filter(point => ['accepted', 'gap_start'].includes(point.reason)).length,
      averageSpeedMetersPerSecond: moving > 0 ? distance / moving : null,
      maxSpeedMetersPerSecond: speedCount >= 3 ? maxSpeed : null,
      minAltitudeMeters: validAltitudes >= 3 ? minAltitude : null, maxAltitudeMeters: validAltitudes >= 3 ? maxAltitude : null,
      elevationGainMeters: altitudePairs >= 3 ? gain : null, elevationLossMeters: altitudePairs >= 3 ? loss : null,
    },
  };
}
