import type { JSXNode } from "@genpptx/ppt-jsx";
import { changeCheckProps, parseAngle, parsePercentage, parseToEmuAngle, parseToPercentage, XmlNode } from "./xml-node.js";
import presetColor from "./preset-color-val.js";
import { createBlipFill, createGradientFill } from "./fillsvg.js";
import { LineProperties } from "./types.js";
import { parsePointToEmu } from "./utils.js";

const EG_ColorTransform = "(tint|shade|comp|inv|gray|alpha|alphaOff|alphaMod|hue|hueOff|hueMod|sat|satOff|satMod|lum|lumOff|lumMod|red|redOff|redMod|green|greenOff|greenMod|blue|blueOff|blueMod|gamma|invGamma)";
const CT_ColorTransform = changeCheckProps("{0}*", EG_ColorTransform);

export const enum FillType {
    NoFill,
    SolidColor,
    Gradient,
    Blip,
    Pattern,
    Group
}

export interface NoFillType {
    type: FillType.NoFill
}
export interface GradientFill {
    type: FillType.Gradient
    gsList: {
        pos: number;
        color: Color;
    }[]
    mode: string;
    angle: number;
    scaled: boolean;
    shade: string;
}

export interface SolidFill {
    type: FillType.SolidColor
    color: Color
}

export type Tile = [tx: number, ty: number, sx: number, sy: number, algn: string];
export interface BlipFill {
    type: FillType.Blip
    opacity: number;
    rect: number[];
    fillRect?: number[];
    tile: Tile;
    url: string;
    width: number;
    height: number;
    imageType: string;
}

export type Fill = NoFillType | GradientFill | SolidFill | BlipFill;

export const NoFill: NoFillType = { type: FillType.NoFill }

type ColorTransform = { type: string, value: string }

export type Color = {
    schame?: string;
    transform?: ColorTransform[]
    rgba: RGBColor
    color?: string
}
export type RGBColor = [red: number, green: number, blue: number, alpha: number]
type Attribute = { [key: string]: string }

function hsl2rgb([h, s, l, o]: RGBColor): RGBColor {
    if (h > 1 || s > 1 || l > 1) {
        h /= 360;
        s /= 100;
        l /= 100;
    }
    h *= 360;
    let R: number, G: number, B: number, X: number, C: number;
    h = h % 360 / 60;
    C = 2 * s * (l < .5 ? l : 1 - l);
    X = C * (1 - Math.abs(h % 2 - 1));
    R = G = B = l - C / 2;

    h = ~~h;
    R += [C, X, 0, 0, X, C][h];
    G += [X, C, C, X, 0, 0][h];
    B += [0, 0, X, C, C, X][h];
    return [R, G, B, o];
}

function rgb2hsl([r, g, b, a]: RGBColor): RGBColor {
    if (r > 1 || g > 1 || b > 1) {
        r /= 255;
        g /= 255;
        b /= 255;
    }

    var H, S, L, M, m, C;
    M = Math.max(r, g, b);
    m = Math.min(r, g, b);
    C = M - m;
    H = C == 0 ? 0 :
        M == r ? (g - b) / C :
            M == g ? (b - r) / C + 2 :
                (r - g) / C + 4;
    H = (H + 360) % 6 * 60 / 360;
    L = (M + m) / 2;
    S = C == 0 ? 0 :
        L < .5 ? C / (2 * L) :
            C / (2 - 2 * L);

    return [H, S, L, a];
}

function rgbToLin(value: number) {
    if (value <= 0.04045) {
        return value / 12.92;
    } else {
        return Math.pow(((value + 0.055) / 1.055), 2.4);
    }
}

function LinToRgb(linear: number) {
    if (linear <= 0.0031308) {
        return linear * 12.92;
    } else {
        return 1.055 * Math.pow(linear, 1.0 / 2.4) - 0.055;
    }
}

function rgbaToLiner([r, g, b, a]: RGBColor): RGBColor {
    return [rgbToLin(r), rgbToLin(g), rgbToLin(b), a];
}

function LinToRgba([r, g, b, a]: RGBColor): RGBColor {
    return [LinToRgb(r), LinToRgb(g), LinToRgb(b), a];
}

export function parseScRgbColor({ r, g, b }: Attribute): RGBColor {
    return [parseInt(r) / 255, parseInt(g) / 255, parseInt(b) / 255, 1];
}

export function parseSRgbColor(val: string): RGBColor {
    return val.match(/[\w]{2}/g)?.map(p => parseInt(p, 16) / 255) as RGBColor;
}

export function parseHslColor({ hue, sat, lum }: Attribute) {
    const h = parseAngle(hue) / 360;
    const s = parsePercentage(sat);
    const l = parsePercentage(lum);

    return hsl2rgb([h, s, l, 1]);
}

