import { transformFilltoSvg, Fill, Color, transformColor } from "./color.js";

import { renderString } from "@genpptx/ppt-jsx";
import type { JSXNode } from "@genpptx/ppt-jsx";
import { LineEndProperties, LineProperties, ShapeProperties } from "./types.js";
import { parseAlgn, parseEMUToPoint, parsePointToEmu, replaceUndefinedKey } from "./utils.js";
import { createAngleMatrix, getAxialAlignedBoundingBox, Matrix } from "./matrix.js";
import { calculateAngle, transformSvgPath } from "./path.js";

function parseGuidesArgs(val: string) {
    return /^-?[\d.]+$/.test(val) ? parseFloat(val) : val;
}

function maT(rx: number, ry: number, startArc: number) {
    let wt2 = rx * Math.sin(startArc);
    let ht2 = ry * Math.cos(startArc);

    let dx2 = rx * Math.cos(Math.atan2(wt2, ht2));
    let dy2 = ry * Math.sin(Math.atan2(wt2, ht2));
    // let x2 = hc + dx2;
    // let y2 = vc + dy2;

    return [dx2, dy2];
}


export const enum AdjustHandleType {
    XY,
    Polar
}

interface XYAdjustHandle {
    type: AdjustHandleType.XY

    xy: [string, string];

    gdRefX: string
    gdRefY: string

    x: [string, string, string];
    y: [string, string, string];
}

interface PolarAdjustHandle {
    type: AdjustHandleType.Polar

    xy: [string, string]

    gdRefAng: string;

    gdRefR: string;

    r: [string, string, string];
    ang: [string, string, string];

    x: [string, string, string];
    y: [string, string, string];
}

export type AdjustHandle = XYAdjustHandle | PolarAdjustHandle

export type Path = {
    fill?: "none" | "norm" | "lighten" | "lightenLess" | "darken" | "darkenLess"
    w?: number
    h?: number
    stroke?: boolean
    extrusionOk?: boolean
    path: string
}

export interface GeometryInfo {
    gd: { [key: string]: string }
    av: { [key: string]: number }
    paths: Path[];
    rect?: string;
    adList?: AdjustHandle[]
}

type ShapeGuides = [type: string, args: (string | number)[]];

export function parseGuides(template: string): [type: string, args: number[]] {
    const [type, ...args] = template.split(/\s+/);

    const list = args.map(parseGuidesArgs);

    return [type, list as number[]];
}

const basegdList: { [key: string]: string } = {
    "3cd4": "val 16200000",
    "3cd8": "val 8100000",
    "5cd8": "val 13500000",
    "7cd8": "val 18900000",
    b: "val h",
    cd2: "val 10800000",
    cd4: "val 5400000",
    cd8: "val 2700000",
    hc: "*/ w 1 2",
    hd2: "*/ h 1 2",
    hd3: "*/ h 1 3",
    hd4: "*/ h 1 4",
    hd5: "*/ h 1 5",
    hd6: "*/ h 1 6",
    hd8: "*/ h 1 8",
    l: "val 0",
    ls: "max w h",
    r: "val w",
    ss: "min w h",
    ssd2: "*/ ss 1 2",
    ssd4: "*/ ss 1 4",
    ssd6: "*/ ss 1 6",
    ssd8: "*/ ss 1 8",
    ssd16: "*/ ss 1 16",
    ssd32: "*/ ss 1 32",
    t: "val 0",
    vc: "*/ h 1 2",
    wd2: "*/ w 1 2",
    wd3: "*/ w 1 3",
    wd4: "*/ w 1 4",
    wd5: "*/ w 1 5",
    wd6: "*/ w 1 6",
    wd8: "*/ w 1 8",
    wd10: "*/ w 1 10",
}

function toRadians(degree: number) {
    // if (Math.abs(degree) <= 2 * Math.PI) {
    //     // console.log("====== degree", degree);
    //     return degree;
    // }
    return degree / 180 / 60000 * Math.PI;
}

function toDegree(rad: number) {
    // console.log("toDegree", Math.round(rad * 180 / Math.PI));
    return Math.round(rad * 180 / Math.PI * 60000);
}

