import type { assessDiagramTools } from "./diagramCapabilities.ts";
export {
  DIAGRAM_CAPABILITIES,
  DIAGRAM_FEATURES,
  DIAGRAM_PURPOSES,
  DIAGRAM_RELATIONSHIPS,
  assessDiagramTools,
} from "./diagramCapabilities.ts";
export type { DiagramRequirements, DiagramFeature } from "./diagramCapabilities.ts";
export type InputFormat = "plain" | "latex";

export type DiagramType =
  | "graph2d"
  | "geometry2d"
  | "graph3d"
  | "geometricConstruction"
  | "image"
  | "network"
  | "setDiagram"
  | "statsChart"
  | "vector2d"
  | string;

export type StatsChartType = "histogram" | "binomial" | "normal" | "box" | "density" | "blankAxes" | "scatter" | "bar" | string;
export type HistogramBarType = "continuous" | "discrete";
export type StatsChartDataMode = "raw" | "manualProbabilities" | "manualFrequencies";
export type StatsChartYAxisMode = "frequency" | "relativeFrequency";
export type AxisLabelOrientation = "vertical" | "horizontal";
export type StatsChartYLabelOrientation = AxisLabelOrientation;
export type StatsChartSeriesType = "line" | "points" | "linePoints" | "bars";
export type StatsChartRegionMode = "between" | "leftTail" | "rightTail" | "outside";

export interface StatsChartSeriesData {
  id: string;
  label?: string;
  seriesType: StatsChartSeriesType;
  xValues: number[];
  yValues: number[];
  color?: string;
  lineWidth?: number;
  markerSize?: number;
  barWidth?: number;
  show?: boolean;
  solutionOnly?: boolean;
  [key: string]: unknown;
}

export interface StatsChartRegionData {
  id: string;
  label?: string;
  mode: StatsChartRegionMode;
  lower?: number;
  upper?: number;
  fillColor?: string;
  fillOpacity?: number;
  show?: boolean;
  solutionOnly?: boolean;
  [key: string]: unknown;
}

export interface StatsChartData {
  chartType: StatsChartType;
  barType?: HistogramBarType;
  dataMode?: StatsChartDataMode;
  yAxisMode?: StatsChartYAxisMode;
  xLabelOrientation?: AxisLabelOrientation;
  yLabelOrientation?: StatsChartYLabelOrientation;
  values?: number[];
  xValues?: number[];
  yValues?: number[];
  probabilities?: number[];
  mean?: number;
  stdDev?: number;
  trials?: number;
  probability?: number;
  range?: [number, number];
  yRange?: [number, number];
  bins?: number;
  binSize?: number;
  xLabel?: string;
  yLabel?: string;
  title?: string;
  categories?: string[];
  frequencies?: number[];
  points?: Array<{ x: number; y: number; label?: string }>;
  series?: StatsChartSeriesData[];
  regions?: StatsChartRegionData[];
  [key: string]: unknown;
}

export interface StatsChartOptions {
  widthPx?: number;
  heightPx?: number;
  showGrid?: boolean;
  blackAndWhite?: boolean;
  showFill?: boolean;
  fillColor?: string;
  fillOpacity?: number;
  interactive?: boolean;
  showLegend?: boolean;
  fontSizePt?: number;
  normalPointCount?: number;
  [key: string]: unknown;
}

export interface StatsChartSpec {
  type: "statsChart";
  data: StatsChartData;
  style?: string;
  options?: StatsChartOptions;
}

export interface Graph3DPointData {
  id?: string;
  name?: string;
  label?: string;
  coords?: [number, number, number];
  coordinates?: [number, number, number];
  position?: [number, number, number];
  x?: number;
  y?: number;
  z?: number;
  color?: string;
  labelScreenOffsetPx?: [number, number];
  show?: boolean;
  solutionOnly?: boolean;
  [key: string]: unknown;
}

export interface Graph3DSegmentData {
  id?: string;
  from?: string;
  to?: string;
  points?: string[];
  label?: string;
  color?: string;
  labelScreenOffsetPx?: [number, number];
  strokeStyle?: "solid" | "dashed";
  strokeWidth?: number;
  dashed?: boolean;
  show?: boolean;
  solutionOnly?: boolean;
  [key: string]: unknown;
}

