import {
  ApprenticeDef, HouseTypeDef, MaterialDef, MaterialId, YearWeather,
} from './types';

// ============ 材料：麦秸与三等海草 ============

export const MATERIALS: Record<MaterialId, MaterialDef> = {
  straw: {
    id: 'straw', name: '麦秸（垫层）', price: 0.4, thick: 1.1, density: 0.45, hold: 0.5,
    color: '#c9a227', isGrass: false,
    desc: '一层海草一层麦秸，老规矩。麦秸垫层便宜，隔潮，但单铺不顶事。',
  },
  grass3: {
    id: 'grass3', name: '次等碎海草', price: 0.8, thick: 0.8, density: 0.5, hold: 0.45,
    color: '#7a7a52', isGrass: true,
    desc: '碎草短叶，晒得也不够透。便宜，凑合能用，就是不经年。',
  },
  grass2: {
    id: 'grass2', name: '中等海草', price: 1.5, thick: 1.1, density: 0.7, hold: 0.7,
    color: '#55663f', isGrass: true,
    desc: '大叶海草，晒了三个日头。村里人家苫顶多半用这个。',
  },
  grass1: {
    id: 'grass1', name: '上等宽叶海草', price: 2.6, thick: 1.5, density: 0.9, hold: 0.9,
    color: '#3d5236', isGrass: true,
    desc: '深海宽叶，晒得干透，一把是一把。好顶能住百年，靠的就是它。',
  },
};

export const GRASS_IDS: MaterialId[] = ['grass3', 'grass2', 'grass1'];
export const ALL_MAT_IDS: MaterialId[] = ['straw', 'grass3', 'grass2', 'grass1'];

// ============ 房型 ============

export const HOUSE_TYPES: HouseTypeDef[] = [
  {
    id: 'hut', name: '渔家小屋', style: 'double',
    length: 8, width: 6, wallH: 2.6, ridgeH: 4.4, rows: 9, cols: 16,
    payMult: 0.9,
    desc: '三间小屋，双坡，坡势缓。省草，但坡缓了雨水走得慢，容易往里渗。',
  },
  {
    id: 'wing', name: '单坡厢房', style: 'mono',
    length: 7, width: 4, wallH: 2.4, ridgeH: 4.2, rows: 8, cols: 14,
    payMult: 0.7,
    desc: '一面坡的小厢房，坡最缓。活水少，最怕积水渗漏，草层要格外厚。',
  },
  {
    id: 'main3', name: '正房三间', style: 'double',
    length: 10, width: 7, wallH: 2.8, ridgeH: 6.3, rows: 11, cols: 20,
    payMult: 1.1,
    desc: '陡坡正房。雨水跑得快，可坡太陡，压得松的海草经不住大雨往下滑。',
  },
  {
    id: 'big5', name: '五间大屋', style: 'double',
    length: 14, width: 8, wallH: 3.0, ridgeH: 6.0, rows: 12, cols: 28,
    payMult: 1.35,
    desc: '村里数得着的大屋顶，坡面大、费草费工，工钱也可观。',
  },
  {
    id: 'quad', name: '四合院正屋', style: 'hip',
    length: 11, width: 7.5, wallH: 3.0, ridgeH: 5.8, rows: 10, cols: 22,
    payMult: 1.55,
    desc: '四坡水的大宅门。一圈檐口都吃风，四角最要压牢，工钱最厚。',
  },
];

export function houseType(id: string): HouseTypeDef {
  const h = HOUSE_TYPES.find((x) => x.id === id);
  if (!h) throw new Error('未知房型 ' + id);
  return h;
}

/** 每格苫够这个层数才算成顶 */
export const TARGET_LAYERS = 6;

// ============ 徒弟 ============

export const APPRENTICES: ApprenticeDef[] = [
  {
    id: 'xiaozhu', name: '小柱', skill: 0.85, speed: 0.65, wage: 18,
    trait: '手稳心细，铺得密实、错缝齐整，就是手脚慢。',
  },
  {
    id: 'erdan', name: '二蛋', skill: 0.52, speed: 1.4, wage: 10,
    trait: '手脚麻利，一天能铺一大片，就是毛躁，常常忘了错缝。',
  },
  {
    id: 'laosun', name: '老孙头', skill: 0.7, speed: 0.9, wage: 14,
    trait: '半路出家，别的平平，压草有一把好手，压得格外实。',
  },
];

// ============ 天气年景 ============

