// ============ 共享类型（主线程与 Web Worker 共用） ============

export type MaterialId = 'straw' | 'grass3' | 'grass2' | 'grass1';
export type LayDirection = 'slope' | 'cross'; // 顺坡铺 / 横铺

/** 一把草（一层里的一铺） */
export interface Layer {
  mat: MaterialId;
  thick: number;   // 厚度 cm
  tight: number;   // 密实度 0..1（压得实不实）
  dir: LayDirection;
  offset: 0 | 1;   // 错缝：与相邻层是否错开半格
}

export interface Cell {
  layers: Layer[];
  lifted?: boolean;  // 被大风掀起过
  leak?: number;     // 累计漏雨量 mm
  slipped?: boolean; // 发生过滑草
}

export interface SlopeState {
  rows: number;
  cols: number;
  cells: Cell[]; // 行主序；第 0 行 = 檐口，第 rows-1 行 = 屋脊
}

export interface RoofState {
  houseTypeId: string;
  slopes: SlopeState[];
}

// ============ 静态数据定义 ============

export interface MaterialDef {
  id: MaterialId;
  name: string;
  price: number;    // 每把（元）
  thick: number;    // 基准厚度 cm
  density: number;  // 材质密实系数
  hold: number;     // 抗风抓附系数
  color: string;
  isGrass: boolean; // 海草 or 麦秸
  desc: string;
}

export type RoofStyle = 'double' | 'mono' | 'hip';

export interface HouseTypeDef {
  id: string;
  name: string;
  style: RoofStyle;
  length: number;  // 沿屋脊方向 m
  width: number;   // 进深 m
  wallH: number;   // 檐口墙高 m
  ridgeH: number;  // 屋脊高 m
  rows: number;    // 坡面网格行数（檐口→屋脊）
  cols: number;    // 坡面网格列数
  payMult: number; // 工钱系数
  desc: string;
}

export interface ApprenticeDef {
  id: string;
  name: string;
  skill: number;  // 手艺 0..1
  speed: number;  // 速度系数
  wage: number;   // 工钱 元/天
  trait: string;
}

export type WeatherKind = 'rain' | 'wind' | 'sleet';

export interface WeatherEvent {
  kind: WeatherKind;
  name: string;
  rainMm: number; // 雨量 mm
  windMs: number; // 风速 m/s
}

export interface SeasonPlan {
  season: string; // 春/夏/秋/冬
  events: WeatherEvent[];
}

export interface YearWeather {
  id: string;
  name: string;
  desc: string;
  hint: string; // 看天预报的口风
  seasons: SeasonPlan[];
}

// ============ 游戏状态 ============

export interface Job {
  id: string;
  villager: string;
  houseId: string;
  cells: number;
  layersNeeded: number; // 全屋顶需要的总把数
  pay: number;          // 总工钱
  advance: number;      // 预付款
  deadline: number;     // 交活期限（第几天）
  acceptedDay?: number;
  roof?: RoofState;
  status: 'offer' | 'active' | 'done';
  result?: JobResult;
}

export interface JobResult {
  leakCells: number;
  liftedCells: number;
  slippedCells: number;
  grade: string;      // 优/良/合格/返工
  finalPay: number;   // 实际结到的尾款
  yearName: string;
}

export interface LedgerEntry {
  day: number;
  text: string;
  delta: number;   // 正=收入 负=支出
  balance: number;
}

export interface GameState {
  money: number;
  rep: number;       // 声望 0..100
  day: number;
  workLeft: number;  // 今日剩余工时
  inv: Record<MaterialId, number>; // 库存（把）
  offers: Job[];
  active: Job | null;
  done: Job[];
  ledger: LedgerEntry[];
  hired: string[];          // 已雇徒弟 id
  apprWorked: string[];     // 今天已经帮铺过的徒弟
  layOpts: LayOptions;
}

export interface LayOptions {
  mat: MaterialId;
  dir: LayDirection;
  stagger: boolean;        // 错缝
  press: 'light' | 'mid' | 'firm'; // 压实力度
  apprMat: MaterialId;     // 徒弟用料
}

// ============ Worker 消息 ============

export interface SlopeGeom {
  rows: number;
  cols: number;
  angleDeg: number;
}

export interface SimRunMsg {
  type: 'run';
  roof: RoofState;
  geom: SlopeGeom[];
  year: YearWeather;
  seed: number;
}

export interface CellChange {
  s: number;
  r: number;
  c: number;
  cell: Cell;
  leakAdd: number;
  liftedNow?: boolean;
  slippedNow?: boolean;
}

export interface SimEventMsg {
  type: 'event';
  seasonIdx: number;
  seasonName: string;
  eventIdx: number;
  name: string;
  kind: WeatherKind;
  rainMm: number;
  windMs: number;
  changes: CellChange[];
  log: string[];
}

export interface SimSeasonMsg {
  type: 'season';
  idx: number;
  name: string;
}

export interface SimSummary {
  totalCells: number;
  leakCells: number;
  liftedCells: number;
  slippedCells: number;
  avgThick: number;
  leakTotal: number;
  grade: string;
}

export interface SimDoneMsg {
  type: 'done';
  summary: SimSummary;
}

export type SimOutMsg = SimEventMsg | SimSeasonMsg | SimDoneMsg;