export interface Graph3DDimensionData {
  id?: string;
  from?: string | [number, number, number] | Graph3DPointData;
  to?: string | [number, number, number] | Graph3DPointData;
  start?: string | [number, number, number] | Graph3DPointData;
  end?: string | [number, number, number] | Graph3DPointData;
  points?: Array<string | [number, number, number] | Graph3DPointData>;
  label?: string;
  labelPosition?: [number, number, number];
  display?: "label" | "guide" | "bracket";
  labelOffsetPx?: number;
  labelScreenOffsetPx?: [number, number];
  rightAngleWith?: string;
  rightAngleSize?: number;
  color?: string;
  strokeColor?: string;
  strokeStyle?: "solid" | "dashed";
  strokeWidth?: number;
  dashed?: boolean;
  show?: boolean;
  solutionOnly?: boolean;
  [key: string]: unknown;
}

export const GRAPH3D_FACE_RIGHT_ANGLE_TARGET_PREFIX = "face:";

export interface Graph3DFaceData {
  id?: string;
  points?: Array<string | [number, number, number] | Graph3DPointData>;
  vertices?: Array<string | [number, number, number] | Graph3DPointData>;
  label?: string;
  labelScreenOffsetPx?: [number, number];
  color?: string;
  fillColor?: string;
  fillOpacity?: number;
  strokeColor?: string;
  strokeStyle?: "solid" | "dashed";
  strokeWidth?: number;
  dashed?: boolean;
  show?: boolean;
  solutionOnly?: boolean;
  [key: string]: unknown;
}

export interface Graph3DSolidData {
  id?: string;
  kind?: "circle" | "cone" | "cylinder" | "sphere" | "sphereCap" | "sphericalCap" | string;
  type?: "circle" | "cone" | "cylinder" | "sphere" | "sphereCap" | "sphericalCap" | string;
  center?: string | [number, number, number] | Graph3DPointData;
  baseCenter?: string | [number, number, number] | Graph3DPointData;
  topCenter?: string | [number, number, number] | Graph3DPointData;
  apex?: string | [number, number, number] | Graph3DPointData;
  normal?: [number, number, number];
  axis?: [number, number, number];
  radius?: number;
  height?: number;
  depth?: number;
  color?: string;
  fillColor?: string;
  fillOpacity?: number;
  strokeColor?: string;
  strokeWidth?: number;
  renderStyle?: "surface" | "wireframe" | "outline";
  stepsU?: number;
  stepsV?: number;
  show?: boolean;
  solutionOnly?: boolean;
  [key: string]: unknown;
}

export interface Graph3DData {
  hiddenEdges?: "auto" | "manual";
  points?: Graph3DPointData[];
  vertices?: Graph3DPointData[];
  segments?: Graph3DSegmentData[];
  edges?: Graph3DSegmentData[];
  dimensions?: Graph3DDimensionData[];
  dimensionLines?: Graph3DDimensionData[];
  faces?: Graph3DFaceData[];
  solids?: Graph3DSolidData[];
  surfaces?: Graph3DSolidData[];
  xRange?: [number, number];
  yRange?: [number, number];
  zRange?: [number, number];
  [key: string]: unknown;
}

export type ImageDiagramAnnotationKind = "label" | "ellipse" | "arrow";

export interface ImageDiagramAnnotation {
  id: string;
  kind: ImageDiagramAnnotationKind;
  xPercent: number;
  yPercent: number;
  endXPercent?: number;
  endYPercent?: number;
  widthPercent?: number;
  heightPercent?: number;
  text?: string;
  color?: string;
  strokeWidth?: number;
  fontSizePx?: number;
  show?: boolean;
  solutionOnly?: boolean;
  [key: string]: unknown;
}

export interface ImageDiagramData {
  src?: string;
  name?: string;
  alt?: string;
  mimeType?: string;
  naturalWidth?: number;
  naturalHeight?: number;
  annotations?: ImageDiagramAnnotation[];
  [key: string]: unknown;
}

export interface WorkedStep {
  name?: string;
  title: string;
  expression?: string;
  latex?: string;
  explanation?: string;
}

export interface GraphVector2DVector {
  id: string;
  name: string;
  label: string;
  start: [number, number];
  components: [number, number];
  color: string;
  showComponents: boolean;
  labelX?: number;
  labelY?: number;
  solutionOnly?: boolean;
}

