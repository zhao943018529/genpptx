import { renderString } from "@genpptx/ppt-jsx";
import type { JSXNode } from "@genpptx/ppt-jsx";
import { NameSpace, NameSpaceContentType } from "./namespace.js";
import JSZip from "jszip";
import { concatAndResolveUrl, fileHash, formatString, parsePointToEmu, relative, replaceUndefinedKey, replaceUndefinedValue, tryParsePointToEmu } from "./utils.js";
import { Geometry, LineProperties, ShapeProperties } from "./types.js";
import { parseGuides, Path } from "./create-geometry.js";
import { RGBColor, rgbToHex, Fill, FillType, Background, parseBackground, parseFontColor, parserFontLine, Color, parseColorString, parseColorToFill } from "./color.js";
import { parsePercentage, parseToEmuAngle, parseToPercentage } from "./xml-node.js";
import { Theme } from "./theme.js";
import { getFontFamily } from "./font-format.js";
import { jsx } from "@genpptx/ppt-jsx/jsx-runtime";



export interface Template {
    version: string
    pageType: "page"
    global: {
        width: number
        height: number
    },
    layouts: Page[]
    templates?: Page[]
    master?: any[]
}

const DEFAULT_MASTER = {
    theme: {
        dk1: '#000000',
        lt1: '#FFFFFF',
        dk2: '#44546A',
        lt2: '#E7E6E6',
        accent1: '#4472C4',
        accent2: '#ED7D31',
        accent3: '#A5A5A5',
        accent4: '#FFC000',
        accent5: '#5B9BD5',
        accent6: '#70AD47',
        hlink: '#0563C1',
        folHlink: '#954F72'
    }
};

const PRESENTATION_NAMESPACES = {
    xmlns: 'http://schemas.openxmlformats.org/presentationml/2006/main',
    'xmlns:p': 'http://schemas.openxmlformats.org/presentationml/2006/main',
    'xmlns:a': 'http://schemas.openxmlformats.org/drawingml/2006/main',
    'xmlns:r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
};

interface BaseInfo {
    name: string;
    top: number;
    left: number;
    width: number;
    height: number;
    rotate: number;
    flipH: boolean;
    flipV: boolean;
}

interface TextProps {
    t?: 0
    content: string
    fontSize: number
    fontFamily: string;
    color: string;
    letterSpacing?: number;
    italic?: boolean;
    bold?: boolean;
    fontWeight?: number;
    fontStyle?: string;
    underline?: boolean;
    decoration?: string;
    lineThrough?: boolean;
}

interface OMMLProps {
    t: 1
    content: undefined
    omml: string
}

interface Text extends BaseInfo {
    type: "text",
    contents: (TextProps | OMMLProps)[]
    shape?: ShapeProperties;
    pad?: [number, number, number, number]
    isVertical?: boolean;
    textAlign: string;
    lineHeight: number;
    verticalType: string;
    autoFit: boolean;
    adaptive: boolean;
    fontScale?: number;
}

interface Image extends BaseInfo {
    type: "image" | "video"
    src: string
    opacity: number;
    shapeMask: any;
    originHeight: number;
    originWidth: number;
    isVideo: boolean;
    bgUrl: string;
    imageTransform: [a: number, b: number, c: number, d: number, tx: number, ty: number]
}

interface Group extends GroupLike {
    type: "group"
    name: string;
    top: number;
    left: number;
}

interface Connector extends BaseInfo {
    type: "connector"
    shape: ShapeProperties;
}

interface MathElement extends BaseInfo {
    type: "math"
    mathml: string,
    style: any
}

interface TabelData {
    columnInfos: { width: number }[]
    rowsInfos: {
        cells: {
            content: string,
            styles?: {
                background: any,
                "border-color": any[],
                "border-style": string,
                "border-width": string,
                color: string,
                "font-size": string,
                "font-weight": number,
                "font-style": string,
                "text-decoration": string,
                "fontFamily": string,
                "text-align": string,
                "vertical-align": string,
                border: { fill: Fill, type: string, width: number }[];
                textProps: TextProps
            },
            rowspan: number,
            colspan: number,
            hMerge?: number,
            vMerge?: number
        }[],
        row: number,
        height: number
    }[]
}

interface Table extends BaseInfo {
    type: "table"
    tableData: TabelData
    styleId: string;
    gridCols: number[]
    gridRows: {
        cells: {
            row: number,
            col: number,
            rowspan: number,
            colspan: number,
            hMerge?: number,
            vMerge?: number,
            background: Fill,
            borders: any[],
            textBody: {
                contents: any[]
                paragraphStyle: any
            }
        }[],
        height: number
    }[]
}

interface ChartGraphic extends BaseInfo {
    type: "oxchart"
}

type Element = Group | Image | Text | Connector | Table | ChartGraphic | MathElement;

interface Page {
    background: Background
    elements: Element[]
    notes: { body: string }
}

interface GroupLike {
    elements: Element[]
    range?: [number, number, number, number];
}


export interface BuildContext {
    chartCount: number
    link(name: string, type: string): string;
    relation(name: string, type: string, build: JSXNode, justFile?: boolean): string;
    getId(): number
    addFile(type: string, src: string): string
    addFontText(text: string, fontFamily?: string): string
    embeddFont(): [fontName: string, id: string][];
    embedFonts: boolean,
    isEmbedAllFontText: boolean
}

function transformColor() {

}

function Color({ color }: { color: Color }) {
    if (color.schame) {
        return <a:schemeClr val={color.schame}>
            {color.transform?.map(p => (p.value !== undefined || p.value !== null) ? jsx("a:" + p.type, { val: typeof p.value == "number" ? Math.round(p.value) : parseInt(p.value) }) : undefined)}
        </a:schemeClr>
    } else {
        const [val, alpha] = rgbToHex(color);
        return <a:srgbClr val={val}>
            {typeof alpha == "number" && <a:alpha val={Math.round(alpha)} />}
        </a:srgbClr>
    }
}

function RelativeRect({ mode, isFill }: { mode: string, isFill: boolean }) {
    let attr: any = {};
    let keys = "tlbr".split("");

    switch (mode) {
        case "tl":
        case "tr":
        case "br":
        case "bl":
            let has = new Set(mode.split(""));
            keys.forEach((val) => {
                if (isFill && has.has(val)) {
                    attr[val] = 100000
                }

                if (!isFill && !has.has(val)) {
                    attr[val] = -100000
                }
            })
            break;
        case "ctr":
        default:
            if (isFill) {
                attr.l = 50000;
                attr.t = 50000;
                attr.r = 50000;
                attr.b = 50000;
            }
    }

    return isFill ? <a:fillToRect {...attr} /> : <a:tileRect {...attr} />
}

function splitProps(array: any[], keys: string) {
    let k = keys.split(",")
    let obj: any = {};

    array.map((p, i) => {
        let { 1: type, 2: key } = /^(%|^)?(\w+)$/.exec(k[i]) ?? [];

        if (typeof p === "number") {
            switch (type) {
                case "%":
                    p = parseToPercentage(p);
                    break;
                case "^":
                    p = parseToEmuAngle(p);
                    break;
                default:
                    p = parsePointToEmu(p);
            }
        }

        obj[key] = p;
    })

    return obj;
}

export function FillNode({ fill }: { fill: Fill }, context: BuildContext) {
    if (!fill) return <a:noFill />;
    switch (fill.type) {
        case FillType.SolidColor:
            return <a:solidFill>
                <Color color={fill.color} />
            </a:solidFill>;
        case FillType.Gradient:
            return <a:gradFill>
                <a:gsLst>
                    {fill.gsList.map((p) => <a:gs pos={parseToPercentage(p.pos)}>
                        <Color color={p.color} />
                    </a:gs>)}
                </a:gsLst>
                {
                    fill.shade == "lin" ?
                        <a:lin ang={parseToEmuAngle(fill.angle || 0)} scaled={fill.scaled ? 1 : 0}></a:lin> :
                        <>
                            <a:path path="circle">
                                <RelativeRect mode={fill.mode} isFill={true} />
                            </a:path>
                            <RelativeRect mode={fill.mode} isFill={false} />
                        </>

                }
            </a:gradFill>;
        case FillType.Blip:
            const { rect, fillRect, tile } = fill

            return <a:blipFill>
                <a:blip r:embed={context.addFile(NameSpace.image, fill.url)}>
                </a:blip>
                {rect && <a:srcRect  {...splitProps(rect, "%l,%t,%r,%b")} />}
                {fillRect ? <a:stretch><a:fillRect {...splitProps(fillRect, "%l,%t,%r,%b")} /></a:stretch> : (tile && <a:tile {...splitProps(tile, "tx,ty,%sx,%sy,algn")} />)}
            </a:blipFill>;
        case FillType.NoFill:
        default:
            return <a:noFill />
    }
}

