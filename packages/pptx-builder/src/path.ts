const PI = Math.PI

export function transformSvgPath(path: string, points: [x: number, y: number, angle: number, isEnd: boolean][], num: number = 10) {
    // console.log("transformSvgPath===", num);
    return [...path2Base(readPath(path))]
        .map(([com, ...args]) => args.length === 0 ? com :
            com + " " + args.map(p => Math.round(p * (1))).join(" "))
        .join(",")
}

export function path2Point(path: string) {
    return path2curve(readPath(path));
}

const commandLength = {
    a: 7,
    v: 1,
    h: 1,
    q: 1,
    c: 6,
    s: 4
}

function* readPath(path: string): Generator<[string, number[]], void, unknown> {
    let regex = /([a-zA-Z])\s*((?:-?[\d.\-e]+[\s,]*)*)/g;
    let result: RegExpExecArray | null

    let commands = [];

    while (result = regex.exec(path)) {
        const [_, com, vals] = result;
        const args = vals ? vals.replace(/^[\s|,]+|[\s|,]+$/g, "").match(/-?[\d\.]+/g)!.map(p => parseFloat(p)) : [];

        let argLength = 2;
        let k = com.toLowerCase();

        if (k in commandLength) {
            argLength = commandLength[k as keyof typeof commandLength];
        }

        do {
            let na = args.splice(0, argLength)
            commands.push(com, argLength, na);
            yield [com, na];
        } while (args.length > 0 && args.length >= argLength)
    }
}

function* path2Base(commands: Iterable<[string, number[]]>): Generator<[string, ...number[]], void, unknown> {
    let x: any = 0, y: any = 0;
    let pcom = "", cargs: number[], pd = { x: 0, y: 0 };

    for (let command of commands) {
        const [com, args] = command;

        let nx, ny;

        cargs = args;
        switch (com) {
            case "m":
                toAbsPointer();
            case "M":
                savePointer(0)
                yield ["M", ...args];
                break;

            case "v":
                args[0] += y;
            case "V":
                y = args[0]
                yield ["L", x, y];
                break;

            case "h":
                args[0] += x;
            case "H":
                x = args[0]
                yield ["L", x, y];
                break;

            case "l":
                toAbsPointer();
            case "L":
                savePointer(0)
                yield ["L", ...args];
                break;

            case "a":
                toAbsPointer(5);
            case "A":
                // @ts-ignore
                let cpoints = a2c(...[x, y].concat(args))

                savePointer(5)
                for (let i = 0; i < cpoints.length; i += 6)
                    yield ["C", ...cpoints.slice(i, i + 6)]
                break;

            case "c":
                toAbsPointer();
            case "C":
                saveCtrlPointer();
                savePointer(4)
                yield ["C", ...args];
                break;

            case "s":
                toAbsPointer();
            case "S":
                if (pcom == "C" || pcom == "S") {
                    nx = x * 2 - pd.x;
                    ny = y * 2 - pd.y;
                }
                else {
                    nx = x;
                    ny = y;
                }
                saveCtrlPointer();
                savePointer(2)
                yield ["C", nx, ny, ...args];
                break;

            case "q":
                toAbsPointer();
            case "Q":
                saveCtrlPointer();
                savePointer(2)
                yield ["Q", ...args];
                break;

            case "t":
                toAbsPointer();
            case "T":
                if (pcom == "T" || pcom == "Q") {
                    nx = x * 2 - pd.x;
                    ny = y * 2 - pd.y;
                }
                else {
                    nx = x;
                    ny = y;
                }
                pd.x = nx
                pd.y = ny;
                savePointer(0)
                yield ["Q", nx, ny, ...args];
                break;

            case "Z":
            case "z":
                yield ["Z"];
                break;

        }

        pcom = com.toUpperCase()
    }

    function toAbsPointer(start: number = 0, end: number = cargs.length) {
        let i = 0;
        let p = cargs;
        while (start < end) {
            p[start] += i % 2 == 0 ? x : y;

            start++;
            i++;
        }
    }

    function savePointer(start: number) {
        x = cargs[start]
        y = cargs[start + 1]
    }

    function saveCtrlPointer() {
        let pl = cargs.length;

        pd.x = cargs[pl - 4];
        pd.y = cargs[pl - 3];
    }
}

