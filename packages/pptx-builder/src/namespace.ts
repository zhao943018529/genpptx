export const NameSpace = {
    officeDocument: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument",
    setting: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings",
    extendedProperties: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties",
    coreProperties: "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties",
    slide: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide",
    relationships: "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    drawingml: "http://schemas.openxmlformats.org/drawingml/2006/main",
    presentationml: "http://schemas.openxmlformats.org/presentationml/2006/main",
    theme: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme",
    tableStyles: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/tableStyles",
    slideMaster: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster",
    slideLayout: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout",
    notesSlide: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide",
    notesMaster: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesMaster",
    image: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image",
    Video: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/video",
    Media: "http://schemas.microsoft.com/office/2007/relationships/media",
    table: "http://schemas.openxmlformats.org/drawingml/2006/table",
    diagram: "http://schemas.openxmlformats.org/drawingml/2006/diagram",
    font: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/font",
    chart: "http://schemas.openxmlformats.org/drawingml/2006/chart",
    rChart: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart",
    markup: "http://schemas.openxmlformats.org/markup-compatibility/2006"
};

export const NSRequires = new Set([
    "http://schemas.microsoft.com/office/drawing/2010/main",
    "http://schemas.microsoft.com/office/drawing/2007/8/2/chart"
]);

export const NameSpaceContentType: { [key: string]: string } = {
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide": "application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml",
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesMaster": "application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml"
};