export interface GraphVector2DSegmentLabel {
  id: string;
  vectorId: string;
  label: string;
  position: number;
  offsetPx: number;
  color: string;
  labelX?: number;
  labelY?: number;
  solutionOnly?: boolean;
}

export interface GraphVector2DAngleMarker {
  id: string;
  from: string;
  to: string;
  label: string;
  rightAngle: boolean;
  radius: number;
  color: string;
  labelX?: number;
  labelY?: number;
  solutionOnly?: boolean;
}

export interface GraphVector2DData {
  labelStyle?: "boldLower" | "arrow" | "custom";
  vectors?: GraphVector2DVector[];
  segmentLabels?: GraphVector2DSegmentLabel[];
  angleMarkers?: GraphVector2DAngleMarker[];
  [key: string]: unknown;
}

export interface GraphMetadata extends Record<string, unknown> {
  vector2d?: GraphVector2DData;
}

export interface GraphConfig {
  type: DiagramType;
  title?: string;
  caption?: string;
  data?:
    | GeometricDiagramData
    | Graph2DGeometryData
    | StatsChartData
    | Graph3DData
    | ImageDiagramData
    | ({ geometry2d?: Graph2DGeometryData; polarGrid?: Graph2DPolarGridData } & Record<string, unknown>);
  style?: string;
  options?: Record<string, unknown>;
  expression?: string;
  latex?: string;
  functions?: GraphFunction[];
  features?: GraphFeature[];
  xMin?: number;
  xMax?: number;
  yMin?: number;
  yMax?: number;
  widthPx?: number;
  heightPx?: number;
  scalePercent?: number;
  penrosePreset?: string;
  lockAspectRatio?: boolean;
  equalScale?: boolean;
  showGrid?: boolean;
  showMajorGrid?: boolean;
  showMinorGrid?: boolean;
  showGridBorder?: boolean;
  showAxes?: boolean;
  showArrows?: boolean;
  showXAxisMinArrow?: boolean;
  showXAxisMaxArrow?: boolean;
  showYAxisMinArrow?: boolean;
  showYAxisMaxArrow?: boolean;
  showAxisLabels?: boolean;
  showAxisNumbers?: boolean;
  showXAxisNumbers?: boolean;
  showYAxisNumbers?: boolean;
  xAxisLabel?: string;
  yAxisLabel?: string;
  xAxisLabelX?: number;
  xAxisLabelY?: number;
  yAxisLabelX?: number;
  yAxisLabelY?: number;
  axisLabelIntervalMode?: "auto" | "manual";
  axisLabelStepX?: number;
  axisLabelStepY?: number;
  axisLabelMinSpacingPx?: number;
  showFunctionArrows?: boolean;
  gridMajorStep?: number;
  gridMinorStep?: number;
  gridMajorStepX?: number;
  gridMajorStepY?: number;
  gridMinorStepX?: number;
  gridMinorStepY?: number;
  gridMajorColor?: string;
  gridMinorColor?: string;
  axisExtensionMode?: "auto" | "manual";
  functionExtensionMode?: "auto" | "manual";
  axisExtension?: number;
  functionExtension?: number;
  functionExtensionLeft?: number;
  functionExtensionRight?: number;
  metadata?: GraphMetadata;
}

export interface Graph2DPolarGridData {
  show?: boolean;
  center?: [number, number];
  radii?: number[];
  radius?: number;
  angleLinesDeg?: number[];
  anglesDeg?: number[];
  angleLinesRad?: number[];
  color?: string;
  strokeWidth?: number;
  strokeStyle?: "solid" | "dashed";
}

export interface Graph2DGeometryPoint {
  id: string;
  x: number;
  y: number;
  label?: string;
  labelX?: number;
  labelY?: number;
  color?: string;
  show?: boolean;
  solutionOnly?: boolean;
}

export interface Graph2DGeometrySegment {
  id: string;
  from: string;
  to: string;
  label?: string;
  labelX?: number;
  labelY?: number;
  color?: string;
  strokeWidth?: number;
  strokeStyle?: "solid" | "dashed";
  show?: boolean;
  solutionOnly?: boolean;
}

export interface Graph2DGeometryArc {
  id: string;
  center: string;
  from: string;
  to: string;
  label?: string;
  labelX?: number;
  labelY?: number;
  color?: string;
  strokeWidth?: number;
  strokeStyle?: "solid" | "dashed";
  show?: boolean;
  solutionOnly?: boolean;
}