// Generator<[string, ...number[]], number, unknown>
function path2curve(commands: Iterable<[string, number[]]>) {
    let x: any = 0, y: any = 0;
    let cargs: number[]
    let groups: any[] = [];
    let maxLength = 0;
    let firstPoint: [x: number, y: number];
    let endPoint: [x: number, y: number];

    for (let command of path2Base(commands)) {
        const [com, ...args] = command;

        cargs = args;

        switch (com) {
            case "M":
                savePointer(0)
                break;
            case "L":
                testangle(l2c(x, y, args[0], args[1]));
                savePointer(0)
                break;
            case "Q":
                //@ts-ignore
                testangle(q2c(x, y, ...args))
                savePointer(2)
                break;
            case "C":
                testangle(args);
                savePointer(4)
                break;
            case "Z":
                // @ts-ignore
                testangle(l2c(x, y, firstPoint[0], firstPoint[1]));
                break;
            default:
                console.log("error=====", com);
        }

        // yield command;
    }

    // , values: number[]

    return {
        maxLength,
        isClose() {
            return firstPoint[0] == endPoint[0] && firstPoint[1] == endPoint[1]
        },
        get firstPoint() {
            return firstPoint;
        },
        get endPoint() {
            return endPoint;
        },
        points(values: number[]) {
            const points: [x: number, y: number, angle: number, isEnd: boolean][] = [];

            const steps = values.map(p => p * maxLength);

            // const segmentLength = maxLength / num;
            let index = 0;
            let currentTable = groups[0];
            let currentLength = 0;

            for (let targetLength of steps) {
                if (targetLength == 0) {
                    points.push([...firstPoint, bezierAngleAt(0, ...groups[0].controlPoints as [P0: Point, P1: Point, P2: Point, P3: Point]), false])
                    continue;
                }

                if (targetLength == maxLength) {
                    let end = groups[groups.length - 1];
                    let ps: [P0: Point, P1: Point, P2: Point, P3: Point] = end.controlPoints;

                    points.push([ps[3].x, ps[3].y, bezierAngleAt(1, ...ps), true]);
                    continue;
                }

                while (currentLength + currentTable.totalLength < targetLength) {
                    currentLength += currentTable.totalLength;
                    let table = groups[++index];

                    if (table) {
                        currentTable = table;
                    } else {
                        continue;
                    }
                }

                const t = findTForLength((targetLength - currentLength), currentTable.table);

                if (t != 0) {
                    let ps: [P0: Point, P1: Point, P2: Point, P3: Point] = currentTable.controlPoints;
                    let { x, y } = getCubicBezierPoint(t, ...ps);
                    points.push([x, y, bezierAngleAt(t, ...ps), false]);
                }
            }

            // let end = groups[groups.length - 1];
            // let ps: [P0: Point, P1: Point, P2: Point, P3: Point] = end.controlPoints;
            // // const t = findTForLength((end.totalLength - 10), end.table);
            // if (ps[3].x == groups[0].controlPoints[0].x && ps[3].y == groups[0].controlPoints[0].y) {

            // } else {

            // }

            return points;
        }
    }

    // console.log("points====", maxLength, points)

    function testangle(args: number[]): [c: string, ...args: number[]] {
        let [c1x, c1y, c2x, c2y, x2, y2] = args;

        let ps: [Point, Point, Point, Point] = [{ x, y }, { x: c1x, y: c1y }, { x: c2x, y: c2y }, { x: x2, y: y2 }];

        if (!firstPoint) {
            firstPoint = [x, y];
        }

        endPoint = [x2, y2];

        const table = computeLengthTable(ps)

        groups.push(table);
        maxLength += table.totalLength;

        return ["C", ...args]
    }

    function savePointer(start: number) {
        x = cargs[start]
        y = cargs[start + 1]
    }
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

function splitBezier(ctable: ReturnType<typeof computeLengthTable>, numSegments: number) {
    const { table, totalLength } = ctable; // 高精度累计长度表
    const segmentLength = totalLength / numSegments; // 每段的目标长度
    const tValues = [];

    for (let i = 1; i < numSegments; i++) {
        const targetLength = i * segmentLength;
        const t = findTForLength(targetLength, table);
        tValues.push(t);
    }
    // tValues.push(1); // 最终 t=1
    return tValues;
}

function findTForLength(targetLength: number, table: ReturnType<typeof computeLengthTable>["table"]) {
    let low = 0;
    let high = table.length - 1;

    while (low < high - 1) {
        const mid = Math.floor((low + high) / 2);
        if (table[mid].length < targetLength) {
            low = mid;
        } else {
            high = mid;
        }
    }

    const segmentStart = table[low];
    const segmentEnd = table[high];
    const t = segmentStart.t +
        ((targetLength - segmentStart.length) /
            (segmentEnd.length - segmentStart.length)) *
        (segmentEnd.t - segmentStart.t);

    return t;
}

function computeLengthTable(controlPoints: [P0: Point, P1: Point, P2: Point, P3: Point], numSteps = 100) {
    const table = [{ t: 0, length: 0 }];
    let totalLength = 0;
    let prev = getCubicBezierPoint(0, ...controlPoints);

    for (let i = 1; i <= numSteps; i++) {
        const t = i / numSteps;
        const curr = getCubicBezierPoint(t, ...controlPoints);
        const segmentLength = Math.sqrt(
            Math.pow(curr.x - prev.x, 2) + Math.pow(curr.y - prev.y, 2)
        );
        totalLength += segmentLength;
        table.push({ t, length: totalLength });
        prev = curr;
    }
    return { table, controlPoints, totalLength };
}


function bezierLength(controlPoints: [P0: Point, P1: Point, P2: Point, P3: Point], numSteps = 100) {
    let length = 0;
    let prev = getCubicBezierPoint(0, ...controlPoints);
    for (let i = 1; i <= numSteps; i++) {
        const t = i / numSteps;
        const curr = getCubicBezierPoint(t, ...controlPoints);
        length += Math.sqrt(
            Math.pow(curr.x - prev.x, 2) + Math.pow(curr.y - prev.y, 2)
        );
        prev = curr;
    }
    return length;
}

function getCubicBezierPoint(t: number, P0: Point, P1: Point, P2: Point, P3: Point) {
    const x = Math.pow(1 - t, 3) * P0.x +
        3 * Math.pow(1 - t, 2) * t * P1.x +
        3 * (1 - t) * Math.pow(t, 2) * P2.x +
        Math.pow(t, 3) * P3.x;

    const y = Math.pow(1 - t, 3) * P0.y +
        3 * Math.pow(1 - t, 2) * t * P1.y +
        3 * (1 - t) * Math.pow(t, 2) * P2.y +
        Math.pow(t, 3) * P3.y;

    return { x, y };
}

interface Point {
    x: number
    y: number
}

function bezierDerivative(t: number, P0: Point, P1: Point, P2: Point, P3: Point) {
    // 计算导数的 x 和 y 分量
    const dx = 3 * ((1 - t) ** 2 * (P1.x - P0.x) +
        2 * (1 - t) * t * (P2.x - P1.x) +
        t ** 2 * (P3.x - P2.x));
    const dy = 3 * ((1 - t) ** 2 * (P1.y - P0.y) +
        2 * (1 - t) * t * (P2.y - P1.y) +
        t ** 2 * (P3.y - P2.y));
    return { dx, dy };
}

export function calculateAngle(dx: number, dy: number) {
    // 计算方向向量的角度（单位：度）
    return Math.atan2(dy, dx) * (180 / Math.PI);
}

function bezierAngleAt(t: number, P0: Point, P1: Point, P2: Point, P3: Point) {
    // 获取导数方向向量
    const { dx, dy } = bezierDerivative(t, P0, P1, P2, P3);
    // 计算方向角
    return calculateAngle(dx, dy);
}

function l2c(x1: number, y1: number, x2: number, y2: number) {
    return [x1, y1, x2, y2, x2, y2];
}
function q2c(x1: number, y1: number, ax: number, ay: number, x2: number, y2: number) {
    var _13 = 1 / 3,
        _23 = 2 / 3;
    return [
        _13 * x1 + _23 * ax,
        _13 * y1 + _23 * ay,
        _13 * x2 + _23 * ax,
        _13 * y2 + _23 * ay,
        x2,
        y2
    ];
}

function a2c(x1: number, y1: number, rx: number, ry: number, angle: number, large_arc_flag: number, sweep_flag: number, x2: number, y2: number, recursive?: number[]): any {
    // for more information of where this math came from visit:
    // http://www.w3.org/TR/SVG11/implnote.html#ArcImplementationNotes
    var _120 = PI * 120 / 180,
        rad = PI / 180 * (+angle || 0),
        res: any[] = [],
        xy,
        // @ts-ignore
        rotate = function (x, y, rad) {
            var X = x * Math.cos(rad) - y * Math.sin(rad),
                Y = x * Math.sin(rad) + y * Math.cos(rad);
            return { x: X, y: Y };
        };
    if (!rx || !ry) {
        return [x1, y1, x2, y2, x2, y2];
    }
    if (!recursive) {
        xy = rotate(x1, y1, -rad);
        x1 = xy.x;
        y1 = xy.y;
        xy = rotate(x2, y2, -rad);
        x2 = xy.x;
        y2 = xy.y;
        var cos = Math.cos(PI / 180 * angle),
            sin = Math.sin(PI / 180 * angle),
            x = (x1 - x2) / 2,
            y = (y1 - y2) / 2;
        var h = x * x / (rx * rx) + y * y / (ry * ry);
        if (h > 1) {
            h = Math.sqrt(h);
            rx = h * rx;
            ry = h * ry;
        }
        var rx2 = rx * rx,
            ry2 = ry * ry,
            k = (large_arc_flag == sweep_flag ? -1 : 1) *
                Math.sqrt(Math.abs((rx2 * ry2 - rx2 * y * y - ry2 * x * x) / (rx2 * y * y + ry2 * x * x))),
            cx = k * rx * y / ry + (x1 + x2) / 2,
            cy = k * -ry * x / rx + (y1 + y2) / 2,
            // @ts-ignore
            f1 = Math.asin(((y1 - cy) / ry).toFixed(9)),
            // @ts-ignore
            f2 = Math.asin(((y2 - cy) / ry).toFixed(9));

        f1 = x1 < cx ? PI - f1 : f1;
        f2 = x2 < cx ? PI - f2 : f2;
        f1 < 0 && (f1 = PI * 2 + f1);
        f2 < 0 && (f2 = PI * 2 + f2);
        if (sweep_flag && f1 > f2) {
            f1 = f1 - PI * 2;
        }
        if (!sweep_flag && f2 > f1) {
            f2 = f2 - PI * 2;
        }
    } else {
        f1 = recursive[0];
        f2 = recursive[1];
        cx = recursive[2];
        cy = recursive[3];
    }
    var df = f2 - f1;
    if (Math.abs(df) > _120) {
        var f2old = f2,
            x2old = x2,
            y2old = y2;
        f2 = f1 + _120 * (sweep_flag && f2 > f1 ? 1 : -1);
        x2 = cx + rx * Math.cos(f2);
        y2 = cy + ry * Math.sin(f2);
        res = a2c(x2, y2, rx, ry, angle, 0, sweep_flag, x2old, y2old, [f2, f2old, cx, cy]);
    }
    df = f2 - f1;
    var c1 = Math.cos(f1),
        s1 = Math.sin(f1),
        c2 = Math.cos(f2),
        s2 = Math.sin(f2),
        t = Math.tan(df / 4),
        hx = 4 / 3 * rx * t,
        hy = 4 / 3 * ry * t,
        m1 = [x1, y1],
        m2 = [x1 + hx * s1, y1 - hy * c1],
        m3 = [x2 + hx * s2, y2 - hy * c2],
        m4 = [x2, y2];
    m2[0] = 2 * m1[0] - m2[0];
    m2[1] = 2 * m1[1] - m2[1];
    if (recursive) {
        return [m2, m3, m4].concat(res);
    } else {
        res = [m2, m3, m4].concat(res).join().split(",");
        var newres = [];
        for (var i = 0, ii = res.length; i < ii; i++) {
            newres[i] = i % 2 ? rotate(res[i - 1], res[i], rad).y : rotate(res[i], res[i + 1], rad).x;
        }
        return newres;
    }
}