function LineJoin({ type }: { type: string }) {
    switch (type) {
        case "round":
            return <a:round />;
        case "bevel":
            return <a:bevel />;
        case "miter":
            return <a:miter />;
    }
    return null;
}

function parseLineCap(cap?: string) {
    switch (cap) {
        case "round": return "rnd";
        case "butt": return "flat";
        case "square": return "sq";
    }
}

function DashType({ dash }: { dash: string | [number, number][] }) {
    if (typeof dash == "string") {
        return <a:prstDash val={dash} />
    } else {
        return <a:custDash>
            {dash.map(([d, sp]) => <a:ds d={d} sp={sp} />)}
        </a:custDash>
    }
}

function LnChildren({ stroke, strokeWidth, linecap, linedash, linejoin, headEnd, tailEnd }: LineProperties) {
    return <>
        <FillNode fill={stroke} />
        {linedash && <DashType dash={linedash} />}
        {linejoin && <LineJoin type={linejoin} />}
        {headEnd && <a:headEnd {...headEnd} />}
        {tailEnd && <a:tailEnd {...tailEnd} />}
    </>
}

export function Ln({ stroke, strokeWidth, linecap, linedash, linejoin, headEnd, tailEnd }: LineProperties) {
    return <a:ln {...strokeWidth && { w: parsePointToEmu(strokeWidth) }} cap={parseLineCap(linecap)}>
        <FillNode fill={stroke} />
        {linedash && <DashType dash={linedash} />}
        {linejoin && <LineJoin type={linejoin} />}
        {headEnd && <a:headEnd {...headEnd} />}
        {tailEnd && <a:tailEnd {...tailEnd} />}
    </a:ln>
}

function SlideMaster({ master = DEFAULT_MASTER, id = 1 }: any, context: BuildContext) {
    const miniLayoutId = 2147483649;

    context.relation(`../theme/theme${id}.xml`, NameSpace.theme, <Theme theme={master.theme} />);

    return <sldMaster {...PRESENTATION_NAMESPACES}>
        <cSld>
            <spTree>
                <nvGrpSpPr>
                    <cNvPr id="1" name=""></cNvPr>
                    <cNvGrpSpPr></cNvGrpSpPr>
                    <nvPr></nvPr>
                </nvGrpSpPr>
                <grpSpPr></grpSpPr>
            </spTree>
        </cSld>
        <clrMap {...master.clrMap ?? { bg1: "lt1", tx1: "dk1", bg2: "lt2", tx2: "dk2", accent1: "accent1", accent2: "accent2", accent3: "accent3", accent4: "accent4", accent5: "accent5", accent6: "accent6", hlink: "hlink", folHlink: "folHlink" }} />
        <sldLayoutIdLst>
            {<sldLayoutId id={miniLayoutId} r:id={context.relation(`../slideLayouts/slideLayout1.xml`, NameSpace.slideLayout, <SlideLayout />)} />}
        </sldLayoutIdLst>
    </sldMaster>
}

// { page }: { page: Page }
function SlideLayout(data: any, context: BuildContext) {
    context.relation(`../slideMasters/slideMaster1.xml`, NameSpace.slideMaster, <SlideMaster />)

    return <sldLayout {...PRESENTATION_NAMESPACES}>
        <cSld>
            <spTree>
                <nvGrpSpPr>
                    <cNvPr id="1" name=""></cNvPr>
                    <cNvGrpSpPr></cNvGrpSpPr>
                    <nvPr></nvPr>
                </nvGrpSpPr>
                <grpSpPr></grpSpPr>
            </spTree>
        </cSld>
        <clrMapOvr>
            <a:masterClrMapping />
        </clrMapOvr>
    </sldLayout>
}

function Position({ element, isP = false }: { element: BaseInfo, isP?: boolean }) {
    let { left = 0, top = 0, width = 0, height = 0, rotate = 0, flipH, flipV } = element;
    if (isP) {
        return <p:xfrm rot={rotate ? parseToEmuAngle(rotate) : 0} flipH={flipH ? 1 : 0} flipV={flipV ? 1 : 0}>
            <a:off x={parsePointToEmu(left)} y={parsePointToEmu(top)} />
            <a:ext cx={parsePointToEmu(width)} cy={parsePointToEmu(height)} />
        </p:xfrm>
    } else {
        return <a:xfrm rot={rotate ? parseToEmuAngle(rotate) : 0} flipH={flipH ? 1 : 0} flipV={flipV ? 1 : 0}>
            <a:off x={parsePointToEmu(left)} y={parsePointToEmu(top)} />
            <a:ext cx={parsePointToEmu(width)} cy={parsePointToEmu(height)} />
        </a:xfrm>
    }
}

function Picture({ pic }: { pic: Image }, context: BuildContext) {
    let { width = 1, height = 1, imageTransform, originWidth = width, originHeight = height, opacity = 1, name = "图片", bgUrl, isVideo } = pic;

    let [a = 1, _b = 0, _c = 0, d = 1, tx = 0, ty = 0] = imageTransform || [];

    if (a == 0 || !a) a = 1;
    if (d == 0 || !d) d = 1;
    if (originWidth == 0) originWidth = width;
    if (originHeight == 0) originHeight = height;

    let sw = originWidth * a, sh = originHeight * d;
    let w = (1 - width / sw) / 2, h = (1 - height / sh) / 2;
    let x = tx / sw, y = ty / sh

    let fillRect = [w - x, h - y, w + x, h + y];

    return <pic>
        <nvPicPr>
            <cNvPr id={context.getId()} name={formatString(name)}></cNvPr>
            <cNvPicPr>
                <a:picLocks noChangeAspect="1" />
            </cNvPicPr>
            <nvPr>
                {
                    isVideo && <>
                        <a:videoFile r:link={context.addFile(NameSpace.Media, pic.src)} />
                        <p:extLst>
                            <p:ext uri="{DAA4B4D4-6D71-4841-9C94-3DE7FCFB9230}">
                                <p14:media xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" r:embed={context.addFile(NameSpace.Media, pic.src)} />
                            </p:ext>
                        </p:extLst>
                    </>
                }
            </nvPr>
        </nvPicPr>
        <blipFill>
            <a:blip r:embed={context.addFile(NameSpace.image, isVideo ? pic.bgUrl : pic.src)}>
                <a:alphaModFix amt={parseToPercentage(opacity ?? 1)} />
            </a:blip>
            {!isVideo && fillRect && <a:srcRect {...splitProps(fillRect, "%l,%t,%r,%b")} />}
            <a:stretch>
                <a:fillRect />
            </a:stretch>
        </blipFill>
        <spPr>
            <Position element={pic} />
            {pic.shapeMask ? <>
                <Shape {...pic.shapeMask.geometry} />
                <FillNode fill={pic.shapeMask.fill} />
                {pic.shapeMask.line && <Ln {...pic.shapeMask.line} />}
            </> : <a:prstGeom prst="rect">
                <a:avLst />
            </a:prstGeom>}
        </spPr>
    </pic>
}

function AvLst({ avList }: { avList: any }) {
    return <a:avLst>
        {Object.keys(avList).map(p => <a:gd name={p} fmla={`val ${avList[p]}`} />)}
    </a:avLst>
}

function GdLst({ gdList }: { gdList: any }) {
    return <a:gdLst>
        {Object.keys(gdList).map(p => <a:gd name={p} fmla={gdList[p]} />)}
    </a:gdLst>
}

