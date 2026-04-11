import { GeometryInfo } from "./create-geometry.js";
import { Fill } from "./color.js";

export interface FontCollection {
    lt: string;
    ea: string;
    cs: string;
}

export type TextCharacterProperties = {
    fill?: Fill;
    fontSize?: number;
    letterSpacing?: number;
    italic?: boolean;
    bold?: boolean;
    underline? : boolean;
    lineThrough? : boolean;
    sym?: string;
    effects?: any;
} & Partial<FontCollection> & Partial<LineProperties>

export interface TextParagraphProperties {
    lineHeight?: number;
    letterSpacing?: number;
    isVertical?: boolean;
    textAlign?: string;
    letterSpace?: number;
    defRPr?: TextCharacterProperties
}


export type LineEndProperties = { w: string, len: string, type: string };
export interface LineProperties {
    stroke: Fill
    strokeWidth: number;
    linejoin?: string;
    linecap?: string;
    linedash?: string | [number, number][];
    headEnd?: LineEndProperties
    tailEnd?: LineEndProperties
}

export type Position = {
    x: number;
    y: number;
    width: number;
    height: number;
    rotate: number;
    flipH: number;
    flipV: number;
}

export interface Shape {
    type: "shape"
    pos: Position
    props: ShapeProperties
}

export interface ShapeProperties {
    fill: Fill
    line: LineProperties
    effects: any
    geometry: Geometry
}
export interface custGeom {
    type?: undefined;
    info: GeometryInfo
}
export interface prstGeom {
    type: string;
    avList?: { [key: string]: any }
}
export type Geometry = prstGeom | custGeom;