const lineDashType = {
    dash: [4, 3],
    dashDot: [4, 3, 1, 3],
    dot: [1, 3],
    lgDash: [8, 3],
    lgDashDot: [8, 3, 1, 3],
    lgDashDotDot: [8, 3, 1, 3, 1, 3],
    sysDash: [3, 1],
    sysDashDot: [3, 1, 1, 1],
    sysDashDotDot: [3, 1, 1, 1, 1, 1],
    sysDot: [1, 1]
}

const formulas: { [key: string]: Function } = {
    "*/"(x: number, y: number, z: number) {
        return (x * y) / z;
    },
    "+-"(x: number, y: number, z: number) {
        // if(arguments.length == 4) {
        //     console.log("+-", parseEMUToPoint((x + y) - z));
        //     debugger;
        // }
        return (x + y) - z;
    },
    "+/"(x: number, y: number, z: number) {
        return (x + y) / z;
    },
    "?:"(x: number, y: number, z: number) {
        return x > 0 ? y : z;
    },
    abs(x: number) {
        return Math.abs(x)
    },
    at2(x: number, y: number) {
        // console.log("==== at ====", x, y, toDegree(Math.atan2(y, x)) / 60000);
        return toDegree(Math.atan2(y, x));
    },
    cat2(x: number, y: number, z: number) {
        return x * Math.cos(Math.atan2(z, y))
    },
    cos(x: number, y: number) {
        return x * Math.cos(toRadians(y))
    },
    max(x: number, y: number) {
        return Math.max(x, y);
    },
    min(x: number, y: number) {
        return Math.min(x, y);
    },
    mod(x: number, y: number, z: number) {
        return Math.sqrt(Math.pow(x, 2) + Math.pow(y, 2) + Math.pow(z, 2));
    },
    pin(x: number, y: number, z: number) {
        return y < x ? x : (y > z ? z : y);
    },
    sat2(x: number, y: number, z: number) {
        return x * Math.sin(Math.atan2(z, y));
    },
    sin(x: number, y: number) {
        return x * Math.sin(toRadians(y))
    },
    sqrt(x: number) {
        return Math.sqrt(x)
    },
    tan(x: number, y: number) {
        return x * Math.tan(toRadians(y))
    },
    val(x: number) {
        return x;
    }
}

const EffectKeys = ["outerShdw", "reflection"];

const EndBuilder: { [key: string]: (w: string, h: string) => [number, number, string] } = {
    diamond(w: string, len: string) {
        const width = getEndSize(w, 2, 2.5, 5)
            , height = getEndSize(len, 2, 2.5, 5);
        return [width / 2, height / 2, `M ${width / 2} 0 L ${width} ${height / 2} L ${width / 2} ${height} L 0 ${height / 2} z`];
    },
    stealth(w: string, len: string) {
        const width = getEndSize(w, 2, 2.5, 5)
            , height = getEndSize(len, 1.5, 4, 5);
        return [width / 2, 2.5, `M 0 ${5 - height} L ${width} 2.5 L 0 ${height} L ${width / 3} 2.5 z`]
    },
    triangle(w: string, len: string) {
        const width = getEndSize(w, 2, 2.5, 5)
            , height = getEndSize(len, 1.5, 4, 5);
        return [width / 2.1, 2.5, `M 0 ${5 - height} L ${width} 2.5 L 0 ${height} z`]
    },
    arrow(w: string, len: string) {
        const width = getEndSize(w, 2, 4.5, 5)
            , height = getEndSize(len, 2, 4.5, 5)
            , r = .5;
        return [width / 2, 2.5, `M 0.5 ${5 - height + r} A 0.25 0.25 0 0 1 1 ${5 - height} L ${width} 2.5 L 1 ${height} A 0.25 0.25 0 0 1 0.5 ${height - r} L ${width - 2} 2.5 z`]
    },
    oval(w: string, len: string) {
        const width = getEndSize(w, 2, 2.5, 5)
            , height = getEndSize(len, 2, 2.5, 5);

        return [width / 2, height / 2, `M ${width / 2}, 0 A ${width / 2},${height / 2} 0 1,0 ${width / 2},${height} A ${width / 2},${height / 2} 0 1,0 ${width / 2},${0} Z`]
    }
};

function getEndSize(type: string, sm: number, med: number, lg: number) {
    switch (type) {
        case "sm":
            return sm;
        case "lg":
            return lg
        case "med":
        default:
            return med;
    }
}