function PathLst({ paths }: { paths: Path[] }) {
    return <a:pathLst>
        {paths.map(({ path, ...attrs }) => <a:path {...replaceUndefinedValue(attrs)}>{path.split(",").map(p => {
            const [type, args] = parseGuides(p);

            switch (type) {
                case "M": {
                    const [x, y] = args;
                    return <a:moveTo>
                        <a:pt x={tryParsePointToEmu(x)} y={tryParsePointToEmu(y)} />
                    </a:moveTo>
                }
                case "L": {
                    const [x, y] = args;
                    return <a:lnTo>
                        <a:pt x={tryParsePointToEmu(x)} y={tryParsePointToEmu(y)} />
                    </a:lnTo>
                }
                case "C": {
                    const [x1, y1, x2, y2, x, y] = args;
                    return <a:cubicBezTo>
                        <a:pt x={tryParsePointToEmu(x1)} y={tryParsePointToEmu(y1)} />
                        <a:pt x={tryParsePointToEmu(x2)} y={tryParsePointToEmu(y2)} />
                        <a:pt x={tryParsePointToEmu(x)} y={tryParsePointToEmu(y)} />
                    </a:cubicBezTo>
                }
                case "AT": {
                    const [wR, hR, stAng, swAng] = args;
                    return <a:arcTo wR={wR} hR={hR} stAng={stAng} swAng={swAng} />
                }
                case "Q": {
                    const [x1, y1, x, y] = args;
                    return <a:quadBezTo>
                        <a:pt x={tryParsePointToEmu(x1)} y={tryParsePointToEmu(y1)} />
                        <a:pt x={tryParsePointToEmu(x)} y={tryParsePointToEmu(y)} />
                    </a:quadBezTo>
                }
                case "Z":
                    return <a:close />
            }
        })}</a:path>)}
    </a:pathLst>
}

function Shape(geometry: Geometry) {
    if (!geometry.type && !(geometry as any).info) {
        geometry = { type: "rect", avList: {} };
    }

    if (geometry.type) {
        return <a:prstGeom prst={geometry.type}>
            {geometry.avList && <AvLst avList={geometry.avList} />}
        </a:prstGeom>
    } else {
        const custGeom = geometry as import('./types.js').custGeom;
        const [l, t, r, b] = (custGeom?.info?.rect || "l,t,r,b").split(",");
        return <a:custGeom>
            {custGeom.info.av && <AvLst avList={custGeom.info.av} />}
            {custGeom.info.gd && <GdLst gdList={custGeom.info.gd} />}
            {<a:rect l={l} t={t} r={r} b={b} />}
            {custGeom.info.paths && <PathLst paths={custGeom.info.paths} />}
        </a:custGeom>
    }
}

function textAlign(algn: string) {
    switch (algn) {
        case "left":
            return "l";
        case "right":
            return "r";
        case "center":
            return "ctr";
        case "justify":
            return "just";
        case "dist":
            return "dist";
        default:
            return "l";
    }
}

function textAnchoringType(algn: string) {
    switch (algn) {
        case "middle":
            return "ctr";
        case "bottom":
            return "b";
        default:
            return "t";
    }
}

function verticalType(type: string) {
    switch (type) {
        case "top":
            return "t";
        case "bottom":
            return "b";
        case "center":
        default:
            return "ctr";
    }
}

function EffectLst({ effects }: any) {
    return <a:effectLst>{
        "blur,fillOverlay,glow,innerShdw,outerShdw,prstShdw,reflection,softEdge".split(",").filter(p => p in effects && effects[p]).map(p => {
            switch (p) {
                case "outerShdw":
                    const { dist, dir, sx, sy, kx, ky, algn, rotWithShape, blur, color } = effects[p]

                    const attrs = {
                        dist: parsePointToEmu(dist),
                        blurRad: parsePointToEmu(blur),
                        dir: parseToEmuAngle(dir),
                        sx: parseToPercentage(sx),
                        sy: parseToPercentage(sy),
                        kx: parseToEmuAngle(kx),
                        ky: parseToEmuAngle(ky),
                        algn,
                        rotWithShape: rotWithShape ? "1" : "0"
                    }

                    return <a:outerShdw {...attrs}>
                        <Color color={color} />
                    </a:outerShdw>
            }
        })
    }</a:effectLst>
}

function TextProps(element: TextProps) {
    let props: any = {};

    if (element.bold || (element.fontWeight && element.fontWeight > 400)) {
        props.b = "1";
    }

    if (element.italic || element.fontStyle == "italic") {
        props.i = "1";
    }

    if (element.underline || element.decoration === "underline") {
        props.u = "sng";
    }

    if (element.lineThrough || element.decoration === "line-through") {
        props.strike = "sngStrike";
    }

    return props;
}

function ShapeTextChoice({ element }: { element: Text }, context: BuildContext) {
    let hasOMML = element.contents.filter(p => p.t).length;

    return hasOMML ? <mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006">
        <mc:Choice xmlns:a14="http://schemas.microsoft.com/office/drawing/2010/main" Requires="a14">
            <ShapeText element={element} />
        </mc:Choice>
        <mc:Fallback>
            <ShapeText element={element} noOMML={true} />
        </mc:Fallback>
    </mc:AlternateContent> : <ShapeText element={element} />
}

function ShapeText({ element, noOMML }: { element: Text, noOMML?: boolean }, context: BuildContext) {
    const { shape = { geometry: { type: "rect", avList: {} } } as ShapeProperties, name = "标题 1" } = element;

    const { geometry } = shape

    let padding = [0, 0, 0, 0];

    if (element.pad) {
        padding = element.pad.map(p => {
            return parsePointToEmu(p)
        }) as [number, number, number, number];
    }

    return <sp>
        <nvSpPr>
            <cNvPr id={context.getId()} name={formatString(name)}>
            </cNvPr>
            <cNvSpPr txBox="1" />
            <nvPr />
        </nvSpPr>
        <spPr>
            <Position element={element} />
            <Shape {...geometry} />
            <FillNode fill={shape.fill} />
            {shape.line && <Ln {...shape.line} />}
            {shape.effects && <EffectLst effects={shape.effects} />}
        </spPr>
        <txBody>
            <a:bodyPr vert={element.isVertical ? "eaVert" : "horz"} wrap={element.adaptive === true ? "none" : "square"} lIns={padding[0]} tIns={padding[1]} rIns={padding[2]} bIns={padding[3]} rtlCol="0" anchor={verticalType(element.verticalType)}>
                {element.autoFit && <a:spAutoFit />}
            </a:bodyPr>
            <a:lstStyle />
            <a:p>
                <a:pPr algn={textAlign(element.textAlign || "left")}>
                    <a:lnSpc>
                        <a:spcPct val={parseToPercentage(element.lineHeight)} />
                    </a:lnSpc>
                </a:pPr>
                {(element.contents || []).filter(p => p.content).map(p => { const tp = p as TextProps; return <a:r>
                    <a:rPr kumimoji="1" lang="en-US" altLang="zh-CN" sz={Math.round((tp.fontSize || 12) * (element.fontScale ?? 1) * 100)} {...TextProps(tp)}>
                        {<Ln {...parserFontLine(tp)} />}
                        <FillNode fill={parseFontColor(tp)} />
                        <a:latin typeface={getFontFamily(tp.fontFamily ?? "")} />
                        <a:ea typeface={getFontFamily(tp.fontFamily ?? "")} />
                        <a:cs typeface={getFontFamily(tp.fontFamily ?? "")} />
                    </a:rPr>
                    <a:t>{formatString(context.addFontText(tp.content, tp.fontFamily))}</a:t>
                </a:r>; })}
                <a:endParaRPr kumimoji="1" lang="zh-CN" altLang="en-US" />
            </a:p>
        </txBody>
    </sp>
}

function Connector({ element }: { element: Connector }, context: BuildContext) {
    const { shape = { geometry: { type: "line", avList: {} } } as ShapeProperties, name = "线条 1" } = element;

    let { geometry = { type: "line", avList: {} } } = shape

    return <cxnSp>
        <nvCxnSpPr>
            <cNvPr id={context.getId()} name={formatString(name)}>
            </cNvPr>
            <cNvCxnSpPr />
            <nvPr />
        </nvCxnSpPr>
        <spPr>
            <Position element={element} />
            <Shape {...geometry} />
            <FillNode fill={shape.fill} />
            {shape.line && <Ln {...shape.line} />}
        </spPr>
    </cxnSp>
}

