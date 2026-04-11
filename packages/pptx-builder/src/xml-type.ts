import { changeCheckProps } from "./xml-node.js";

export const MC_AlternateContent = changeCheckProps("Choice+,Fallback")

export const CT_ChartSpace = changeCheckProps("date1904?,lang?,roundedCorners?,style?,clrMapOvr?,pivotSource?,protection?,chart,spPr?,txPr?,externalData?,printSettings?,userShapes?,extLst?");

export const CT_AreaChart = changeCheckProps("grouping?,varyColors?,ser+,dLbls?,dropLines?,axId,axId,extLst?");
export const CT_Area3DChart = changeCheckProps("grouping?,varyColors?,ser+,dLbls?,dropLines?,gapDepth?,axId,axId,extLst?");
export const CT_BarChart = changeCheckProps("barDir,grouping?,varyColors?,ser+,dLbls?,gapWidth?,overlap?,shape?,axId,axId,extLst?");
export const CT_Bar3DChart = changeCheckProps("barDir,grouping?,varyColors?,ser+,dLbls?,gapWidth?,gapDepth?,shape?,axId,axId,axId,extLst?");
export const CT_LineChart = changeCheckProps("grouping?,varyColors?,ser+,dLbls?,dropLines?,hiLowLines?,upDownBars?,marker?,smooth?,axId,axId,extLst?");
export const CT_Line3DChart = changeCheckProps("grouping?,varyColors?,ser+,dLbls?,dropLines?,gapDepth?,axId,axId,extLst?");
export const CT_ScatterChart = changeCheckProps("scatterStyle,varyColors?,ser*,dLbls?,axId,axId,extLst?");
export const CT_BubbleChart = changeCheckProps("varyColors?,ser+,dLbls?,bubble3D?,bubbleScale?,showNegBubbles?,axId,axId,extLst?");
export const CT_PieChart = changeCheckProps("varyColors?,ser+,dLbls?,firstSliceAng?,extLst?");
export const CT_Pie3DChart = changeCheckProps("varyColors?,ser+,dLbls?,extLst?");
export const CT_DoughnutChart = changeCheckProps("varyColors?,ser+,dLbls?,firstSliceAng?,holeSize?,extLst?");
export const CT_OfPieChart = changeCheckProps("varyColors?,ser+,dLbls?,ofPieType?,splitType?,splitPos?,custSplit?,secondPieSize?,gapWidth?,serLines?,extLst?");
export const CT_RadarChart = changeCheckProps("radarStyle,varyColors?,ser+,dLbls?,axId,axId,extLst?");
export const CT_StockChart = changeCheckProps("ser+,dLbls?,dropLines?,hiLowLines?,upDownBars?,axId,axId,extLst?");
export const CT_SurfaceChart = changeCheckProps("wireframe?,ser*,bandFmts?,axId,axId,extLst?");
export const CT_Surface3DChart = changeCheckProps("wireframe?,ser*,bandFmts?,axId,axId,axId,extLst?");

export const CT_Chart = changeCheckProps("title?,autoTitleDeleted?,pivotFmts?,view3D?,floor?,sideWall?,backWall?,plotArea,legend?,plotVisOnly?,dispBlanksAs?,showDLblsOverMax?");
export const CT_Title = changeCheckProps("tx?,layout?,overlay?,spPr?,txPr?,extLst?");
export const CT_Legend = changeCheckProps("legendPos?,layout?,overlay?,spPr?,txPr?,extLst?");
export const CT_PlotArea = changeCheckProps("layout?,(areaChart|area3DChart|barChart|bar3DChart|lineChart|line3DChart|pieChart|pie3DChart|ofPieChart|doughnutChart|scatterChart|bubbleChart|radarChart|stockChart|surfaceChart|surface3DChart)+,(valAx|catAx|dateAx|serAx)+,dTable?,spPr?,extLst?");

export const Base_AxShared = changeCheckProps("axId,scaling,delete?,axPos,majorGridlines?,minorGridlines?,title?,numFmt?,majorTickMark?,minorTickMark?,tickLblPos?,spPr?,txPr?,crossAx,crosses?,crossesAt?");
export const CT_CatAx = changeCheckProps("{0},auto?,lblOffset?,tickLblSkip?,tickMarkSkip?,noMultiLvlLbl?,extLst?", "axId,scaling,delete?,axPos,majorGridlines?,minorGridlines?,title?,numFmt?,majorTickMark?,minorTickMark?,tickLblPos?,spPr?,txPr?,crossAx,crosses?,crossesAt?");
export const CT_ValAx = changeCheckProps("{0},crossBetween?,majorUnit?,minorUnit?,dispUnits?,extLst?", "axId,scaling,delete?,axPos,majorGridlines?,minorGridlines?,title?,numFmt?,majorTickMark?,minorTickMark?,tickLblPos?,spPr?,txPr?,crossAx,crosses?,crossesAt?");
export const CT_DateAx = changeCheckProps("{0},auto?,lblOffset?,baseTimeUnit?,majorTimeUnit?,minorTimeUnit?,majorUnit?,minorUnit?,extLst?", "axId,scaling,delete?,axPos,majorGridlines?,minorGridlines?,title?,numFmt?,majorTickMark?,minorTickMark?,tickLblPos?,spPr?,txPr?,crossAx,crosses?,crossesAt?");
export const CT_SerAx = changeCheckProps("{0},extLst?", "axId,scaling,delete?,axPos,majorGridlines?,minorGridlines?,title?,numFmt?,majorTickMark?,minorTickMark?,tickLblPos?,spPr?,txPr?,crossAx,crosses?,crossesAt?");

export const CT_LineSer = changeCheckProps("idx,order,tx?,spPr?,marker?,dPt*,dLbls?,trendline*,errBars*,cat?,val?,smooth?,extLst?");
export const CT_BarSer = changeCheckProps("idx,order,tx?,spPr?,invertIfNegative?,pictureOptions?,dPt*,dLbls?,trendline*,errBars*,cat?,val?,shape?,extLst?");
export const CT_PieSer = changeCheckProps("idx,order,tx?,spPr?,invertIfNegative?,pictureOptions?,dPt*,dLbls?,cat?,val?,extLst?");
export const CT_SerTx = changeCheckProps("(strRef|v)");