export function createGeometry(geometryInfo: GeometryInfo) {
    const { gd, av, paths } = geometryInfo;
    const vars: { [name: string]: number; } = {};
    let varCache = new Map<string, number>();
    let types = new Set<string>();

    return {
        setSize(w: number, h: number) {
            this.setAdjustValue("w", w);
            this.setAdjustValue("h", h);
        },
        setAdjustValue(name: string, value: number) {
            vars[name] = value;
            varCache.clear();
            types.clear();
        },
        getAdjustValue() {
            let adjs = geometryInfo.adList?.reduce((p, adj) => {
                if (adj.type == AdjustHandleType.XY) {
                    if (adj.gdRefX && vars[adj.gdRefX]) {
                        p[adj.gdRefX] = vars[adj.gdRefX]
                    }

                    if (adj.gdRefY && vars[adj.gdRefY]) {
                        p[adj.gdRefY] = vars[adj.gdRefY]
                    }
                }

                 if (adj.type == AdjustHandleType.Polar) {
                    if (adj.gdRefAng && vars[adj.gdRefAng]) {
                        p[adj.gdRefAng] = vars[adj.gdRefAng]
                    }

                    if (adj.gdRefR && vars[adj.gdRefR]) {
                        p[adj.gdRefR] = vars[adj.gdRefR]
                    }
                }
                return p;
            }, {} as Record<string, string | number>);

            return { ...adjs };
        },
        setCtrlPoint(index: number, x: number, y: number) {
            if (geometryInfo.adList) {
                const width = getValue("w");
                const height = getValue("h");

                let adj = geometryInfo.adList[index] as any;

                if (adj.type == AdjustHandleType.XY) {
                    if (adj.gdRefX) {
                        let val = findLerp(x, adj.x, adj.gdRefX, adj.minX, adj.maxX)

                        vars[adj.gdRefX] = val;
                    }

                    if (adj.gdRefY) {
                        let val = findLerp(y, adj.y, adj.gdRefY, adj.minY, adj.maxY)

                        vars[adj.gdRefY] = val;
                    }
                } else {
                    if (adj.gdRefAng) {
                        let angle = calculateAngle(x - width / 2, y - height / 2);

                        if (angle < 0)
                            angle += 360;

                        vars[adj.gdRefAng] = Math.round(angle * 60000);
                    }

                    if (adj.gdRefR) {
                        const raido = calculateGdRefR(x, y, width, height);

                        vars[adj.gdRefR] = getValue(parseGuidesArgs(adj.maxR)) * (1 - raido)
                    }
                }
            }

        },
        *getCtrlPoint(isEMU = false) {
            const parseNum = isEMU ? (val: number) => Math.round(val) : (val: number) => Math.round(val / 127) / 100;
            let index = 0;
            for (let p of geometryInfo.adList as any[] || []) {

                yield {
                    x: parseNum(getValue(p.x)),
                    y: parseNum(getValue(p.y)),
                    index: index++
                }
            }
        },
        getValue,
        getRange() {
            return geometryInfo.rect ? geometryInfo.rect.split(",").map(p => (parseEMUToPoint(getValue(p)))) : [0, 0, parseEMUToPoint(getValue("w")), parseEMUToPoint(getValue("h"))];
        },
        toPath(isEMU = true) {
            const parseNum = isEMU ? (val: number) => Math.round(val) : (val: number) => Math.round(val / 127) / 100;

            const width = getValue("w");
            const height = getValue("h");

            return toPaths(width, height, parseNum)
        },
        toSvg,
        toSvgPath(shapeProps: Partial<ShapeProperties>, isEMU = true) {
            const parseNum = isEMU ? (val: number) => Math.round(val) : (val: number) => Math.round(val / 127) / 100;
            const width = parseNum(getValue("w"));
            const height = parseNum(getValue("h"));

            let lineWidth = shapeProps.line?.strokeWidth || 0;
            let base: any[] = [];

            const elements = toSvg(shapeProps, "svg", base, isEMU);

            const offset = parseNum(lineWidth / 2);

            let defs = <defs>
                {base}
            </defs>

            return renderString(<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width={width + offset * 2} height={height + offset * 2} viewBox={[-offset, -offset, width + offset, height + offset].join(" ")}>
                {defs}{elements}
            </svg>);
        }
    };

    function createEnd({ type, w = "med", len = "med" }: LineEndProperties, strokeWidth: number, fillId: string, pid: string) {
        const id = `oxm-end-${type}-${w}-${len}-${pid}`;

        const [refX, refY, d] = EndBuilder[type as keyof typeof EndBuilder](w, len)

        if (strokeWidth < 2) {
            strokeWidth = 2;
        }

        return <marker
            id={id}
            viewBox="0 0 8 8"
            refX={refX}
            refY={refY}
            markerWidth={strokeWidth * 8}
            markerHeight={strokeWidth * 8}
            fill={fillId}
            markerUnits="userSpaceOnUse"
            orient="auto-start-reverse">
            <path d={d} />
        </marker>
    }

    function buildOuterShdw(props: {
        color: Color,
        blur: number,
        dist: number;
        dir: number;
        sx: number;
        sy: number;
        kx: number;
        ky: number;
        algn: string;
        rotWithShape: boolean;
    }, id: string, defs: any[], pipe: JSXNode, width: number, height: number) {
        const { color, blur, dist = 0, dir = 0, sx = 1, sy = 1, kx = 0, ky = 0, algn = "b" } = props;
        const stdDeviation = blur / 3;

        // 计算模糊范围 stdDeviation * 3 * Math.sqrt(2 * Math.PI) / 4 + 0.5
        const dlen = Math.ceil(stdDeviation * 1.8799712059732503 + 0.5) * 1.5;

        const angle = dir * Math.PI / 180;

        const offsetX = Math.cos(angle) * dist;
        const offsetY = Math.sin(angle) * dist;

        const [cxp, cyp] = parseAlgn(algn, 1);
        const fw = sx * width, fh = sy * height;
        const originX = cxp * (width - fw), originY = cyp * (height - fh);

        const matrix: Matrix = [sx, Math.tan(ky * (Math.PI / 180)), Math.tan(kx * (Math.PI / 180)), sy, offsetX + originX, offsetY + originY];
        // const rotateMatrix = createAngleMatrix(dir, originX, originY);

        const [x, y, rx, ry] = getAxialAlignedBoundingBox([- dlen, - dlen, width + dlen, height + dlen], matrix);

        const [cr, cg, cb, ca] = transformColor(color);

        const filterId = `oxm-filter-outershdw-` + id;

        defs.push(<filter id={filterId} filterUnits="userSpaceOnUse" x={x} y={y} width={rx - x} height={ry - y}>
            <feGaussianBlur in="SourceAlpha" stdDeviation={stdDeviation}></feGaussianBlur>
            <feComponentTransfer color-interpolation-filters="sRGB">
                <feFuncR type="linear" slope="0" intercept={cr}></feFuncR>
                <feFuncG type="linear" slope="0" intercept={cg}></feFuncG>
                <feFuncB type="linear" slope="0" intercept={cb}></feFuncB>
                <feFuncA type="linear" slope={ca} intercept="0"></feFuncA>
            </feComponentTransfer>
        </filter>)

        return <g id={`oxm-effects-outershdw-` + id}>
            <g filter={`url(#${filterId})`}>
                <use transform={`matrix(${matrix.join(",")})`} xlink:href={"#" + pipe.props.id} />
            </g>
            {pipe}
        </g>
    }

    function buildEffect(pipe: JSXNode, effects: any, id: string, defs: any[], width: number, height: number) {
        if (effects.outerShdw) {
            pipe = buildOuterShdw(effects.outerShdw, id, defs, pipe, width, height);
        }

        if (effects.reflection) {

        }

        return pipe;
    }

    function toPaths(width: number, height: number, parseNum: (n: number) => number) {
        return paths.map(p => {

            let argsMap = new Map<string, number>();
            const { path, w = 0, h = 0, fill = "norm", stroke = true } = p;

            const ws = w == 0 ? 1 : width / w;
            const hs = h == 0 ? 1 : height / h;
            let lx = 0, ly = 0;

            let d = path.split(",").map(command => {
                const [type, args = []] = parseGuides(command);
                const cargs = args.map(p => {
                    let list: string[] = [];
                    let value = getValue(p, list);

                    if (typeof p == "string")
                        argsMap.set(p, value);

                    return value;
                });

                switch (type) {
                    case "AT":
                        let [wR, hR, stAng, swAng] = cargs;

                        wR *= ws;
                        hR *= hs;

                        let startAngle = stAng / 60000;
                        let swingAngle = swAng / 60000;

                        const isLargeArcFlag = Math.abs(swingAngle) > 180;

                        if (swingAngle == 360) {
                            swingAngle = 359;
                        }

                        const startArc = startAngle / 180 * Math.PI;
                        const endArc = (startAngle + swingAngle) / 180 * Math.PI;

                        const [ex, ey] = maT(wR, hR, endArc);

                        const [sx, sy] = maT(wR, hR, startArc);

                        const cx = ex - sx;
                        const cy = ey - sy;

                        save(cx, cy);

                        return `a ${parseNum(wR)} ${parseNum(hR)} 0 ${isLargeArcFlag ? 1 : 0} ${swingAngle >= 0 ? 1 : 0} ${parseNum(cx)} ${parseNum(cy)}`;
                    case "Z":
                        return "Z";
                    default:
                        save(cargs[cargs.length - 1], cargs[cargs.length - 2])

                        return type + " " + cargs.map((n, i) => parseNum(n * (i % 2 == 0 ? ws : hs))).join(" ");
                }
            }).flat().join(" ");

            return { d, fill, stroke }

            function save(x: number, y: number) {
                lx = x;
                ly = y;
            }
        });
    }

    function toSvg({ fill, line, effects }: Partial<ShapeProperties>, id: string, defs: any[], isEMU = true) {
        const parseNum = isEMU ? (val: number) => Math.round(val) : (val: number) => Math.round(val / 127) / 100;

        const width = getValue("w");
        const height = getValue("h");

        const w = parseNum(width);
        const h = parseNum(height);

        let lineWidth = line?.strokeWidth || 0;

        const [fillid, fillDef] = transformFilltoSvg(fill, "oxm-fill-" + id, w, h);
        const [strokeId, strokeDef] = transformFilltoSvg(line?.stroke, "oxm-stroke-" + id, w + lineWidth, h + lineWidth);

        if (fillDef) {
            defs.push(fillDef);
        }

        if (strokeDef) {
            defs.push(strokeDef);
        }

        let strokeProps: any = {};

        if (line) {
            const { strokeWidth = 0, linecap, linedash, linejoin, headEnd, tailEnd } = line;

            strokeProps = replaceUndefinedKey({
                "stroke-width": strokeWidth,
                "stroke-linecap": linecap,
                "stroke-linejoin": linejoin,
            });

            if (linedash && linedash != "solid") {
                let dashWidth = strokeWidth < 1 ? 1 : strokeWidth;
                let dashTypes = typeof linedash == "string" ? lineDashType[linedash as keyof typeof lineDashType] : linedash.flat().map(p => Math.round(parseEMUToPoint(p)))

                strokeProps["stroke-dasharray"] = dashTypes.map(val => val * dashWidth);

                if (strokeProps["stroke-linecap"] && strokeProps["stroke-linecap"] == "square") {
                    strokeProps["stroke-linecap"] = "butt";
                }
            }

            if (headEnd && headEnd.type && headEnd.type != "none") {
                const end = createEnd(headEnd, strokeWidth, strokeId, id);
                defs.push(end);
                strokeProps["marker-start"] = `url(#${end.props.id})`;
            }

            if (tailEnd && tailEnd.type && tailEnd.type != "none") {
                const end = createEnd(tailEnd, strokeWidth, strokeId, id);
                defs.push(end);

                strokeProps["marker-end"] = `url(#${end.props.id})`;
            }
        }

        const pathsStr = toPaths(width, height, parseNum).map(p => {
            const { d, fill = "norm", stroke = true } = p;

            return <path fill={fill === "none" ? "none" : fillid} stroke={stroke ? strokeId : "none"} {...stroke && strokeProps} d={d} />;
        });

        let group = <g id={`oxm-shape-` + id}>
            {pathsStr}
        </g>

        if (effects) {
            group = buildEffect(group, effects, id, defs, parseNum(width), parseNum(height));
        }

        return [group];
    }

    function reverseLinearMapping(v1: number, m1: number, m2: number, min: number, max: number): number {
        // 计算映射比例因子
        const t = (v1 - min) / (max - min); // v1 在原始区间中的位置

        if (t == 0) {
            console.log("tx====", m1)
            return m1;
        }

        console.log("t====", t)
        const scale = m1 / t; // 假设线性 m = m_min + t * scale

        // 反推 t2，再反推出 v2
        const t2 = m2 / scale;
        const v2 = min + t2 * (max - min);
        return v2;
    }

    function calculateGdRefR(x: number, y: number, w: number, h: number): number {
        const cx = w / 2;
        const cy = h / 2;

        const dx = x - cx;
        const dy = y - cy;

        const a = w / 2;
        const b = h / 2;

        const numerator = Math.sqrt((b ** 2) * (dx ** 2) + (a ** 2) * (dy ** 2));
        const denominator = a * b;

        const ratio = numerator / denominator;

        return ratio;
    }

    // function calculateAngle(dx: number, dy: number, width: number, height: number) {
    //     let angleRad = Math.atan2(dy, dx);

    //     const a = width / 2;
    //     const b = height / 2;

    //     const x = a * Math.cos(angleRad);
    //     const y = b * Math.sin(angleRad);

    //     // 计算方向向量的角度（单位：度）
    //     return [angleRad * (180 / Math.PI),];
    // }

    function getLerpValue(pos: number, minKey: string, maxKey: string) {
        const min = getValue(parseGuidesArgs(minKey)), max = getValue(parseGuidesArgs(maxKey));

        return (max - min) * pos - min;
    }

    function findLerpR(val: number, valKey: string, refKey: string, minKey: string, maxKey: string) {

        let min = getValue(parseGuidesArgs(minKey)), max = getValue(parseGuidesArgs(maxKey));

        console.log("vars", vars, valKey);
        console.time("findLerpR")
        let minX = getValue(valKey, undefined, { ...vars, [refKey]: min }, false);
        console.timeEnd("findLerpR")
        let maxX = getValue(valKey, undefined, { ...vars, [refKey]: max }, false);

        return Math.round(lerp(val, minX, maxX, min, max));
    }

    function findLerp(val: number, valKey: string, refKey: string, minKey: string, maxKey: string) {
        let min = getValue(parseGuidesArgs(minKey)), max = getValue(parseGuidesArgs(maxKey));
        let minX = getValue(valKey, undefined, { ...vars, [refKey]: min }, false);
        let maxX = getValue(valKey, undefined, { ...vars, [refKey]: max }, false);

        return Math.round(lerp(val, minX, maxX, min, max));
    }

    function lerp(val: number, min: number, max: number, amin: number, amax: number) {
        return max == min ? amin : (val - min) * (amax - amin) / (max - min) + amin;
    }

    function rotateLine(x: number, y: number, D: number, angleDegrees: number) {
        // 将角度转换为弧度
        const angleRadians = (angleDegrees * Math.PI) / 180;

        // 偏移量的一半
        const halfD = D / 2;

        // 第一个端点
        const x1 = x - halfD * Math.cos(angleRadians);
        const y1 = y - halfD * Math.sin(angleRadians);

        // 第二个端点
        const x2 = x + halfD * Math.cos(angleRadians);
        const y2 = y + halfD * Math.sin(angleRadians);

        return { x1, y1, x2, y2 };
    }

    function formulasValue(name: string, shapeGuide: string, list: string[], mvars: typeof vars, useCache: boolean) {
        if (useCache && varCache.has(name))
            return varCache.get(name);

        const [type, args] = parseGuides(shapeGuide);
        const cargs = args.map(p => getValue(p, list, mvars, useCache));
        const value = formulas[type](...cargs);

        if (useCache) {
            varCache.set(name, value);
            types.add(type);
        }

        return value;
    }

    function getValue(name: string | number, list: string[] = [], mvars = vars, useCache: boolean = true): number {
        if (typeof name === "number")
            return name;

        list.push(name);

        if (name in mvars) {
            return mvars[name];
        }
        if (name in av) {
            return av[name];
        }

        if (name in gd) {
            return formulasValue(name, gd[name], list, mvars, useCache);
        }

        if (name in basegdList) {
            return formulasValue(name, basegdList[name], list, mvars, useCache);
        }

        return 0;
    }
}