function Chart({ element }: any, context: BuildContext) {
    // context.relation(`./colors${context.chartCount + 1}.xml`, "http://schemas.microsoft.com/office/2011/relationships/chartColorStyle", <ChartColors />, true)
    // context.relation(`./style${context.chartCount + 1}.xml`, "http://schemas.microsoft.com/office/2011/relationships/chartStyle", <ChartStyle />, true)

    const { title, axList, charts } = element;

    let dataCount = 0;

    let axMap = axList?.reduce((list: Record<string, any>, ax: any) => {
        list[ax.type] = ax;
        return list;
    }, {})

    return <c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart"
        xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
        xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
        xmlns:c16r2="http://schemas.microsoft.com/office/drawing/2015/06/chart">
        <c:date1904 val="0" />
        <c:lang val="zh-CN" />
        <c:roundedCorners val="0" />
        <mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006">
            <mc:Choice Requires="c14" xmlns:c14="http://schemas.microsoft.com/office/drawing/2007/8/2/chart">
                <c14:style val="102" />
            </mc:Choice>
            <mc:Fallback>
                <c:style val="2" />
            </mc:Fallback>
        </mc:AlternateContent>
        <c:chart>
            {title && (({ contents, ...pa }) => <c:title>
                <c:tx>
                    <c:rich>
                        <a:bodyPr rot="0" spcFirstLastPara="1" vertOverflow="ellipsis" vert="horz" wrap="square"
                            anchor="ctr" anchorCtr="1" />
                        <a:lstStyle />
                        <a:p>
                            <a:pPr algn={textAlign(pa.textAlign)}>
                                <a:lnSpc>
                                    <a:spcPct val={parseToPercentage(pa.lineHeight)} />
                                </a:lnSpc>
                            </a:pPr>
                            {(contents || []).filter((p: any) => p.content).map((p: any) => <a:r>
                                <a:rPr kumimoji="1" lang="en-US" altLang="zh-CN" sz={Math.round((p.fontSize || 12) * (p.fontScale ?? 1) * 100)} {...TextProps(p)}>
                                    {<Ln {...parserFontLine(p)} />}
                                    <FillNode fill={parseFontColor(p)} />
                                    <a:latin typeface={getFontFamily(p.fontFamily)} />
                                    <a:ea typeface={getFontFamily(p.fontFamily)} />
                                    <a:cs typeface={getFontFamily(p.fontFamily)} />
                                </a:rPr>
                                <a:t>{formatString(context.addFontText(p.content, p.fontFamily))}</a:t>
                            </a:r>)}
                            <a:endParaRPr lang="zh-CN" altLang="en-US" sz="1862" b="0" i="0" u="none"
                                strike="noStrike" kern="1200" spc="0" baseline="0" dirty="0">
                                <a:solidFill>
                                    <a:prstClr val="black">
                                        <a:lumMod val="65000" />
                                        <a:lumOff val="35000" />
                                    </a:prstClr>
                                </a:solidFill>
                            </a:endParaRPr>
                        </a:p>
                    </c:rich>
                </c:tx>
                <c:overlay val="0" />
                <c:spPr>
                    <a:noFill />
                    <a:ln>
                        <a:noFill />
                    </a:ln>
                    <a:effectLst />
                </c:spPr>
                <c:txPr>
                    <a:bodyPr rot="0" spcFirstLastPara="1" vertOverflow="ellipsis" vert="horz" wrap="square"
                        anchor="ctr" anchorCtr="1" />
                    <a:lstStyle />
                    <a:p>
                        <a:pPr marL="0" marR="0" lvl="0" indent="0" algn="ctr" defTabSz="914400" rtl="0"
                            eaLnBrk="1" fontAlgn="auto" latinLnBrk="0" hangingPunct="1">
                            <a:lnSpc>
                                <a:spcPct val="100000" />
                            </a:lnSpc>
                            <a:spcBef>
                                <a:spcPts val="0" />
                            </a:spcBef>
                            <a:spcAft>
                                <a:spcPts val="0" />
                            </a:spcAft>
                            <a:buClrTx />
                            <a:buSzTx />
                            <a:buFontTx />
                            <a:buNone />
                            <a:tabLst />
                            <a:defRPr sz="1862" b="0" i="0" u="none" strike="noStrike" kern="1200" spc="0"
                                baseline="0">
                                <a:solidFill>
                                    <a:prstClr val="black">
                                        <a:lumMod val="65000" />
                                        <a:lumOff val="35000" />
                                    </a:prstClr>
                                </a:solidFill>
                                <a:latin typeface="+mn-lt" />
                                <a:ea typeface="+mn-ea" />
                                <a:cs typeface="+mn-cs" />
                            </a:defRPr>
                        </a:pPr>
                        <a:endParaRPr lang="zh-CN" />
                    </a:p>
                </c:txPr>
            </c:title>)(title)}
            <c:autoTitleDeleted val="0" />
            <c:plotArea>
                <c:layout>
                    <c:manualLayout>
                        <c:layoutTarget val="inner" />
                        <c:xMode val="edge" />
                        <c:yMode val="edge" />
                        <c:x val="5.1987081692913384E-2" />
                        <c:y val="0.14195908357232864" />
                        <c:w val="0.94801291830708656" />
                        <c:h val="0.74662774202899307" />
                    </c:manualLayout>
                </c:layout>
                {charts.map((p: any, i: number) => {
                    let index = dataCount;
                    dataCount += p.data.length;
                    console.log("index===", index)
                    return null;
                })}
                <c:catAx>
                    <c:axId val="34780479" />
                    <c:scaling>
                        <c:orientation val="minMax" />
                    </c:scaling>
                    <c:delete val="0" />
                    <c:axPos val="b" />
                    <c:numFmt formatCode="General" sourceLinked="1" />
                    <c:majorTickMark val="none" />
                    <c:minorTickMark val="none" />
                    <c:tickLblPos val="nextTo" />
                    <c:spPr>
                        <a:noFill />
                        <a:ln w="9525" cap="flat" cmpd="sng" algn="ctr">
                            <a:solidFill>
                                <a:schemeClr val="tx1">
                                    <a:lumMod val="15000" />
                                    <a:lumOff val="85000" />
                                </a:schemeClr>
                            </a:solidFill>
                            <a:round />
                        </a:ln>
                        <a:effectLst />
                    </c:spPr>
                    <c:txPr>
                        <a:bodyPr rot="-60000000" spcFirstLastPara="1" vertOverflow="ellipsis" vert="horz"
                            wrap="square" anchor="ctr" anchorCtr="1" />
                        <a:lstStyle />
                        <a:p>
                            <a:pPr>
                                <a:defRPr sz="1197" b="0" i="0" u="none" strike="noStrike" kern="1200" baseline="0">
                                    {<FillNode fill={axMap.catAx.tx.contents[0].fontFill} />}
                                    <a:latin typeface="+mn-lt" />
                                    <a:ea typeface="+mn-ea" />
                                    <a:cs typeface="+mn-cs" />
                                </a:defRPr>
                            </a:pPr>
                            <a:endParaRPr lang="zh-CN" />
                        </a:p>
                    </c:txPr>
                    <c:crossAx val="2059076176" />
                    <c:crosses val="autoZero" />
                    <c:auto val="1" />
                    <c:lblAlgn val="ctr" />
                    <c:lblOffset val="100" />
                    <c:noMultiLvlLbl val="0" />
                </c:catAx>
                <c:valAx>
                    <c:axId val="2059076176" />
                    <c:scaling>
                        <c:orientation val="minMax" />
                    </c:scaling>
                    <c:delete val="0" />
                    <c:axPos val="l" />
                    <c:majorGridlines>
                        <c:spPr>
                            <Ln  {...axMap.valAx.majorGridlines.line} />
                            {/* <a:ln w="9525" cap="flat" cmpd="sng" algn="ctr">
                                <a:solidFill>
                                    <a:schemeClr val="accent2" />
                                </a:solidFill>
                                <a:round />
                            </a:ln> */}
                            <a:effectLst />
                        </c:spPr>
                    </c:majorGridlines>
                    <c:numFmt formatCode="#,##0.00_);[Red]\(#,##0.00\)" sourceLinked="0" />
                    <c:majorTickMark val="none" />
                    <c:minorTickMark val="none" />
                    <c:tickLblPos val="nextTo" />
                    <c:spPr>
                        <a:noFill />
                        <a:ln>
                            <a:noFill />
                        </a:ln>
                        <a:effectLst />
                    </c:spPr>
                    <c:txPr>
                        <a:bodyPr rot="-60000000" spcFirstLastPara="1" vertOverflow="ellipsis" vert="horz"
                            wrap="square" anchor="ctr" anchorCtr="1" />
                        <a:lstStyle />
                        <a:p>
                            <a:pPr>
                                <a:defRPr sz="1197" b="0" i="0" u="none" strike="noStrike" kern="1200" baseline="0">
                                    <a:solidFill>
                                        <a:schemeClr val="tx1">
                                            <a:lumMod val="65000" />
                                            <a:lumOff val="35000" />
                                        </a:schemeClr>
                                    </a:solidFill>
                                    <a:latin typeface="+mn-lt" />
                                    <a:ea typeface="+mn-ea" />
                                    <a:cs typeface="+mn-cs" />
                                </a:defRPr>
                            </a:pPr>
                            <a:endParaRPr lang="zh-CN" />
                        </a:p>
                    </c:txPr>
                    <c:crossAx val="34780479" />
                    <c:crosses val="autoZero" />
                    <c:crossBetween val="between" />
                </c:valAx>
                <c:spPr>
                    <a:noFill />
                    <a:ln>
                        <a:noFill />
                    </a:ln>
                    <a:effectLst />
                </c:spPr>
            </c:plotArea>
            <c:legend>
                <c:legendPos val="b" />
                <c:layout>
                    <c:manualLayout>
                        <c:xMode val="edge" />
                        <c:yMode val="edge" />
                        <c:x val="0.37414591535433078" />
                        <c:y val="0.94791336781907864" />
                        <c:w val="0.2517080462598425" />
                        <c:h val="4.6966383957738188E-2" />
                    </c:manualLayout>
                </c:layout>
                <c:overlay val="0" />
                <c:spPr>
                    <a:noFill />
                    <a:ln>
                        <a:noFill />
                    </a:ln>
                    <a:effectLst />
                </c:spPr>
                <c:txPr>
                    <a:bodyPr rot="0" spcFirstLastPara="1" vertOverflow="ellipsis" vert="horz" wrap="square"
                        anchor="ctr" anchorCtr="1" />
                    <a:lstStyle />
                    <a:p>
                        <a:pPr>
                            <a:defRPr sz="1197" b="0" i="0" u="none" strike="noStrike" kern="1200" baseline="0">
                                <a:solidFill>
                                    <a:schemeClr val="tx1">
                                        <a:lumMod val="65000" />
                                        <a:lumOff val="35000" />
                                    </a:schemeClr>
                                </a:solidFill>
                                <a:latin typeface="+mn-lt" />
                                <a:ea typeface="+mn-ea" />
                                <a:cs typeface="+mn-cs" />
                            </a:defRPr>
                        </a:pPr>
                        <a:endParaRPr lang="zh-CN" />
                    </a:p>
                </c:txPr>
            </c:legend>
            <c:plotVisOnly val="1" />
            <c:dispBlanksAs val="gap" />
            <c:extLst>
                <c:ext uri="{56B9EC1D-385E-4148-901F-78D8002777C0}"
                    xmlns:c16r3="http://schemas.microsoft.com/office/drawing/2017/03/chart">
                    <c16r3:dataDisplayOptions16>
                        <c16r3:dispNaAsBlank val="1" />
                    </c16r3:dataDisplayOptions16>
                </c:ext>
            </c:extLst>
            <c:showDLblsOverMax val="0" />
        </c:chart>
        <c:spPr>
            <a:noFill />
            <a:ln>
                <a:noFill />
            </a:ln>
            <a:effectLst />
        </c:spPr>
        <c:txPr>
            <a:bodyPr />
            <a:lstStyle />
            <a:p>
                <a:pPr>
                    <a:defRPr />
                </a:pPr>
                <a:endParaRPr lang="zh-CN" />
            </a:p>
        </c:txPr>
    </c:chartSpace>
}