export function parsePresetColor(val: keyof typeof presetColor): RGBColor {
    return presetColor[val].map(p => p / 255) as RGBColor;
}

function minmax(val: number) {
    if (val > 1) return 1;
    if (val < 0) return 0;

    return val;
}

function transformVal(val: number, percentage: number, type: string) {
    let p = val;
    switch (type) {
        case "Off":
            p += percentage;
            break;
        case "Mod":
            p *= percentage;
            break;
        default:
            p = percentage;
    }

    return minmax(p);
}

function getRgbColor(node: XmlNode): RGBColor {
    switch (node.tag) {
        case "scrgbClr":
            return parseScRgbColor(node.attrs);
        case "srgbClr":
            return parseSRgbColor(node.attrs.val);
        case "hslClr":
            return parseHslColor(node.attrs);
        case "sysClr":
            return parseSRgbColor(node.attrs.lastClr);
        case "prstClr":
            return parsePresetColor(node.attrs.val);
        default:
            throw new Error("not find color tag");
    }
}

const ColorPostion: { [key: string]: number } = {
    alpha: 3,
    hue: 0,
    sat: 1,
    lum: 2,
    red: 0,
    green: 1,
    blue: 2
}

export function joinColor(color: Color, node: XmlNode): Color {
    let { rgba, transform: beforeTransfrom = [], schame } = color;
    const [r, g, b, a = 1] = color.rgba;
    const [changeType] = node.props(CT_ColorTransform);
    const transform = [...beforeTransfrom];

    transform.push(...changeType.map(p => ({
        type: p.tag,
        value: p.attrs.val
    })));

    return {
        transform,
        rgba,
        schame
    };
}

export function transformColor(color: Color | string): RGBColor {
    let c = typeof color == "string" ? parseColorString(color) : color;

    if (c.rgba == undefined) {
        if (c.color) {
            c = parseColorString(c.color);
        } else {
            return [1, 1, 1, 1];
        }
    }

    let { rgba, transform, schame } = c;

    const [r, g, b, a = 1] = rgba;
    let isRGBColor = true;
    let currentColor: RGBColor = rgbaToLiner([r, g, b, a]);

    if (transform) {
        transform.forEach(p => {
            if (/^hue|sat|lum/.test(p.type)) {
                if (isRGBColor) {
                    currentColor = rgb2hsl(LinToRgba(currentColor));
                    isRGBColor = false;
                }
            } else {
                if (!isRGBColor) {
                    currentColor = rgbaToLiner(hsl2rgb(currentColor));
                    isRGBColor = true;
                }
            }

            const match = /^(alpha|hue|sat|lum|red|green|blue)(Off|Mod)?$/.exec(p.type);

            if (match) {
                let { 1: type, 2: mode } = match;
                let n = ColorPostion[type];

                let val = type == "hue" ? parseAngle(p.value) / 360 : parsePercentage(p.value);

                currentColor[n] = transformVal(currentColor[n], val, mode);

                // console.log(type, mode, n, isRGBColor);
            } else {
                const [r, g, b, a] = currentColor;
                let val = parsePercentage(p.value);

                let rgb = [r, g, b];
                switch (p.type) {
                    case "shade":
                        rgb = rgb.map(v => minmax(v * val));
                        break;
                    case "tint":
                        val = 1 - val;
                        rgb = rgb.map(v => val > 0 ? v * (1 - val) + val : v * (1 + val));
                        break;
                    default:
                        console.log("color transform", p.type, p.toString());
                }

                currentColor = [...rgb as [number, number, number], a];
            }
        })
    }

    if (!isRGBColor) {
        currentColor = rgbaToLiner(hsl2rgb(currentColor));
    }

    const nrgba = LinToRgba(currentColor);

    //@ts-ignore
    if (color.color) {
        //@ts-ignore
        color.color = saveColor(nrgba);
    }

    return nrgba;
}

export function transformTheme(color: Color, theme: any) {
    if (color?.schame) {
        color.rgba = parseColorToRgba(theme[color.schame]);
    }
}

export function transformFillTheme(fill: Fill | undefined, theme: any) {
    if (!fill) return;

    switch (fill.type) {
        case FillType.SolidColor:
            transformTheme(fill.color, theme);
            break;
        case FillType.Gradient:
            fill.gsList.forEach(p => {
                transformTheme(p.color, theme);
            })
            break;
    }
}

export function transformFillThemeToColor(fill: Fill | undefined, theme: any) {
    transformFillTheme(fill, theme);

    return transformToBackground(fill);
}

