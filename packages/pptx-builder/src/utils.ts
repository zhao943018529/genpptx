export function formatString(data: string) {
  return data?.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/[&<>'"]/g, (val) => {
    switch (val) {
      case "&": return "&amp;";
      case "<": return "&lt;";
      case ">": return "&gt;";
      case "'": return "&apos;";
      case '"': return "&quot;";
    }
    return val;
  });
}

export function parseString(data: string) {
  return data.replace(/&(\w+);|&#(x?)(\d+);/g, (val, group, isHex, asc) => {
    switch (group) {
      case "amp": return "&";
      case "lt": return "<";
      case "gt": return ">";
      case "apos": return "'";
      case 'quot': return '"';
    }
    if (asc) return String.fromCharCode(parseInt(asc, isHex ? 16 : 10));
    return val;
  });
}

export function concatAndResolveUrl(url: string, concat: string) {
  if (concat[0] == "/") return concat.substring(1);
  const url1 = url.split("/");
  const url2 = concat.split("/");
  const url3: string[] = [];
  for (const seg of url1) {
    if (seg == "..") url3.pop();
    else if (seg != ".") url3.push(seg);
  }
  for (const seg of url2) {
    if (seg == "..") url3.pop();
    else if (seg != ".") url3.push(seg);
  }
  return url3.join("/");
}

export function base64Encode(buf: ArrayBuffer) {
  let string = "";
  new Uint8Array(buf).forEach((byte) => { string += String.fromCharCode(byte); });
  return btoa(string);
}

export function relative(from: string, to: string) {
  const url1 = from.split("/");
  const url2 = to.split("/");
  const min = Math.min(url1.length, url2.length);
  let i = 0;
  for (; i < min; i++) { if (url1[i] != url2[i]) break; }
  return Array(url1.length - i - 1).fill("..").concat(url2.slice(i)).join("/");
}

export function parsePointToEmu(val: number) {
  return isNaN(val) ? 0 : Math.round(val * 12700);
}

export function tryParsePointToEmu(val: number) {
  return isNaN(val) ? 0 : Math.round(val);
}

export function parseEMUToPoint(val: number) {
  return val / 12700;
}

export function replaceUndefinedKey(obj: any) {
  for (const k in obj) { if (obj[k] === undefined) delete obj[k]; }
  return obj;
}

export function replaceUndefinedValue(obj: any) {
  const newObj: any = {};
  for (const k in obj) {
    if (obj[k] !== undefined) newObj[k] = tryParsePointToEmu(obj[k]);
  }
  return newObj;
}

export function parseAlgn(algn: string, max: number): [number, number] {
  switch (algn) {
    case "tl": return [0, 0];
    case "t": return [max * 0.5, 0];
    case "tr": return [max, 0];
    case "l": return [0, max * 0.5];
    case "r": return [max, max * 0.5];
    case "bl": return [0, max];
    case "b": return [max * 0.5, max];
    case "br": return [max, max];
    default: return [max * 0.5, max * 0.5];
  }
}

export async function fileHash(result: Blob | string) {
  const buffer = typeof result == "string"
    ? new TextEncoder().encode(result)
    : await result.arrayBuffer();
  const digest = await crypto.subtle.digest({ name: "SHA-1" }, buffer);
  return base64Encode(digest);
}
