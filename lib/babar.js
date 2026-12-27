import { styleText } from 'node:util';

function clamp(min, max, val) {
  return Math.max(min, Math.min(max, val));
}

function getBounds(points) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  return { minX, maxX, minY, maxY };
}

function bucketPoints(points, numBuckets, minX, diffX) {
  const buckets = Array.from({ length: numBuckets }, () => []);
  if (diffX === 0) {
    for (const point of points) {
      buckets[0].push(point);
    }
    return buckets;
  }

  for (const point of points) {
    const idx = clamp(
      0,
      numBuckets - 1,
      Math.floor(((point[0] - minX) / diffX) * numBuckets)
    );
    buckets[idx].push(point);
  }

  return buckets;
}

function aggregateAvg(buckets) {
  let prev = 0;
  return buckets.map((bucket) => {
    if (bucket.length === 0) return prev;
    let sum = 0;
    for (const [, y] of bucket) sum += y;
    prev = sum / bucket.length;
    return prev;
  });
}

function aggregateSum(buckets) {
  return buckets.map((bucket) => {
    let sum = 0;
    for (const [, y] of bucket) sum += y;
    return sum;
  });
}

function bucketize(points, numBuckets, minX, diffX, height, bucketAgg, minYOpt, maxYOpt) {
  const buckets = bucketPoints(points, numBuckets, minX, diffX);
  const values = bucketAgg === 'sum' ? aggregateSum(buckets) : aggregateAvg(buckets);

  let bktMin = Infinity;
  let bktMax = -Infinity;
  for (const v of values) {
    if (v < bktMin) bktMin = v;
    if (v > bktMax) bktMax = v;
  }

  const min = minYOpt ?? bktMin;
  const max = maxYOpt ?? bktMax;
  const diff = max - min;
  const normalized = values.map((v) =>
    diff === 0 ? 0 : clamp(0, height, ((v - min) / diff) * height)
  );

  return { bkt: normalized, min, max, diff };
}

function drawRowChart(row, buckets, bucketWidth, color, grid) {
  const isAscii = color === 'ascii';
  const fillW = Math.max(1, bucketWidth - 1);
  const gridChar = !isAscii && bucketWidth > 1 ? styleText(grid, '_') : '';

  let line = '';
  for (const v of buckets) {
    if (row > v) {
      line += isAscii ? ' '.repeat(bucketWidth) : styleText(grid, '_'.repeat(bucketWidth));
    } else if (row >= v - 0.25) {
      line += isAscii
        ? ' '.repeat(bucketWidth)
        : styleText(color, '_'.repeat(fillW)) + gridChar;
    } else if (row > v - 0.75) {
      line += isAscii
        ? ' '.repeat(bucketWidth)
        : styleText(color, '▄'.repeat(fillW)) + gridChar;
    } else {
      line += isAscii
        ? 'X'.repeat(bucketWidth)
        : styleText(['inverse', color], ' '.repeat(fillW)) + gridChar;
    }
  }
  return line;
}

export default function babar(points, options = {}) {
  if (!Array.isArray(points) || points.length === 0) {
    return '';
  }

  const {
    caption,
    color = 'cyan',
    grid = 'black',
    width: rawWidth = 80,
    height: rawHeight = 15,
    bucketAgg = 'avg',
  } = options;

  const bounds = getBounds(points);
  const minX = options.minX ?? bounds.minX;
  const maxX = options.maxX ?? bounds.maxX;
  const diffX = maxX - minX;
  const height = Math.max(2, rawHeight - 1 - (caption ? 1 : 0));

  const preliminaryLabelW = Math.max(
    options.labelWidth ?? 0,
    1 + Math.max(String(Math.round(bounds.minY)).length, String(Math.round(bounds.maxY)).length)
  );
  const availableWidth = Math.max(10, rawWidth - preliminaryLabelW);
  const numBuckets = Math.max(1, Math.min(availableWidth, options.buckets ?? 145));
  const bucketWidth = Math.max(1, Math.floor(availableWidth / numBuckets));

  const xFractions =
    options.xFractions ??
    (diffX === 0 ? 0 : Math.round(clamp(0, 8, Math.log10((numBuckets / diffX) * 5))));

  const { bkt, min, max, diff } = bucketize(
    points,
    numBuckets,
    minX,
    diffX,
    height,
    bucketAgg,
    options.minY,
    options.maxY
  );

  const yFractions =
    options.yFractions ??
    (diff === 0 ? 0 : Math.round(clamp(0, 8, Math.log10((height / diff) * 5))));

  const yLabels = [];
  for (let row = 0; row < height; row++) {
    yLabels.push((min + (diff * row) / (height - 1)).toFixed(yFractions));
  }
  const yLabelWidth = Math.max(
    preliminaryLabelW,
    min.toFixed(yFractions).length + 1,
    max.toFixed(yFractions).length + 1
  );

  const chartAreaWidth = numBuckets * bucketWidth;
  let xLabelWidth = 0;
  for (let u = 0; u < numBuckets; u++) {
    const lbl =
      numBuckets === 1
        ? minX.toFixed(xFractions)
        : (minX + (u * diffX) / (numBuckets - 1)).toFixed(xFractions);
    if (lbl.length > xLabelWidth) xLabelWidth = lbl.length;
  }

  let xLabelCount = numBuckets;
  let xLabelStep = 1;
  while (xLabelCount > 1 && xLabelCount * (xLabelWidth + 1) >= chartAreaWidth) {
    xLabelCount = Math.floor(xLabelCount / 2);
    xLabelStep *= 2;
  }

  const lines = [];
  if (caption != null) {
    const title = color === 'ascii' ? caption : styleText('bold', caption);
    lines.push(' '.repeat(yLabelWidth) + title);
  }

  for (let row = height - 1; row >= 0; row--) {
    const rawLabel = row === 0 || yLabels[row] !== yLabels[row - 1] ? yLabels[row] : '';
    const paddedLabel = rawLabel.padStart(yLabelWidth - 1);
    lines.push(`${paddedLabel} ${drawRowChart(row, bkt, bucketWidth, color, grid)}`);
  }

  let xAxis = ' '.repeat(yLabelWidth);
  for (let i = 0; i < xLabelCount; i++) {
    const u = i * xLabelStep;
    const lbl =
      numBuckets === 1
        ? minX.toFixed(xFractions)
        : (minX + (u * diffX) / (numBuckets - 1)).toFixed(xFractions);
    const gap = Math.max(0, bucketWidth * xLabelStep - lbl.length);
    xAxis += lbl + ' '.repeat(gap);
  }
  lines.push(xAxis.trimEnd());

  return lines.join('\n');
}
