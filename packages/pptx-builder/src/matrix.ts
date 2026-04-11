export type Matrix = [a: number, b: number, c: number, d: number, tx: number, ty: number];

export type Pointer = [x: number, y: number];

export type Bound = [minX: number, minY: number, maxX: number, maxY: number];

export function transform(m1: Matrix, m2: Matrix): Matrix {
    return [
        m1[0] * m2[0] + m1[2] * m2[1],
        m1[1] * m2[0] + m1[3] * m2[1],
        m1[0] * m2[2] + m1[2] * m2[3],
        m1[1] * m2[2] + m1[3] * m2[3],
        m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
        m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
    ];
}

// For 2d affine transforms
export function applyTransform(p: Pointer, m: Matrix): Pointer {
    const xt = p[0] * m[0] + p[1] * m[2] + m[4];
    const yt = p[0] * m[1] + p[1] * m[3] + m[5];
    return [xt, yt];
}

export function applyInverseTransform(p: Pointer, m: Matrix): Pointer {
    const d = m[0] * m[3] - m[1] * m[2];
    const xt = (p[0] * m[3] - p[1] * m[2] + m[2] * m[5] - m[4] * m[3]) / d;
    const yt = (-p[0] * m[1] + p[1] * m[0] + m[4] * m[1] - m[5] * m[0]) / d;
    return [xt, yt];
}

// Applies the transform to the rectangle and finds the minimum axially
// aligned bounding box.
export function getAxialAlignedBoundingBox(r: Bound, m: Matrix): Bound {
    const p1 = applyTransform([r[0], r[1]], m);
    const p2 = applyTransform([r[2], r[3]], m);
    const p3 = applyTransform([r[0], r[3]], m);
    const p4 = applyTransform([r[2], r[1]], m);
    return [
        Math.min(p1[0], p2[0], p3[0], p4[0]),
        Math.min(p1[1], p2[1], p3[1], p4[1]),
        Math.max(p1[0], p2[0], p3[0], p4[0]),
        Math.max(p1[1], p2[1], p3[1], p4[1]),
    ];
}

/**
 * center 50% 50% Bounding
 */
export function getCenterAxialAlignedBoundingBox(r: Bound, m: Matrix): Bound {
    const [x1, y1, x2, y2] = r;
    const cx = x1 + (x2 - x1) / 2;
    const cy = y1 + (y2 - y1) / 2;

    m = transform(transform([1, 0, 0, 1, cx, cy], m), [1, 0, 0, 1, -cx, -cy])

    const p1 = applyTransform([r[0], r[1]], m);
    const p2 = applyTransform([r[2], r[3]], m);
    const p3 = applyTransform([r[0], r[3]], m);
    const p4 = applyTransform([r[2], r[1]], m);
    return [
        Math.min(p1[0], p2[0], p3[0], p4[0]),
        Math.min(p1[1], p2[1], p3[1], p4[1]),
        Math.max(p1[0], p2[0], p3[0], p4[0]),
        Math.max(p1[1], p2[1], p3[1], p4[1]),
    ];
}

export function changeCenterMatrix(r: Bound, m: Matrix, offset: number = 0.5): Matrix {
    const [x1, y1, x2, y2] = r;
    const cx = x1 + (x2 - x1) * offset;
    const cy = y1 + (y2 - y1) * offset;

    return transform(transform([1, 0, 0, 1, cx, cy], m), [1, 0, 0, 1, -cx, -cy]);
}

export function createAngleMatrix(angle: number, x: number, y: number): Matrix {
    let c = angle * (Math.PI / 180);
    let sin = Math.sin(c),
      cos = Math.cos(c);
  
    return [cos, sin, -sin, cos, -cos * x + sin * y + x, -sin * x - cos * y + y];
  }

export function inverseTransform(m: Matrix): Matrix {
    const d = m[0] * m[3] - m[1] * m[2];
    return [
        m[3] / d,
        -m[1] / d,
        -m[2] / d,
        m[0] / d,
        (m[2] * m[5] - m[4] * m[3]) / d,
        (m[4] * m[1] - m[5] * m[0]) / d,
    ];
}