function ChartGraphic({ element }: any, context: BuildContext) {
    // context.relation(`theme/theme${i + 1}.xml`, NameSpace.theme, <Theme theme={p.theme} />);
    const id = context.relation(`../charts/chart${context.chartCount + 1}.xml`, NameSpace.rChart, <Chart element={element} />)

    context.chartCount++;

    console.log("context.chartCount====", context.chartCount)

    return <p:graphicFrame>
        <p:nvGraphicFramePr>
            <p:cNvPr id="7" name="图表 6">
                <a:extLst>
                    <a:ext uri="{FF2B5EF4-FFF2-40B4-BE49-F238E27FC236}">
                        <a16:creationId xmlns:a16="http://schemas.microsoft.com/office/drawing/2014/main" id="{5FC82487-EB98-8889-9579-8360597A68C5}" />
                    </a:ext>
                </a:extLst>
            </p:cNvPr>
            <p:cNvGraphicFramePr />
            <p:nvPr>
                <p:extLst>
                    <p:ext uri="{D42A27DB-BD31-4B8C-83A1-F6EECF244321}">
                        <p14:modId xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" val="1811272632" />
                    </p:ext>
                </p:extLst>
            </p:nvPr>
        </p:nvGraphicFramePr>
        <Position element={element} isP={true} />
        <a:graphic>
            <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">
                <c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id={id} />
            </a:graphicData>
        </a:graphic>
    </p:graphicFrame>
}

function Table({ element }: { element: Table }, context: BuildContext) {
    if (element.gridCols && element.gridRows) {
        return <NewTable element={element} />
    } else {
        return <OldTable element={element} />
    }
}

function NewTable({ element }: { element: Table }, context: BuildContext) {
    const id = context.getId();

    const { gridCols, gridRows, styleId } = element;

    const position = {
        rowspan: 1,
        colspan: 1,
        borders: [],
        textBody: {
            contents: [],
            paragraphStyle: null
        }
    };

    gridRows.forEach((row, index) => {
        let col = 0;

        for (let p of row.cells) {
            if (p.rowspan > 1) {
                for (let r = 1; r < p.rowspan; r++) {
                    let rp = { ...position, vMerge: 1 } as any;

                    let nextRow = gridRows[index + r];

                    let ncol = nextRow.cells.reduce((a, b) => b.col < col ? a + b.colspan : a, 0)

                    // // console.log("test=======", ncol, col)
                    // if (ncol != col) {
                    //     console.log("pppp====", p);
                    // }

                    nextRow.cells.splice(ncol, 0, rp);
                }
            }

            if (p.colspan > 1) {
                let cp = { ...position, hMerge: 1 };
                row.cells.splice(col + 1, 0, ...(new Array(p.colspan - 1)).fill(cp))
            }

            col++;
        }
    })

    return <graphicFrame>
        <nvGraphicFramePr>
            <cNvPr id={id} name={"表格 " + id}>
            </cNvPr>
            <cNvGraphicFramePr>
                <a:graphicFrameLocks noGrp="1" />
            </cNvGraphicFramePr>
            <nvPr>
            </nvPr>
        </nvGraphicFramePr>
        <Position element={element} isP={true} />
        <a:graphic>
            <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table">
                <a:tbl>
                    <a:tblPr>
                        {styleId &&
                            <tableStyleId>
                                {styleId}
                            </tableStyleId>
                        }
                    </a:tblPr>
                    <a:tblGrid>
                        {gridCols.map(p => <a:gridCol w={parsePointToEmu(p)} />)}
                    </a:tblGrid>
                    {gridRows.map(p => <a:tr h={parsePointToEmu(p.height)}>
                        {p.cells.map(({ colspan, rowspan, hMerge, vMerge, background, borders: [bTop, bRight, bBottom, bLeft], textBody: { contents, paragraphStyle } }) => <a:tc {...{ gridSpan: colspan, rowSpan: rowspan, hMerge, vMerge }}>
                            <a:txBody>
                                <a:bodyPr />
                                <a:lstStyle />
                                <a:p>
                                    {paragraphStyle && <>
                                        <a:pPr algn={textAlign(paragraphStyle.textAlign)}>
                                            <a:lnSpc>
                                                <a:spcPct val={parseToPercentage(paragraphStyle.lineHeight)} />
                                            </a:lnSpc>
                                        </a:pPr>
                                    </>}
                                    {(contents || []).filter(p => p.content).map((p: any) => <a:r>
                                        <a:rPr kumimoji="1" lang="en-US" altLang="zh-CN" sz={Math.round((p.fontSize || 12) * (p.fontScale ?? 1) * 100)} {...TextProps(p)}>
                                            {<Ln {...parserFontLine(p)} />}
                                            <FillNode fill={parseFontColor(p)} />
                                            <a:latin typeface={getFontFamily(p.fontFamily)} />
                                            <a:ea typeface={getFontFamily(p.fontFamily)} />
                                            <a:cs typeface={getFontFamily(p.fontFamily)} />
                                        </a:rPr>
                                        <a:t>{formatString(context.addFontText(p.content, p.fontFamily))}</a:t>
                                    </a:r>)}
                                    <a:endParaRPr lang="zh-CN" altLang="en-US" dirty="0" />
                                </a:p>
                            </a:txBody>
                            <a:tcPr {...paragraphStyle && { anchor: verticalType(paragraphStyle.verticalType) }}>
                                {<>
                                    {bLeft && <a:lnL {...bLeft.strokeWidth && { w: parsePointToEmu(bLeft.strokeWidth) }} cap={parseLineCap(bLeft.linecap)} cmpd="sng" algn="ctr">
                                        <LnChildren {...bLeft} />
                                    </a:lnL>}
                                    {
                                        bRight && <a:lnR {...bRight.strokeWidth && { w: parsePointToEmu(bRight.strokeWidth) }} cap="flat" cmpd="sng" algn="ctr">
                                            <LnChildren {...bRight} />
                                        </a:lnR>
                                    }
                                    {
                                        bTop && <a:lnT {...bTop.strokeWidth && { w: parsePointToEmu(bTop.strokeWidth) }} cap="flat" cmpd="sng" algn="ctr">
                                            <LnChildren {...bTop} />
                                        </a:lnT>
                                    }
                                    {
                                        bBottom && <a:lnB {...bBottom.strokeWidth && { w: parsePointToEmu(bBottom.strokeWidth) }} cap="flat" cmpd="sng" algn="ctr">
                                            <LnChildren {...bBottom} />
                                        </a:lnB>
                                    }
                                    {background && <FillNode fill={background} />}
                                </>}
                                {/* <a:lnR w="12700" cap="flat" cmpd="sng" algn="ctr">
                                    <a:solidFill>
                                        <a:schemeClr val="tx1" />
                                    </a:solidFill>
                                    <a:prstDash val="solid" />
                                    <a:round />
                                    <a:headEnd type="none" w="med" len="med" />
                                    <a:tailEnd type="none" w="med" len="med" />
                                </a:lnR> */}
                            </a:tcPr>
                        </a:tc>)}
                    </a:tr>)}
                </a:tbl>
            </a:graphicData>
        </a:graphic>
    </graphicFrame >
}

