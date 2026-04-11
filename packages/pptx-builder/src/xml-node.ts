import { Node, parse } from "./parser/html-parser.js";
import { NameSpace, NSRequires } from "./namespace.js";
import { MC_AlternateContent } from "./xml-type.js";

type CheckResultAll<T extends any[]> =
    T extends [infer Top, ...infer Other] ? [CheckResult<Top>, ...CheckResultAll<Other>] :
    [CheckResult<T>];

type CheckResult<T> =
    T extends PropsChecker<infer Text, infer isOption, infer isMultiple> ? (
        isMultiple extends true ? XmlNode[] :
        isOption extends true ? XmlNode | null :
        XmlNode
    ) :
    never

type GetValue<K, T> = K extends keyof T ? T[K] extends string ? T[K] : K : K;
type GetTemplate<S extends string, Table extends string[]> =
    S extends `{${infer T extends keyof Table & string}}` ? GetValue<T, Table> :
    S;

type CheckType<S extends string, Table extends string[]> =
    S extends `${infer T}+` ? PropsChecker<`${GetTemplate<T, Table>}+`, false, true> :
    S extends `${infer T}*` ? PropsChecker<`${GetTemplate<T, Table>}*`, false, true> :
    S extends `${infer T}?` ? PropsChecker<`${GetTemplate<T, Table>}?`, true, false> :
    PropsChecker<GetTemplate<S, Table>, false, false>

type CheckTemplate<S extends string, Table extends string[]> =
    string extends S ? string[] :
    S extends '' ? [] :
    S extends `${infer T},${infer U}` ? [CheckType<T, Table>, ...CheckTemplate<U, Table>] :
    [CheckType<S, Table>];

type S = CheckType<"{0}*", ["fdsafdsa"]>

class PropsChecker<T extends string = "", isOption extends boolean = false, isMultiple extends boolean = false> {
    checker: string | Set<string>;
    isMultiple: boolean;
    template: string;

    constructor(text: T) {
        let p: string = text;
        const isChoice = /^\(([^\)]+)\)/.exec(text);
        const isOptions = /(\*|\?|\+)$/.exec(text);
        let isMultiple = false;


        if (isOptions) {
            p = p.substring(0, p.length - 1);

            // if(isOptions[1] === "+") {
            //     debugger;
            // }

            if (isOptions[1] === "*" || isOptions[1] === "+") {
                isMultiple = true;
            }
        }

        this.checker = isChoice ? new Set(isChoice[1].split("|")) : p;
        this.isMultiple = isMultiple;
        this.template = text;
    }

    check(tag: string) {
        const { checker: check } = this;
        return typeof check === "string" ? tag === check : check.has(tag);
    }
}

export function changeCheckProps<T extends string, Table extends string[]>(template: T, ...args: Table): CheckTemplate<T, Table> {
    return template.split(",").map(p => {
        p = p.replace(/\{(\d+)\}/, (text, val) => args[val]);

        return new PropsChecker(p);
    }) as any;
}

export function parseXmlNode(context: string): XmlNode {
    const nodes = parse(context);
    const root = nodes.roots[0].firstChild as Node;
    const xml = new XmlNode(root, () => context);

    return xml;
}

export function parsePercentage(val: string): number {
    const match = /(-?[0-9]+(?:\.[0-9]+)?)%/.exec(val)

    return match ? parseFloat(match[1]) / 100 : parseFloat(val) / 100000;
}

export function parseAngle(val: string): number {
    return parseFloat(val) / 60000;
}

export function parseToEmuAngle(val: number): number {
    return Math.round((val % 360) * 60000);
}


export function parseToPercentage(val: number): number {
    return Math.round(val * 100000);
}

export class XmlNode {
    private attributes: { [key: string]: any; } | null = null;
    private childRead: number = 0;
    private childNode = new Map<string, XmlNode[]>();
    private childNodes: XmlNode[] = [];
    public namespaceMap: Map<string, string>;
    tag: string;
    namespace: string = "";

    constructor(public currentNode: Node, public getSource: () => string, namespaceMap?: Map<string, string>) {
        let names = new Map(namespaceMap);

        currentNode.attributeNames.forEach(key => {
            const { 1: ns } = /^xmlns:(\w+)/.exec(key) || [];

            if (ns) {
                names.set(ns, XmlNode.parseAttr(currentNode.attributes?.[key] as string));
            }
        });

        const tag = this.currentNode.tag || "";
        const result = /(\w+)\:(\w+)/.exec(tag);

        if (result) {
            this.namespace = names.get(result[1]) || "";
            this.tag = result[2];
        } else {
            this.tag = tag;
        }

        this.namespaceMap = names
    }

    static parseAttr(attr: string) {
        return attr && attr.replace(/^["']|["']$/g, "");
    }

    get attrs() {
        if (this.attributes == null) {
            const attributes: { [key: string]: any; } = {};

            this.currentNode.attributeNames.forEach(k => {
                const val = this.currentNode.attributes?.[k] as any;

                attributes[k] = XmlNode.parseAttr(val);
            });

            return attributes;
        }

        return this.attributes;
    }

    toString() {
        const { start, end } = this.currentNode;

        return this.text.substring(start, end);
    }

    get textContent() {
        const { startTagEnd, start, end, endTagStart } = this.currentNode;

        return this.text.substring(startTagEnd ?? start, endTagStart ?? end);
    }

    get text() {
        return this.getSource();
    }

    child(name: string) {
        return this.children(name)?.[0];
    }

    children(name?: string) {
        const { currentNode: { children }, childRead, childNode, childNodes } = this;
        let i = childRead;
        let isFind = false;

        for (; i < children.length; i++) {
            const child = children[i];

            let el = new XmlNode(child, this.getSource, this.namespaceMap);


            if (el.tag == "AlternateContent" && el.namespace == NameSpace.markup) {
                let chidlren = el.children()

                for (let c of chidlren) {
                    if (c.tag == "Choice") {
                        for (let req of c.attrs.Requires.split(" ")) {
                            if (!NSRequires.has(c.namespaceMap.get(req)!)) {
                                console.log("not check", req)
                                continue;
                            }
                        }
                        el = c.children()[0]
                        break;
                    } else {
                        el = c.children()[0]
                    }
                }
            }

            const key = el.tag as string;

            if (isFind && key !== name) {
                break;
            }

            const data = childNode.get(key) || [];

            childNodes.push(el);

            data.push(el);

            if (data.length == 1)
                childNode.set(key, data);

            if (key === name) {
                isFind = true;
            }
        }

        this.childRead = i;

        return name ? (childNode.get(name) || []) : childNodes;
    }

    props<T extends PropsChecker[]>(names: T, max = names.length): CheckResultAll<T> {
        const children = this.children();
        let index = 0;
        let result = [];

        top: for (let i = 0; i < max; i++) {
            const check = names[i];

            if (!children[index]) {
                result.push(check.isMultiple ? [] : null);
                continue;
            };

            let tag = children[index].tag;

            if (check.check(tag)) {
                if (check.isMultiple) {
                    const group = [];
                    do {
                        group.push(children[index]);
                        index++;

                        if (index >= children.length) {
                            result.push(group);
                            break top;
                        }
                    } while (check.check(children[index].tag));

                    result.push(group);
                } else {
                    result.push(children[index]);
                    index++;
                }
            } else {
                result.push(check.isMultiple ? [] : null);
            }
        }

        return result as any;
    }

    getAllChildTags() {
        this.children("");
        return [...this.childNode.keys()];
    }
}