export interface Graph2DGeometryAngle {
  id: string;
  points: [string, string, string];
  label?: string;
  labelX?: number;
  labelY?: number;
  radius?: number;
  arcCount?: number;
  color?: string;
  strokeWidth?: number;
  strokeStyle?: "solid" | "dashed";
  show?: boolean;
  solutionOnly?: boolean;
}

export interface Graph2DGeometryDecoration {
  kind: "equalLength" | "equalAngle" | "rightAngle";
  id?: string;
  segments?: string[];
  pointPairs?: Array<[string, string]>;
  angles?: string[];
  anglePoints?: Array<[string, string, string]>;
  angle?: string;
  points?: [string, string, string];
  tickCount?: number;
  arcCount?: number;
  radius?: number;
  size?: number;
  color?: string;
  show?: boolean;
  solutionOnly?: boolean;
}

export interface Graph2DGeometryData {
  points?: Graph2DGeometryPoint[];
  segments?: Graph2DGeometrySegment[];
  arcs?: Graph2DGeometryArc[];
  angles?: Graph2DGeometryAngle[];
  decorations?: Graph2DGeometryDecoration[];
}

export interface GeometricDiagramObject {
  type: "point" | "line" | "circle" | "angle" | string;
  name: string;
  label?: string;
  solutionOnly?: boolean;
  [key: string]: unknown;
}

export interface GeometricDiagramRelationship {
  type:
    | "triangle"
    | "rightAngle"
    | "labelLength"
    | "labelAngle"
    | "segment"
    | "equalLength"
    | "angleMark"
    | "perpendicular"
    | "parallel"
    | "on"
    | "between"
    | string;
  points?: string[];
  at?: string;
  name?: string;
  segmentNames?: string[];
  between?: string[];
  value?: string;
  label?: string;
  marks?: number;
  markCount?: number;
  tickCount?: number;
  arcCount?: number;
  count?: number;
  first?: string[];
  second?: string[];
  segmentA?: string[];
  segmentB?: string[];
  segments?: string[][];
  solutionOnly?: boolean;
  [key: string]: unknown;
}

export interface GeometricDiagramData {
  objects: GeometricDiagramObject[];
  relationships: GeometricDiagramRelationship[];
}

export interface DiagramSpec {
  type: DiagramType;
  data: GeometricDiagramData | Record<string, unknown>;
  style?: string;
  options?: Record<string, unknown>;
}

export interface PenroseDiagramResponse {
  svg: string;
  metadata?: Record<string, unknown>;
}

export interface GraphFunction {
  id?: string;
  kind?: "expression" | "piecewise" | "relation";
  expression: string;
  latex?: string;
  label?: string;
  color?: string;
  strokeWidth?: number;
  strokeStyle?: "solid" | "dashed";
  show?: boolean;
  solutionOnly?: boolean;
  showLabel?: boolean;
  labelMode?: "name" | "equation";
  labelX?: number;
  labelY?: number;
  domainMode?: "auto" | "manual";
  domainMin?: number;
  domainMax?: number;
  functionExtensionMode?: "auto" | "manual";
  functionExtension?: number;
  functionExtensionLeft?: number;
  functionExtensionRight?: number;
  pieces?: GraphFunctionPiece[];
}

export interface GraphFunctionPiece {
  id?: string;
  expression: string;
  xMin?: number;
  xMax?: number;
  includeStart?: boolean;
  includeEnd?: boolean;
}

export interface GraphFeature {
  id?: string;
  kind:
    | "point"
    | "point_between_points"
    | "region_between_curves"
    | "region_curve_axis"
    | "turning_point"
    | "intersection"
    | "tangent"
    | "line_segment"
    | "angle_marker"
    | "label"
    | "region_clipped_by_curve";
  label?: string;
  labelMode?: "none" | "name" | "coordinates" | "name_and_coordinates" | "area" | "name_and_area" | "value" | "name_and_value";
  color?: string;
  show?: boolean;
  fillOpacity?: number;
  strokeWidth?: number;
  strokeStyle?: "none" | "solid" | "dashed";
  span?: "manual" | "grid";
  size?: number;
  x?: number;
  y?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  firstSegmentId?: string;
  secondSegmentId?: string;
  rightAngle?: boolean;
  ratio?: number;
  functionIndex?: number;
  functionAIndex?: number;
  functionBIndex?: number;
  intersectionTarget?: "function" | "xAxis" | "yAxis";
  baseFeatureIndex?: number;
  clipFunctionIndex?: number;
  clipSide?: "above" | "below" | "left" | "right" | "inside" | "outside";
  axis?: "x" | "y";
  xMin?: number;
  xMax?: number;
  labelX?: number;
  labelY?: number;
  solutionOnly?: boolean;
}