function OldTable({ element }: { element: Table }, context: BuildContext) {
    const id = context.getId();

    const { columnInfos, rowsInfos } = element.tableData;

    const position = {
        content: "",
        rowspan: 1,
        colspan: 1
    };

    rowsInfos.forEach((row, index) => {
        let col = 0;

        for (let p of row.cells) {
            if (!p) break;

            if (p.styles) {
                let borderColors = p.styles["border-color"] as any[];
                let borderStyles = p.styles["border-style"].split(" ");
                let borderWidths = p.styles["border-width"].split(" ");

                if (typeof borderColors === "string") {
                    borderColors = (borderColors as any).split(" ");
                }

                p.styles.border = borderColors.map((p, i) => {
                    return {
                        fill: parseColorToFill(p),
                        type: borderStyles[i] ?? borderStyles[0],
                        width: parseInt(borderWidths[i] ?? borderWidths[0])
                    }
                })

                let textProps: TextProps = {} as any;

                textProps.fontSize = p.styles["font-size"] ? parseInt(p.styles["font-size"]) : 12;

                textProps.bold = !((p.styles["font-weight"] ?? 400) <= 400);

                textProps.italic = p.styles["font-style"] == "italic";

                textProps.underline = p.styles["text-decoration"] == "underline";

                textProps.lineThrough = p.styles["text-decoration"] == "line-through";

                p.styles.textProps = textProps;
            }

            if (p.rowspan > 1) {
                for (let r = 1; r < p.rowspan; r++) {
                    let rp = { ...position, vMerge: 1 } as any;
                    rowsInfos[index + r].cells.splice(col, 0, rp);
                }
            }

            if (p.colspan > 1) {
                let cp = { ...position, rowspan: p.rowspan, hMerge: 1 };
                row.cells.splice(col + 1, 0, ...(new Array(p.colspan - 1)).fill(cp))
            }
            col++;
        }
    })

    return <graphicFrame>
        <nvGraphicFramePr>
            <cNvPr id={id} name={"表格 " + id}>
            </cNvPr>
            <cNvGraphicFramePr>
                <a:graphicFrameLocks noGrp="1" />
            </cNvGraphicFramePr>
            <nvPr>
            </nvPr>
        </nvGraphicFramePr>
        <Position element={element} isP={true} />
        <a:graphic>
            <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table">
                <a:tbl>
                    <a:tblGrid>
                        {columnInfos.map(p => <a:gridCol w={parsePointToEmu(p.width)} />)}
                    </a:tblGrid>
                    {rowsInfos.map(p => <a:tr h={parsePointToEmu(p.height)}>
                        {p.cells.map(({ colspan, rowspan, hMerge, vMerge, content, styles }) => <a:tc {...{ gridSpan: colspan, rowSpan: rowspan, hMerge, vMerge }}>
                            <a:txBody>
                                <a:bodyPr />
                                <a:lstStyle />
                                <a:p>
                                    {styles && <>
                                        <a:pPr algn={textAlign(styles["text-align"])}>
                                        </a:pPr>
                                    </>}
                                    <a:r>
                                        {styles && <>
                                            <a:rPr lang="en-US" altLang="zh-CN" dirty="0" sz={Math.round((styles.textProps.fontSize * 100))} {...TextProps(styles.textProps)}>
                                                {<FillNode fill={parseColorToFill(styles.color)} />}
                                                <a:latin typeface={getFontFamily(styles?.fontFamily)} />
                                                <a:ea typeface={getFontFamily(styles?.fontFamily)} />
                                                <a:cs typeface={getFontFamily(styles?.fontFamily)} />
                                            </a:rPr>
                                        </>}
                                        <a:t>{formatString(context.addFontText(content, styles?.fontFamily))}</a:t>
                                    </a:r>
                                    <a:endParaRPr lang="zh-CN" altLang="en-US" dirty="0" />
                                </a:p>
                            </a:txBody>
                            <a:tcPr {...styles && { anchor: textAnchoringType(styles["vertical-align"]) }}>
                                {styles && <>
                                    <a:lnL w={(parsePointToEmu(styles.border[3].width))} cap="flat" cmpd="sng" algn="ctr">
                                        <FillNode fill={styles.border[3].fill} />
                                        <a:prstDash val={styles.border[3].type == "solid" ? "solid" : "sysDash"} />
                                    </a:lnL>
                                    <a:lnR w={parsePointToEmu(styles.border[1].width)} cap="flat" cmpd="sng" algn="ctr">
                                        <FillNode fill={styles.border[1].fill} />
                                        <a:prstDash val={styles.border[1].type == "solid" ? "solid" : "sysDash"} />
                                    </a:lnR>
                                    <a:lnT w={parsePointToEmu(styles.border[0].width)} cap="flat" cmpd="sng" algn="ctr">
                                        <FillNode fill={styles.border[0].fill} />
                                        <a:prstDash val={styles.border[0].type == "solid" ? "solid" : "sysDash"} />
                                    </a:lnT>
                                    <a:lnB w={parsePointToEmu(styles.border[2].width)} cap="flat" cmpd="sng" algn="ctr">
                                        <FillNode fill={styles.border[2].fill} />
                                        <a:prstDash val={styles.border[2].type == "solid" ? "solid" : "sysDash"} />
                                    </a:lnB>
                                    <FillNode fill={parseColorToFill(styles.background)} />
                                </>}
                                {/* <a:lnR w="12700" cap="flat" cmpd="sng" algn="ctr">
                                    <a:solidFill>
                                        <a:schemeClr val="tx1" />
                                    </a:solidFill>
                                    <a:prstDash val="solid" />
                                    <a:round />
                                    <a:headEnd type="none" w="med" len="med" />
                                    <a:tailEnd type="none" w="med" len="med" />
                                </a:lnR> */}
                            </a:tcPr>
                        </a:tc>)}
                    </a:tr>)}
                </a:tbl>
            </a:graphicData>
        </a:graphic>
    </graphicFrame>
}