export function getBaseColor(color: XmlNode): Color {
    const rgb = getRgbColor(color);

    return joinColor({ rgba: rgb }, color);
}

export function rgbToString(color: Color) {
    const [r, g, b, a] = transformColor(color);
    return `rgba(${[r, g, b].map(p => Math.round(p * 255))}, ${Math.round(a * 100) / 100})`;
}

function parseHex(col: number) {
    let val = Math.round(col * 255).toString(16);

    return val.length == 1 ? "0" + val : val;
}

function saveColor(rgba: RGBColor) {
    const [r, g, b, a] = rgba;

    if (a === 1) {
        return "#" + [r, g, b].map(parseHex).join("").toUpperCase();
    } else {
        return "#" + rgba.map(parseHex).join("").toUpperCase();
    }
}

export function rgbToHex(color: Color, isPercentage = true): [val: string, alpha: number] {
    const [r, g, b, a] = transformColor(color);

    return [[r, g, b].map(parseHex).join("").toUpperCase(), isPercentage ? parseToPercentage(a) : a];
}

export function transformFill(fill: Fill) {
    if (!fill) return "none";

    switch (fill.type) {
        case FillType.NoFill:
            return "none";
        case FillType.SolidColor:
            return rgbToString(fill.color);
        default:
            return transformToBackground(fill);
    }
}

export function transformFillToColor(fill?: Fill) {
    if (!fill) return "transparent";

    switch (fill.type) {
        case FillType.NoFill:
            return "transparent";
        case FillType.SolidColor:
            return fill.color;
        default:
            return "transparent";
    }
}

function angleToPoints(angle: number, width: number, height: number) {
    // width = 100;
    // height = 50;
    // const ang = rectAngel(width / 2, height / 2, angle / 180 * Math.PI);

    // const dist = Math.tan(ang % 90);
    // const pos = Math.floor(angle / 45);
    let x1 = 0, y1 = 0, x2 = 0, y2 = 0;


    const dist = (width / 2) * Math.tan(Math.atan(height / width) * (angle / 45));
    const p = dist / height;

    console.log("====== pos", Math.tan(Math.atan(height / width) * (angle / 45)), p, dist);

    x1 = 0;
    y1 = (0.5 - p) * 100;
    y2 = (p + 0.5) * 100;
    x2 = 100;

    // const ang = (angle + 45) % 360;
    // const val = Math.sin((ang % 90) * Math.PI / 180);
    // let x1 = 0, y1 = 0, x2 = 0, y2 = 0;

    // var anglePI = angle * (Math.PI / 180);
    // let start = 0, end = 100 - start;
    // var angleCoords = {
    //     x1: Math.round(start + Math.sin(anglePI) * end) + "%",
    //     y1: Math.round(start + Math.cos(anglePI) * end) + "%",
    //     x2: Math.round(start + Math.sin(anglePI + Math.PI) * end) + "%",
    //     y2: Math.round(start + Math.cos(anglePI + Math.PI) * end) + "%",
    // };


    // console.log("angleCoords ang", ang / Math.PI * 180, x1, y1, x2, y2);

    return { x1, y1, x2, y2 };
}

export function transformBackgroundSvg(background: Background, id: string, width: number, height: number) {
    const bgFill = parseBackground(background, width, height);

    return transformFilltoSvg(bgFill, id, width, height);
}

export function transformFilltoSvg(fill: Fill | undefined, id: string, width: number, height: number): [string, JSXNode?] {
    if (!fill) return ["none", undefined];

    let fillvalue = "none";
    let defs: JSXNode | undefined;
    const idval = id;

    switch (fill.type) {
        case FillType.NoFill:
            break;
        case FillType.SolidColor:
            fillvalue = rgbToString(fill.color);
            break;
        case FillType.Blip:
            fillvalue = `url(#${idval})`;

            defs = createBlipFill(fill, idval, width, height);
            break;
        case FillType.Gradient:
            fillvalue = `url(#${idval})`;

            defs = createGradientFill(fill, idval, width, height);
            break;
    }
    return [fillvalue, defs];
}
export interface Background {
    data: {
        color: string
        colors: { color: string, opacity: number, offset: number }[]
        opacity: number
        url: string
        scaled: boolean
        mode: string
        angle: number
    }
    type: "color" | "image" | "linear" | "radial" | string
}