export interface GraphSlopeFieldPoint {
  x: number;
  y: number;
  slope?: number;
  label?: string;
  color?: string;
  show?: boolean;
}

export interface GraphSlopeFieldSpec {
  expression: string;
  xValues?: number[];
  yValues?: number[];
  xRange?: [number, number];
  yRange?: [number, number];
  xStep?: number;
  yStep?: number;
  segmentLength?: number;
  color?: string;
  strokeWidth?: number;
  show?: boolean;
  points?: GraphSlopeFieldPoint[];
  highlightedPoints?: GraphSlopeFieldPoint[];
}

export interface MathRequest {
  expression: string;
  inputFormat: InputFormat;
  variable?: string;
  includeSteps?: boolean;
  includeGraph?: boolean;
}

export interface MathResponse {
  result: string;
  latex: string;
  steps: WorkedStep[];
  graphConfig?: GraphConfig | null;
}

export interface Question {
  id: string;
  type: string;
  section: string;
  questionText: string;
  questionLatex: string;
  contentBlocks?: ContentBlock[];
  answer: string;
  answerLatex: string;
  parts?: QuestionPart[];
  workedSolution: WorkedStep[];
  marksBreakdown: Record<string, number>;
  totalMarks: number;
  graphConfig?: GraphConfig | null;
  tableConfig?: TableConfig | null;
  formatting: string;
  marking: string;
  metadata: Record<string, unknown>;
}

export interface QuestionPart {
  id: string;
  label: string;
  text: string;
  marks: number;
  pageBreakBefore?: boolean;
  contentBlocks?: ContentBlock[];
  subparts?: QuestionSubpart[];
}

export interface QuestionSubpart {
  id: string;
  label: string;
  text: string;
  marks: number;
  pageBreakBefore?: boolean;
  contentBlocks?: ContentBlock[];
}

export type ContentBlock =
  | TextContentBlock
  | ChoiceListContentBlock
  | TableContentBlock
  | DiagramContentBlock
  | ColumnsContentBlock
  | SpaceContentBlock
  | PageBreakContentBlock;
export type DiagramAlignment = "left" | "center" | "right";
export type DiagramTextSide = "none" | "left" | "right";
export type ColumnCount = 2 | 3 | 4;
export type ChoiceNumberingStyle = "roman" | "upper-alpha" | "lower-alpha" | "decimal" | "bullet";
export type ChoiceListLayout = "vertical" | "two-column" | "inline";
export type TableCellAlignment = "left" | "center" | "right";
export type ContentBlockVisibility = "always" | "student" | "solution";

export interface ContentBlockVisibilityOptions {
  visibility?: ContentBlockVisibility;
  solutionOnly?: boolean;
  studentOnly?: boolean;
  markTicks?: number;
}

export interface TextContentBlock extends ContentBlockVisibilityOptions {
  id: string;
  kind: "text";
  text: string;
}

export interface ChoiceListContentBlock extends ContentBlockVisibilityOptions {
  id: string;
  kind: "choices";
  choices: string[];
  numberingStyle?: ChoiceNumberingStyle;
  layout?: ChoiceListLayout;
  solutionAnswerIndex?: number;
}

export interface TableContentBlock extends ContentBlockVisibilityOptions {
  id: string;
  kind: "table";
  headers: string[];
  rows: string[][];
  solutionEntries?: string[][];
  showHeader?: boolean;
  tableAlign?: DiagramAlignment;
  cellAlignment?: TableCellAlignment;
}

export interface DiagramContentBlock extends ContentBlockVisibilityOptions {
  id: string;
  kind: "diagram";
  diagramAlign?: DiagramAlignment;
  diagramTextSide?: DiagramTextSide;
  graphConfig: GraphConfig;
}