function MathML(_props: { element: MathElement }, _context: BuildContext) {
    return null;
}

function ChildElement({ element }: { element: Element }, context: BuildContext) {
    switch (element.type) {
        case "group":
            return <grpSp>
                <SpGroup group={element} />
            </grpSp>;
        case "image":
        case "video":
            return <Picture pic={element} />
        case "text":
            return <ShapeTextChoice element={element} />
        case "connector":
            return element.shape?.geometry?.type == "rect" ?
                <ShapeText element={element as any} /> :
                <Connector element={element} />;
        case "table":
            return <Table element={element} />
        // case "oxchart":
        //     return <ChartGraphic element={element} />
        case "math":
            return <MathML element={element} />
        default:
            console.log("test====", element)
            return null;
        // return <sp>
        //     <nvSpPr>
        //         <cNvPr id={context.getId()} name="标题 1">
        //         </cNvPr>
        //         <cNvSpPr>
        //             <a:spLocks noGrp="1" />
        //         </cNvSpPr>
        //         <nvPr>
        //             <ph type="ctrTitle" />
        //         </nvPr>
        //     </nvSpPr>
        //     <spPr />
        //     <txBody>
        //         <a:bodyPr />
        //         <a:lstStyle />
        //         <a:p>
        //             <a:endParaRPr kumimoji="1" lang="zh-CN" altLang="en-US" />
        //         </a:p>
        //     </txBody>
        // </sp>
    }
}

function SpGroup({ group }: { group: Group }, context: BuildContext) {
    const [x, y, rx, ry] = (group.range || [0, 0, 0, 0]).map(p => parsePointToEmu(p));
    const width = rx - x, height = ry - y;

    return <>
        <nvGrpSpPr>
            <cNvPr id={context.getId()} name={formatString(group?.name) || ""}></cNvPr>
            <cNvGrpSpPr></cNvGrpSpPr>
            <nvPr></nvPr>
        </nvGrpSpPr>
        <grpSpPr>
            <a:xfrm>
                <a:off x={x} y={y} />
                <a:ext cx={width} cy={height} />
                <a:chOff x={x} y={y} />
                <a:chExt cx={width} cy={height} />
            </a:xfrm>
        </grpSpPr>
        {group.elements.map(p => <ChildElement element={p} />)}
    </>
}

function getRange(elements: Element[], sx: number = 0, sy: number = 0): [number, number, number, number] {
    let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;

    for (var el of elements) {
        if (el.type == "group") {
            let range: [number, number, number, number]
            if (!el.range) {
                range = getRange(el.elements, sx + el.left, sy + el.top);
                el.range = range;
            } else {
                range = el.range;
            }

            minx = Math.min(minx, range[0]);
            miny = Math.min(miny, range[1]);
            maxx = Math.max(maxx, range[2]);
            maxy = Math.max(maxy, range[3]);
        } else {
            el.left += sx;
            el.top += sy;

            minx = Math.min(minx, el.left);
            miny = Math.min(miny, el.top);
            maxx = Math.max(maxx, el.left + el.width);
            maxy = Math.max(maxy, el.top + el.height);
        }
    }

    return [minx, miny, maxx, maxy];
}

function NotesMaster({ }, context: BuildContext) {
    context.link(`../theme/theme1.xml`, NameSpace.theme);

    return <notesMaster {...PRESENTATION_NAMESPACES}>
        <cSld>
            <spTree>
                <nvGrpSpPr>
                    <cNvPr id="1" name=""></cNvPr>
                    <cNvGrpSpPr></cNvGrpSpPr>
                    <nvPr></nvPr>
                </nvGrpSpPr>
                <grpSpPr></grpSpPr>
            </spTree>
        </cSld>
        <clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink" />
    </notesMaster>
}

function NotesSlide({ notes, index }: { notes: { body: string }, index: number }, context: BuildContext) {
    context.link(`../slides/slide${index}.xml`, NameSpace.slide);
    context.relation(`../notesMasters/notesMaster1.xml`, NameSpace.notesMaster, <NotesMaster />)

    return <notes {...PRESENTATION_NAMESPACES}>
        <cSld>
            <spTree>
                <p:nvGrpSpPr>
                    <p:cNvPr id="1" name="" />
                    <p:cNvGrpSpPr />
                    <p:nvPr />
                </p:nvGrpSpPr>
                <p:grpSpPr>
                    <a:xfrm>
                        <a:off x="0" y="0" />
                        <a:ext cx="0" cy="0" />
                        <a:chOff x="0" y="0" />
                        <a:chExt cx="0" cy="0" />
                    </a:xfrm>
                </p:grpSpPr>
                <p:sp>
                    <p:nvSpPr>
                        <p:cNvPr id="3" name="备注占位符 2" />
                        <p:cNvSpPr>
                            <a:spLocks noGrp="1" />
                        </p:cNvSpPr>
                        <p:nvPr>
                            <p:ph type="body" idx="1" />
                        </p:nvPr>
                    </p:nvSpPr>
                    <p:spPr />
                    <p:txBody>
                        <a:bodyPr />
                        <a:lstStyle />
                        <a:p>
                            <a:r>
                                <a:rPr kumimoji="1" lang="zh-CN" altLang="en-US" dirty="0" />
                                <a:t>{formatString(notes.body)}</a:t>
                            </a:r>
                        </a:p>
                    </p:txBody>
                </p:sp>
            </spTree>
        </cSld>
        <p:clrMapOvr>
            <a:masterClrMapping />
        </p:clrMapOvr>
    </notes>
}

function Slide({ page, index, width, height }: { page: Page, index: number, width: number, height: number }, context: BuildContext) {
    context.relation(`../slideLayouts/slideLayout1.xml`, NameSpace.slideLayout, <SlideLayout />)

    if (page.notes?.body) {
        context.relation(`../notesSlides/notesSlide${index}.xml`, NameSpace.notesSlide, <NotesSlide notes={page.notes} index={index} />)
    }

    let range = getRange(page.elements);

    return <sld {...PRESENTATION_NAMESPACES}>
        <cSld>
            <bg>
                <bgPr>
                    <FillNode fill={parseBackground(page.background, width, height)} />
                    <a:effectLst />
                </bgPr>
            </bg>
            <spTree>
                <SpGroup group={page as any} />
            </spTree>
        </cSld>
    </sld>
}

function EmbeddedFontList(data: any, context: BuildContext) {
    const map = context.embeddFont();

    return map.length ? <embeddedFontLst>
        {map.map(([fontName, id]) => <embeddedFont>
            <font typeface={fontName} />
            <regular r:id={id} />
        </embeddedFont>)}
    </embeddedFontLst> : <></>
}

function Presentation({ template }: { template: Template }, context: BuildContext) {
    const { global: { width, height }, master } = template;
    const masters = master?.length ? master : [DEFAULT_MASTER];

    const miniMasterId = 2147483648;
    const miniSlideId = 256;

    masters.slice(0, 1).forEach((p, i) => {
        context.relation(`theme/theme${i + 1}.xml`, NameSpace.theme, <Theme theme={p.theme} />);
    })

    return <presentation {...PRESENTATION_NAMESPACES} embedTrueTypeFonts={context.embedFonts ? '1' : '0'}>
        <sldMasterIdLst>
            {
                masters.slice(0, 1).map((p, i) => <sldMasterId id={miniMasterId + i} r:id={
                    context.relation(`slideMasters/slideMaster${i + 1}.xml`, NameSpace.slideMaster, <SlideMaster master={p} id={i + 1} />)
                } />)
            }
        </sldMasterIdLst>
        <sldIdLst>
            {
                template.layouts
                    .map((p, i) =>
                        <sldId id={i + miniSlideId} r:id={
                            context.relation(`slides/slide${i + 1}.xml`, NameSpace.slide, <Slide page={p} index={i + 1} width={width} height={height} />)
                        } />
                    )
            }
        </sldIdLst>
        <sldSz cx={parsePointToEmu(width)} cy={parsePointToEmu(height)} />
        <notesSz cx="6858000" cy="9144000" />
        {context.embedFonts && <EmbeddedFontList />}
    </presentation>
}

