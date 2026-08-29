import { readFile, writeFile } from 'node:fs/promises';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';

export async function compareImages(actualPath, baselinePath, diffPath, maxDiffRatio = 0.02) {
  const [actualBuffer, baselineBuffer] = await Promise.all([
    readFile(actualPath),
    readFile(baselinePath)
  ]);
  const actual = PNG.sync.read(actualBuffer);
  const baseline = PNG.sync.read(baselineBuffer);

  if (actual.width !== baseline.width || actual.height !== baseline.height) {
    return {
      passed: false,
      reason: 'dimension-mismatch',
      actual: { width: actual.width, height: actual.height },
      baseline: { width: baseline.width, height: baseline.height }
    };
  }

  const diff = new PNG({ width: actual.width, height: actual.height });
  const differentPixels = pixelmatch(
    actual.data,
    baseline.data,
    diff.data,
    actual.width,
    actual.height,
    { threshold: 0.1 }
  );
  const diffRatio = differentPixels / (actual.width * actual.height);
  await writeFile(diffPath, PNG.sync.write(diff));

  return {
    passed: diffRatio <= maxDiffRatio,
    differentPixels,
    diffRatio,
    maxDiffRatio
  };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [, , actualPath, baselinePath, diffPath, maxDiffRatio] = process.argv;
  if (!actualPath || !baselinePath || !diffPath) {
    console.error('Usage: compare-images.mjs <actual.png> <baseline.png> <diff.png> [maxDiffRatio]');
    process.exit(2);
  }
  const result = await compareImages(
    actualPath,
    baselinePath,
    diffPath,
    maxDiffRatio === undefined ? 0.02 : Number(maxDiffRatio)
  );
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.passed ? 0 : 1);
}