export interface ColumnsContentBlock extends ContentBlockVisibilityOptions {
  id: string;
  kind: "columns";
  columnCount?: ColumnCount;
  columns: ContentBlock[][];
}

export interface SpaceContentBlock extends ContentBlockVisibilityOptions {
  id: string;
  kind: "space";
  lines: number;
  showLines?: boolean;
}

export interface PageBreakContentBlock extends ContentBlockVisibilityOptions {
  id: string;
  kind: "pageBreak";
}

export interface TableConfig {
  headers: string[];
  rows: string[][];
}

export interface TestQuestionSpec {
  type: string;
  count: number;
}

export interface TestSection {
  title: string;
  instructions?: string;
  questions: Question[];
}

export interface TestBuildRequest {
  title: string;
  sections: TestSection[];
  formatting: string;
  marking: string;
  testRule: string;
}

export interface PageFormattingConfig {
  size?: "A4" | string;
  orientation?: "portrait" | "landscape" | string;
  widthPx?: number;
  heightPx?: number;
  paddingXPx?: number;
  paddingYPx?: number;
  showPageBreaks?: boolean;
}

export interface FormattingConfig {
  id?: string;
  showMarks?: boolean;
  marksStyle?: string;
  questionSpacing?: string;
  diagramPosition?: string;
  fontSize?: string;
  numbering?: string;
  sectionHeaders?: boolean;
  page?: PageFormattingConfig;
}

export interface GeneratedTest {
  title: string;
  questions: Question[];
  sections: TestSection[];
  totalMarks: number;
  formatting: string;
  marking: string;
  testRule?: string;
  renderedHtml: string;
  blocks: Array<Record<string, unknown>>;
  formattedSections: Array<Record<string, unknown>>;
  formattingConfig?: FormattingConfig;
}

export type ProjectFileKind = "file" | "folder";

export type MauthProjectFileType =
  | "folder"
  | "mauthdown"
  | "notes"
  | "worksheet"
  | "test"
  | "diagram"
  | "config"
  | "markdown"
  | "json"
  | "generated"
  | "asset"
  | "text"
  | string;