function buildContent_Types() {
    return <types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
        <default Extension="jpeg" ContentType="image/jpeg" />
        <default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml" />
        <default Extension="xml" ContentType="application/xml" />
    </types>
}


`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
    <Relationship Id="rId8" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/presProps" Target="presProps.xml"/>
    <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide2.xml"/>
    <Relationship Id="rId7" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesMaster" Target="notesMasters/notesMaster1.xml"/>
    <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/>
    <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>
    <Relationship Id="rId6" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide5.xml"/>
    <Relationship Id="rId11" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/tableStyles" Target="tableStyles.xml"/>
    <Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide4.xml"/>
    <Relationship Id="rId10" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>
    <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide3.xml"/>
    <Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/viewProps" Target="viewProps.xml"/>
</Relationships>`

export interface ExportHost {
    loadFile(src: string): Promise<[file: Blob, type: string]>
    exportImage(element: Element): Promise<Blob>
    getFont(name: string, chars: number[]): Promise<[Blob, string]>
    hasFont(name: string): boolean,
    embedFonts?: boolean,
    isEmbedAllFontText?: boolean
}

export async function createPresentation(template: Template, host: ExportHost) {
    const zip = JSZip();
    const FileMap = new Map<string, any>();
    const fileHashMap = new Map<string, any>();
    const waitPromise: Promise<void>[] = []
    const extensions = new Map<string, string>();
    const nsFile = new Map<string, string[]>();
    const fontMap = new Map<string, Set<number>>();

    const OverrideContetnType = new Map<string, string>();

    let chartCount = 0

    createFileContext("ppt/presentation.xml", <Presentation template={template} />);

    await Promise.all(waitPromise);

    // hosts.createFile("ppt/presentation.xml", <Presentation template={template} />);

    // createBuildContext("ppt/presentation.xml");

    writeXmlFile("[Content_Types].xml", `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
    ${[...extensions].map(([ext, type]) => `<Default Extension="${ext}" ContentType="${type}" />`).join("\n")}
    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml" />
    <Default Extension="xml" ContentType="application/xml" />
    <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml" />
    <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml" />
    ${template.layouts.map((p, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml" />`).join("\n")}
    ${[...OverrideContetnType].map(([path, type]) => `<Override PartName="/${path}" ContentType="${type}" />`).join("\n")}
    <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml" />
    <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml" />
</Types>`)


    {/* <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/thumbnail" Target="docProps/thumbnail.jpeg"/>
<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/> */}

    writeXmlFile("_rels/.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
    <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`)

    return await zip.generateAsync({
        type: "blob",
        compression: "DEFLATE",
        compressionOptions: {
            level: 6
        }
    });

    function addExtFile(type: string, contentType: string, namespace: string, dir: string) {
        if (!extensions.has(type)) {
            extensions.set(type, contentType);
        }

        let nsType = namespace.replace(/^.+relationships\//, "");

        let nsfiles = nsFile.get(nsType);
        if (!nsfiles) {
            nsfiles = [];
            nsFile.set(nsType, nsfiles);
        }

        // console.log(nsType)
        let fileName = nsType + (nsfiles.length + 1);

        const path = dir + `/${fileName}.${type}`
        nsfiles.push(path);

        return path;
    }

    function createFileContext(file: string, element: JSXNode) {
        if (FileMap.has(file)) return FileMap.get(file);

        const { 1: dir, 2: fileName } = /(.+?)\/([^\/]+)$/.exec(file) || [];
        const relationships: { target: string, type: string }[] = [];
        const relationshipMap = new Map<any, string>();
        let filePromise: Promise<void>[] = []
        let id = 1;

        const rpath = dir + "/_rels/" + fileName + ".rels";

        const context = {
            embedFonts: host.embedFonts ?? false,
            isEmbedAllFontText: host.isEmbedAllFontText ?? false,
            get chartCount() {
                return chartCount;
            },
            set chartCount(val) {
                chartCount = val;
            },
            link(relationPath: string, type: string) {
                let target = concatAndResolveUrl(dir, relationPath);

                return addRelationship(target, { target: relationPath, type }, () => {

                });
            },
            relation(relationPath: string, type: string, element: JSXNode, justFile = false): string {
                let target = concatAndResolveUrl(dir, relationPath);

                if (type in NameSpaceContentType) {
                    OverrideContetnType.set(target, NameSpaceContentType[type])
                }

                return addRelationship(target, { target: relationPath, type }, () => {
                    if (justFile) {
                        if (!FileMap.has(file)) {
                            createPPTXFile(file, element, context);

                            FileMap.set(file, element);
                        }
                    } else {
                        createFileContext(target, element);
                    }
                });
            },
            getId() {
                return id++;
            },
            addFile(nsType: string, src: string) {
                return addRelationship(src, { target: "", type: nsType }, async (relationship) => {
                    const pdir = relative(file, "ppt/media");
                    const path = concatAndResolveUrl(dir, pdir);

                    const [blob, type] = await host.loadFile(src);
                    let hash: string;

                    try {
                        hash = await fileHash(blob);
                    } catch (e) {
                        hash = src;
                        console.log("hash read error", src);
                    }

                    let fpath: string

                    if (fileHashMap.has(hash)) {
                        fpath = fileHashMap.get(hash);
                    } else {
                        fpath = addExtFile(type, blob.type, nsType, path);

                        fileHashMap.set(hash, fpath);

                        writeFile(fpath, blob);
                    }


                    console.log("src=====", src, blob.type, type, fpath)

                    relationship.target = pdir + fpath.replace(path, "");
                });
            },
            addFontText(text: string, fontFamily: string) {
                if (fontFamily) {
                    let fontSet: Set<number>;

                    if (fontMap.has(fontFamily)) {
                        fontSet = fontMap.get(fontFamily) as Set<number>;
                    } else {
                        fontSet = new Set<number>();
                        fontMap.set(fontFamily, fontSet);
                    }

                    for (let i = 0; i < text.length; i++) {
                        fontSet.add(text.charCodeAt(i))
                    }
                }
                return text;
            },
            embeddFont() {
                let num = 0;
                let fonts: [string, string][] = [];
                for (let [fontName, chars] of fontMap) {
                    if (host.hasFont(fontName)) {
                        fonts.push([getFontFamily(fontName) as string, addRelationship(`./fonts/font${num}.fntdata`, { target: "", type: NameSpace.font }, async (relationship) => {
                            const pdir = relative(file, "ppt/fonts");
                            const path = concatAndResolveUrl(dir, pdir);

                            const [blob, type] = await host.getFont(fontName, [...chars]);

                            const buffer = await blob.arrayBuffer();

                            let fpath = addExtFile("fntdata", "application/x-fontdata", NameSpace.font, path);
                            relationship.target = pdir + fpath.replace(path, "");

                            writeFile(fpath, buffer);
                        })]);

                        num++;
                    }
                }

                return fonts;
            }
        }

        FileMap.set(file, context);

        createPPTXFile(file, element, context);
        waitPromise.push((async () => {
            await Promise.all(filePromise);

            createRelationships(rpath, relationships)
        })());

        return context;

        function addRelationship(cache: any, data: { target: string, type: string }, change: (target: { target: string, type: string }) => Promise<any> | void) {
            if (relationshipMap.has(cache)) return relationshipMap.get(cache) as string;

            let index = relationships.push(data);

            const id = "rId" + index;

            relationshipMap.set(cache, id);

            let promise = change(data);

            if (promise) {
                filePromise.push(promise);
            }

            return id;
        }
    }

    function createRelationships(name: string, relationships: { target: string, type: string }[]) {
        let content = `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n${relationships.map((p, i) => `<Relationship Id="rId${i + 1}" Type="${p.type}" Target="${p.target}"/>`).join("\n")}\n</Relationships>`

        writeXmlFile(name, content);
    }

    function createPPTXFile(name: string, element: JSXNode, context: any) {
        // Object.assign(element.props,);

        // console.log("NameSpace.relationships", NameSpace.relationships);
        writeXmlFile(name, renderString(element, context));
    }

    function writeXmlFile(name: string, content: string) {
        // console.log("writeXML", name, content);
        zip.file(name, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` + content)
    }

    function writeFile(name: string, blob: Blob | ArrayBuffer) {
        zip.file(name, blob);
    }
}
