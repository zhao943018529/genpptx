import type { JSXNode } from "@genpptx/ppt-jsx";
import { rgbToString, GradientFill, BlipFill } from "./color.js";
import { parseAlgn } from "./utils.js";

export function createBlipFill(fill: BlipFill, id: string, width: number, height: number): JSXNode {
    let x = 0, y = 0, w = width, h = height, ox = 0, oy = 0;

    if (fill.tile) {
        const [tx, ty, sx, sy, algn] = fill.tile;
        const [cx, cy] = parseAlgn(algn, 1);
        const max = 0.6

        w = fill.width * max * sx;
        h = fill.height * max * sy;

        x = (width - w) * cx + tx;
        y = (height - h) * cy + ty;
    }

    if (fill.fillRect) {
        const [l, t, r, b] = fill.fillRect;

        w = width * (1 - (l + r));
        h = height * (1 - (t + b));

        x = width * l;
        y = height * t;

        if (l > 0) {
            ox = width * l;
        }

        if (b > 0) {
            oy = height * t;
        }
    }

    return <pattern id={id} x={x} y={y} width={w + ox} height={h + oy} patternUnits="userSpaceOnUse">
        <image width={w} height={h} opacity={fill.opacity} xlink:href={fill.url} preserveAspectRatio="none" style="image-rendering: pixelated;" />
    </pattern>
}

function angleToPoints(angle: number) {
    var anglePI = angle * (Math.PI / 180);
    var angleCoords = {
        x1: ((1 - Math.cos(anglePI)) / 2 * 100) + "%",
        y1: ((1 - Math.sin(anglePI)) / 2 * 100) + "%",
        x2: ((1 + Math.cos(anglePI)) / 2 * 100) + "%",
        y2: ((1 + Math.sin(anglePI)) / 2 * 100) + "%",
    };

    return angleCoords;
}

export function createGradientFill(fill: GradientFill, id: string, width: number, height: number): JSXNode {
    const gsList = fill.gsList.map(p => <stop offset={Math.round(p.pos * 100) + "%"} stop-color={rgbToString(p.color)} />);

    if (fill.shade == "lin") {
        // fill.scaled
        const { x1, y1, x2, y2 } = angleToPoints(fill.angle);

        return <linearGradient id={id} x1={x1} x2={x2} y1={y1} y2={y2} >{gsList}</linearGradient>
    } else {
        const [large, min] = width > height ? [width, height] : [height, width];
        let r = large / (0.7 + (1 - min / large) * 0.38);
        let cx = 0, cy = 0;

        switch (fill.mode) {
            case "br":
                break;
            case "bl":
                cx = width;
                break;
            case "tr":
                cy = height;
                break;
            case "tl":
                cx = width;
                cy = height;
                break;
            default:
                cx = width / 2;
                cy = height / 2;
                r /= 2;
        }

        return <radialGradient id={id} r={r} cx={cx} cy={cy} gradientUnits="userSpaceOnUse">{gsList}</radialGradient>
    }
}