export interface ProjectSummary {
  id: string;
  name: string;
  description?: string | null;
  metadata: Record<string, unknown>;
  workspacePath?: string;
  documentsPath?: string;
  fileCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectFileSummary {
  id: string;
  projectId: string;
  parentId?: string | null;
  parentPath?: string | null;
  path: string;
  name: string;
  kind: ProjectFileKind;
  fileType?: MauthProjectFileType | null;
  metadata: Record<string, unknown>;
  sortOrder: number;
  revision: number;
  sizeBytes: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectFileDocument extends ProjectFileSummary {
  content: string | null;
  versionCount: number;
}

export interface ProjectFileVersion {
  id: string;
  projectId: string;
  filePath: string;
  fileId?: string | null;
  fileType?: MauthProjectFileType | null;
  metadata: Record<string, unknown>;
  revision: number;
  reason?: string;
  content: string;
  createdAt: string;
}

export interface ProjectFileSaveRequest {
  expectedContentHash?: string | null;
  content?: string | null;
  kind?: ProjectFileKind;
  fileType?: MauthProjectFileType | null;
  metadata?: Record<string, unknown>;
  sortOrder?: number;
  baseRevision?: number | null;
}

export interface MauthSystemGitStatus {
  branch?: string | null;
  commit?: string | null;
  dirty?: boolean;
}

export interface MauthSystemWorkspaceStatus {
  usesVisibleWorkspace: boolean;
  isExternalDocumentsFolder: boolean;
  baseWorkspacePath: string;
  workspacePath: string;
  documentsPath: string;
  metadataPath: string;
  defaultDocumentsPath: string;
  defaultProject?: ProjectSummary | null;
}

export interface MauthSystemBridgeSessionStatus {
  sessionId: string;
  label: string;
  connectedAt: string;
  lastSeen: string;
}

export interface MauthSystemBridgeStatus {
  available: boolean;
  authenticationRequired: boolean;
  activeSessionCount: number;
  pendingRequestCount: number;
  sessions: MauthSystemBridgeSessionStatus[];
  routes: {
    browserRegister: string;
    browserUnregister: string;
    browserRequests: string;
    browserRespond: string;
  };
}

export interface MauthSystemStatus {
  status: "ok";
  apiVersion: string;
  startedAt: string;
  checkedAt: string;
  cwd: string;
  root: string;
  git: MauthSystemGitStatus;
  runtime: {
    kind: string;
    packaged: boolean;
    appVersion?: string | null;
    webUrl?: string | null;
  };
  workspace: MauthSystemWorkspaceStatus;
  bridge: MauthSystemBridgeStatus;
  routes: {
    health: string;
    systemStatus: string;
    agentDiscovery: string;
  };
}

export type MauthAgentBridgeErrorCode =
  | "AGENT_AUTH_REQUIRED"
  | "API_AUTH_REQUIRED"
  | "APP_NOT_CONNECTED"
  | "MULTIPLE_ACTIVE_EDITORS"
  | "STALE_SNAPSHOT"
  | "VALIDATION_FAILED"
  | "ACTION_FAILED"
  | "SAVE_CONFLICT"
  | "DOCUMENT_NOT_FOUND"
  | "FILE_EXISTS"
  | "UNSAVED_CHANGES"
  | "STORAGE_UNAVAILABLE"
  | "BRIDGE_TIMEOUT"
  | "INVALID_REQUEST"
  | "IDEMPOTENCY_KEY_REUSED";

export interface MauthAgentOpenDocument {
  id: string;
  title: string;
  active: boolean;
  path?: string | null;
  revision?: number | null;
  dirty: boolean;
  saveStatus: MauthAgentFileState["saveStatus"];
}

export type MauthAgentDocumentTemplate = "standard" | "exam" | "worksheet" | "notes" | "investigation";

export type MauthAgentDocumentClosePolicy = "require-clean" | "save" | "discard";

export type MauthAgentRequestKind =
  | "connection.check"
  | "snapshot"
  | "actions.preview"
  | "actions.apply"
  | "validation.run"
  | "documents.list"
  | "document.create"
  | "document.open"
  | "document.close"
  | "pdf.export"
  | "pdf.read";

export interface MauthAgentMutationBase {
  snapshotId: string;
  activeProjectFilePath?: string | null;
  activeProjectFileRevision?: number | null;
  dirty: boolean;
  preferredPrecondition: "baseSnapshotId";
}

export interface MauthAgentFileState {
  projectId?: string | null;
  projectName?: string | null;
  activePath?: string | null;
  activeRevision?: number | null;
  dirty: boolean;
  saveStatus: "saved" | "dirty" | "draft" | "conflict" | "loading" | "unknown";
  autosaveStatus?: string;
  autosaveMessage?: string;
}

export interface MauthAgentModuleSummary {
  id: string;
  kind: ContentBlock["kind"] | string;
  visibility?: ContentBlockVisibility;
  textPreview?: string;
  marks?: number;
  lines?: number;
  choiceCount?: number;
  solutionAnswerIndex?: number;
  rowCount?: number;
  columnCount?: number;
  solutionEntryCount?: number;
  graphType?: DiagramType | string;
  diagramTool?: DiagramToolSummary;
  diagramAssessment?: Pick<
    ReturnType<typeof assessDiagramTools>,
    "status" | "confidence" | "reviewRequired" | "uncertainty" | "verification"
  > & {
    authoringMode?: string;
    limitations: string[];
    alternatives: Array<{ id: string; eligible: boolean; missingFeatures: string[] }>;
  };
  recommendedDiagramTool?: DiagramToolSummary & { reason: string };
  diagramWarnings?: Array<{ code: string; message: string; targetId?: string }>;
  diagramAlign?: DiagramAlignment;
  diagramTitle?: string;
  diagramCaption?: string;
  childModules?: MauthAgentModuleSummary[];
}

export interface MauthAgentSubpartSummary {
  id: string;
  label?: string;
  marks: number;
  textPreview?: string;
  pageBreakBefore?: boolean;
  modules: MauthAgentModuleSummary[];
}

export interface MauthAgentPartSummary {
  id: string;
  label?: string;
  marks: number;
  textPreview?: string;
  pageBreakBefore?: boolean;
  modules: MauthAgentModuleSummary[];
  subparts: MauthAgentSubpartSummary[];
}

export interface MauthAgentQuestionSummary {
  id: string;
  label: string;
  marks: number;
  textPreview?: string;
  pageBreakAfter?: boolean;
  modules: MauthAgentModuleSummary[];
  parts: MauthAgentPartSummary[];
}

export interface StandardTestTitlePageConfig {
  nameLabel?: string;
  markLabel?: string;
  showAssessmentSubtitle?: boolean;
  showDeclaration?: boolean;
  declarationTitle?: string;
  declarationBody?: string;
  signatureLabel?: string;
  signatureRole?: string;
  showInstructions?: boolean;
  instructionsTitle?: string;
  instructionsBody?: string;
}

export interface MauthAgentSectionHeadingSummary {
  id: string;
  title: string;
  titlePage?: StandardTestTitlePageConfig;
}

export type MauthAgentDocumentFlowItem =
  | { kind: "sectionHeading"; id: string; title?: string }
  | { kind: "question"; id: string; label?: string };

export interface MauthAgentSnapshot {
  success: true;
  snapshotId: string;
  generatedAt: string;
  mutationBase: MauthAgentMutationBase;
  file: MauthAgentFileState;
  activeDocumentId?: string | null;
  openDocuments?: MauthAgentOpenDocument[];
  frontMatter: Record<string, unknown>;
  formattingConfig?: Record<string, unknown>;
  sectionHeadings: MauthAgentSectionHeadingSummary[];
  documentFlow: MauthAgentDocumentFlowItem[];
  questions: MauthAgentQuestionSummary[];
  questionCount: number;
  totalMarks: number;
  validation?: unknown;
  warnings: Array<{ code: string; message: string; targetId?: string }>;
  diagramTools?: {
    catalogUri: string;
    lookupTool: string;
    tools: Array<DiagramToolSummary & { useFor: string; features?: string[]; limitations?: string[] }>;
  };
  _links: {
    snapshot: string;
    preview: { method: "POST"; href: string };
    apply: { method: "POST"; href: string };
    validation: { method: "POST"; href: string };
    documents: { method: "GET"; href: string };
    documentCreate: { method: "POST"; href: string };
    documentOpen: { method: "POST"; href: string };
    documentClose: { method: "POST"; href: string };
    pdfExport: { method: "POST"; href: string };
    pdfRead: { method: "POST"; href: string };
    presence: { method: "POST"; href: string };
    events: string;
    comments: string;
    suggestions: string;
    docs: string;
  };
}

export interface MauthAgentQueuedRequest {
  requestId: string;
  kind: MauthAgentRequestKind;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface MauthAgentRequest {
  request: MauthAgentQueuedRequest | null;
}

export interface MauthAgentApplyResult {
  success: boolean;
  snapshot?: MauthAgentSnapshot;
  result?: unknown;
  code?: MauthAgentBridgeErrorCode | string;
  error?: string;
  validationIssues?: unknown;
}

export interface MauthAgentEvent {
  id: number;
  type: string;
  actor?: string;
  message?: string;
  requestId?: string;
  at: string;
  data?: Record<string, unknown>;
}

export interface MauthAgentPresence {
  id: string;
  name?: string;
  status: string;
  details?: string;
  at: string;
}

export interface MauthAgentReviewTarget {
  kind: "document" | "question" | "part" | "subpart" | "module" | "textRange";
  questionId?: string;
  partId?: string;
  subpartId?: string;
  blockId?: string;
  start?: number;
  end?: number;
  label?: string;
}

export interface MauthAgentComment {
  id: string;
  actor?: string;
  body: string;
  severity: "note" | "warning" | "error";
  target?: MauthAgentReviewTarget;
  snapshotId?: string;
  status: "open" | "resolved";
  createdAt: string;
  updatedAt: string;
}

export interface MauthAgentSuggestion {
  id: string;
  actor?: string;
  title?: string;
  body: string;
  target?: MauthAgentReviewTarget;
  actions?: unknown[];
  replacementText?: string;
  snapshotId?: string;
  status: "proposed" | "accepted" | "rejected";
  createdAt: string;
  updatedAt: string;
}
import type { DiagramToolSummary } from "./diagramTools.ts";
export { DIAGRAM_TOOLS, DIAGRAM_TOOLS_URI, diagramToolForType, diagramToolSummary, diagramToolGuide } from "./diagramTools.ts";
export type { DiagramToolId, DiagramToolSummary } from "./diagramTools.ts";

export type { PenroseLabelOffsets } from "./penroseLabels.ts";