export const YEAR_WEATHERS: YearWeather[] = [
  {
    id: 'calm', name: '风调雨顺年', hint: '云走得稳，像是个顺当年景。',
    desc: '雨水匀和，风也不大，是苫匠求之不得的好年成。',
    seasons: [
      { season: '春', events: [
        { kind: 'rain', name: '杏花雨', rainMm: 18, windMs: 0 },
        { kind: 'rain', name: '谷雨', rainMm: 25, windMs: 0 },
      ] },
      { season: '夏', events: [
        { kind: 'rain', name: '入伏雷雨', rainMm: 55, windMs: 8 },
        { kind: 'rain', name: '末伏阵雨', rainMm: 35, windMs: 0 },
      ] },
      { season: '秋', events: [
        { kind: 'rain', name: '秋分连阴', rainMm: 30, windMs: 0 },
        { kind: 'wind', name: '九月风', rainMm: 0, windMs: 15 },
      ] },
      { season: '冬', events: [
        { kind: 'wind', name: '冬北风', rainMm: 0, windMs: 19 },
        { kind: 'sleet', name: '小雪', rainMm: 12, windMs: 12 },
      ] },
    ],
  },
  {
    id: 'normal', name: '平常年', hint: '有雨有风，不好不赖的一年。',
    desc: '雨量中等，夏有一场像样的暴雨，秋冬各有一场大风。',
    seasons: [
      { season: '春', events: [
        { kind: 'rain', name: '桃花水', rainMm: 22, windMs: 0 },
        { kind: 'wind', name: '春风', rainMm: 0, windMs: 14 },
      ] },
      { season: '夏', events: [
        { kind: 'rain', name: '伏天暴雨', rainMm: 78, windMs: 10 },
        { kind: 'rain', name: '雷阵雨', rainMm: 42, windMs: 6 },
      ] },
      { season: '秋', events: [
        { kind: 'rain', name: '秋阴连绵', rainMm: 38, windMs: 0 },
        { kind: 'wind', name: '寒露风', rainMm: 0, windMs: 21 },
      ] },
      { season: '冬', events: [
        { kind: 'wind', name: '朔风', rainMm: 0, windMs: 23 },
        { kind: 'sleet', name: '雨夹雪', rainMm: 20, windMs: 14 },
      ] },
    ],
  },
  {
    id: 'wet', name: '多雨年', hint: '海里发潮，云头低，今年雨水怕是小不了。',
    desc: '春夏暴雨一场接一场，秋里还有台风尾巴扫过来。',
    seasons: [
      { season: '春', events: [
        { kind: 'rain', name: '春汛连雨', rainMm: 34, windMs: 0 },
        { kind: 'rain', name: '谷雨大雨', rainMm: 40, windMs: 5 },
      ] },
      { season: '夏', events: [
        { kind: 'rain', name: '大伏暴雨', rainMm: 95, windMs: 12 },
        { kind: 'rain', name: '台风外围', rainMm: 82, windMs: 24 },
        { kind: 'rain', name: '末伏大雨', rainMm: 58, windMs: 8 },
      ] },
      { season: '秋', events: [
        { kind: 'rain', name: '秋涝', rainMm: 48, windMs: 0 },
        { kind: 'rain', name: '连阴雨', rainMm: 36, windMs: 0 },
      ] },
      { season: '冬', events: [
        { kind: 'sleet', name: '湿雪', rainMm: 26, windMs: 15 },
        { kind: 'wind', name: '冬风', rainMm: 0, windMs: 18 },
      ] },
    ],
  },
  {
    id: 'windy', name: '大风年', hint: '海边老辈说，今年风婆子发了狠，檐口屋脊都要经事。',
    desc: '雨不算多，可一年里大风不断，秋冬尤甚，专掀压得不实的草。',
    seasons: [
      { season: '春', events: [
        { kind: 'wind', name: '倒春风', rainMm: 0, windMs: 19 },
        { kind: 'rain', name: '小雨', rainMm: 16, windMs: 0 },
      ] },
      { season: '夏', events: [
        { kind: 'rain', name: '伏雨', rainMm: 55, windMs: 9 },
        { kind: 'wind', name: '台风过境', rainMm: 30, windMs: 28 },
      ] },
      { season: '秋', events: [
        { kind: 'wind', name: '秋大风', rainMm: 0, windMs: 25 },
        { kind: 'rain', name: '冷雨', rainMm: 28, windMs: 10 },
      ] },
      { season: '冬', events: [
        { kind: 'wind', name: '寒潮大风', rainMm: 0, windMs: 27 },
        { kind: 'sleet', name: '风雪', rainMm: 15, windMs: 22 },
      ] },
    ],
  },
];

// ============ 村民 ============

export const VILLAGERS = [
  '村东头老支书家', '渔把头老隋家', '孙寡妇家', '返乡的于老板家',
  '村小学教室', '海草房民宿老板娘', '老船员姜伯家', '磨坊王婶家',
  '村西养鱼的老曲家', '供销社退休的老会计家',
];

export function pickYearWeather(rand: () => number): YearWeather {
  const r = rand();
  if (r < 0.25) return YEAR_WEATHERS[0];
  if (r < 0.6) return YEAR_WEATHERS[1];
  if (r < 0.8) return YEAR_WEATHERS[2];
  return YEAR_WEATHERS[3];
}