function parseColorToRgba(color: string, opacity: number = 1): RGBColor {
    if (color in presetColor) {
        return parsePresetColor(color as keyof typeof presetColor);
    }

    const hexMatch = /^#([0-9a-fA-f]{1,2})([0-9a-fA-f]{1,2})([0-9a-fA-f]{1,2})([0-9a-fA-f]{1,2})?/.exec(color)

    if (hexMatch) {
        const [all, r, g, b, a] = hexMatch;
        const [r1, g1, b1, a1] = [r, g, b, a].map(p => parseInt((p ? (p.length === 1 ? p + p : p) : "FF"), 16) / 255)

        return [r1, g1, b1, a1 * opacity];
    }

    const rgbaMatch = /rgba?\((\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*([.\d]+))?\)/.exec(color)

    if (rgbaMatch) {
        const [all, r, g, b, a] = rgbaMatch;

        return [...[r, g, b].map(p => parseInt(p) / 255), parseFloat(a || "1") * opacity] as [number, number, number, number];
    }

    return [0, 0, 0, opacity];
}

export function parseColorString(color: string, opacity: number = 1, schame?: string, transform?: any): Color {
    const c: Color = {
        rgba: parseColorToRgba(color, opacity)
    }

    if (schame) {
        c.schame = schame;
    }

    if (transform) {
        c.transform = transform;
    }

    return c;
}

export function parseColorToFill(color: Color | string): Fill {
    if (color == "none" || color == "transparent") {
        return NoFill;
    }

    if (typeof color === "string") {
        color = parseColorString(color)
    }

    return {
        type: FillType.SolidColor,
        color
    }
}

function parseColor(color: string, opacity = 1, schame?: string, transform?: any): Fill {
    if (color == "none" || color == "transparent" || opacity == 0) {
        return NoFill;
    }

    return {
        type: FillType.SolidColor,
        color: parseColorString(color, opacity, schame, transform)
    };
}

function parseColorsList(colors: any[]) {
    return colors.map((p) => ({ color: parseColorString(p.color, p.opacity, p.schame, p.transform), pos: p.offset }));
}

export function parserFontLine(font: any): LineProperties {
    return { stroke: parseColor(font.stroke || "none"), strokeWidth: font.strokeWidth };
}

export function parseFontColor(font: any) {
    if (font.fill) {
        switch (font.fill.type) {
            case "radial":
            case "linear":
                return parseBackground({ type: font.fill.type, data: font.fill }, 0, 0);
        }
    }

    if (font.color) {
        return parseColor(font.color, font.opacity);
    }

    if (font.fontFill) {
        return font.fontFill;
    }
}

export function parseBackground({ type, data }: Background = {} as any, cwidth: number, cheight: number): Fill {
    switch (type) {
        case "color": {
            const { color, opacity, schame, transform } = typeof data == "string" ? { color: data, opacity: 1 } as any : data;
            // console.log("parseBackground======", parseColor(color, opacity));
            // if (isNaN(parseColor(color, opacity).color[3]))
            //     debugger;
            return parseColor(color, opacity, schame, transform);
        }
        case "image": {
            let { url, fillRect, rect, tile, width, height, fitType } = data as any;
            const ws = cwidth / width, hs = cheight / height;

            if (fitType == "cover") {
                if (ws > hs) {
                    const d = (height * ws - cheight) / cheight / 2
                    fillRect = [0, -d, 0, -d];
                } else {
                    const d = (width * hs - cwidth) / cwidth / 2
                    fillRect = [-d, 0, -d, 0];
                }
            }

            return {
                type: FillType.Blip,
                url,
                fillRect,
                tile,
                rect,
                width,
                height,
                opacity: 1
            } as BlipFill
        }
        case "linear":
        case "radial":
            return {
                type: FillType.Gradient,
                gsList: parseColorsList(data.colors),
                scaled: data.scaled,
                angle: data.angle,
                mode: data.mode,
                shade: type == "linear" ? "lin" : "path"
            }
        default:
            return NoFill;
    }
}

export function transformToBackground(fill: Fill = NoFill) {
    const { type, ...ohter } = fill;

    switch (type) {
        case FillType.NoFill:
            return {
                data: "transparent",
                type: "color"
            };
        case FillType.SolidColor:
            let [color, opacity] = rgbToHex(fill.color, false)

            return {
                data: {
                    color: "#" + color,
                    schame: fill.color.schame,
                    transform: fill.color.transform,
                    opacity
                },
                type: "color"
            }
        case FillType.Gradient:
            let colors = fill.gsList.map(({ pos, color: fill }) => {
                let [color, opacity] = rgbToHex(fill, false);

                return {
                    color: "#" + color,
                    offset: pos,
                    transform: fill.transform,
                    schame: fill.schame,
                    opacity
                }
            })
            return {
                data: {
                    colors,
                    angle: fill.angle,
                    mode: fill.mode,
                },
                type: fill.shade == "lin" ? "linear" : "radial"
            }
        case FillType.Blip:
            return {
                data: {
                    ...ohter
                },
                type: "image"
            }
    }
}