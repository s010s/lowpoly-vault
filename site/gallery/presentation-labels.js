/** One display-name vocabulary for the native preview and enhanced gallery. */
import { categoryLabel, isZh } from '../shared-ui.js';

const names = {
  "conocardium": ["Conocardium","锥心蛤"],
  "pneumodesmus": ["Pneumodesmus","呼气虫"],
  "sphenophyllum": ["Sphenophyllum","楔叶"],
  "trochocystites": ["Trochocystites","环框海果"],
  "baragwanathia": ["Baragwanathia","巴拉格瓦纳草（Baragwanathia）"],
  "archimedes": ["Archimedes bryozoan","阿基米德苔藓虫"],
  "quereuxia": ["Quereuxia compound floating rosette","Quereuxia 水生复叶植物"],
  "castorocauda": ["Castorocauda","Castorocauda（古哺乳形类）"],
  "dorypterus": ["Dorypterus","高背古鱼 Dorypterus"],
  "trapa": ["Trapa harpoon-horned fruit","Trapa 菱属四角果化石"],
  "pleurotomaria": ["Pleurotomaria slit-shell","Pleurotomaria 裂唇螺壳"],
  "austroaporrhais": ["Austroaporrhais: winged snail shell","Austroaporrhais 翼状螺壳"],
  "bellerophon": ["Bellerophon symmetrical coiled mollusk","Bellerophon（对称盘卷软体动物）"],
  "hippurites": ["Hippurites rudist shell","Hippurites 厚壳蛤化石壳"],
  "rhizodus": ["Rhizodus — fossil jaw study","根齿鱼（颌骨化石研究）"],
  "siphocypraea": ["Siphocypraea cowrie fossil","Siphocypraea（宝贝螺类化石）"],
  "turritella": ["Turritella many-whorled tower snail fossil study","Turritella（多圈塔螺类）"],
  "requienia": ["Requienia coiled-base rudist","Requienia（卷基厚壳蛤类）"],
  "cuspidaria": ["Cuspidaria rostrate bivalve","Cuspidaria（长吻双壳类）"],
  "myophoria": ["Myophoria triangular ridged bivalve","Myophoria（三角脊双壳类）"],
  "pholadomya": ["Pholadomya ribbed fossil shell","Pholadomya 肋纹化石壳体"],
  "paraspirifer": ["Paraspirifer fossil shell form","Paraspirifer 化石壳体形态"],
  "rastellum": ["Rastellum comb-edged oyster","Rastellum（梳缘牡蛎类）"],
  "inoceramus": ["Inoceramus single-valve fossil form","Inoceramus 单瓣化石形态"],
  "trigonia": ["Trigonia, reticulate-area fossil shell","Trigonia（后区网纹双壳类化石）"],
  "exogyra": ["Exogyra spiral-beaked oyster","Exogyra（螺喙牡蛎类）"],
  "neithea": ["Neithea fossil shell","Neithea 化石壳"],
  "lockeia-resting-trace": ["Lockeia-inspired almond resting impression","Lockeia 杏仁状停栖凹印"],
  "psaronius": ["Psaronius root-mantled tree fern","Psaronius 根套树蕨"],
  "fault-scarp": ["Stylized Fault scarp","风格化断层崖"],
  "tempskya": ["Tempskya false trunk in cross section","Tempskya 假干横切面"],
  "natural-levee": ["Natural levee river-bank teaching crop","天然堤河岸教学裁片"],
  "diania": ["Diania","仙人掌滇虫"],
  "lituites": ["Lituites · MB.C.30527 incomplete coil and shaft","Lituites · MB.C.30527 不完整卷部与展开壳段"],
  "phragmoceras": ["Phragmoceras (SM 75 fossil shell)","隔角石（SM 75 壳化石）","隔角石"],
  "spyroceras": ["Spyroceras · UMUT PM18493 incomplete phragmocone","Spyroceras · UMUT PM18493 不完整气室壳"],
  "caryocrinites": ["Caryocrinites ornatus reconstruction","Caryocrinites ornatus 复原模型","石莲海林檎属"],
  "zoophycos-spiral-spreite": ["Zoophycos spiral spreite form study","Zoophycos 螺旋叠置遗迹"],
  "pseudobornia": ["Pseudobornia form study","假博尔尼亚形态研究"],
  "calamites": ["Calamites form study","芦木形态研究"],
  "charnia": ["Charnia form study","Charnia 化石形态"],
  "patterned-stone-circles": ["Patterned stone circles form study","分选石环"],
  "inselberg": ["Inselberg form study","孤立残丘"],
  "sauropod-manus-pes-trackway": ["Sauropod manus pes trackway form study","蜥脚类前后足迹道"],
  "pterosaur-manus-pes-trackway": ["Pterosaur manus pes trackway form study","翼龙前后足迹道"],
  "glossopteris": ["Glossopteris form study","舌羊齿化石叶片"],
  "travertine-terrace-pools": ["Travertine terrace pools form study","石灰华阶地池"],
  "spriggina": ["Spriggina form study","Spriggina 化石负模"],
  "pediment": ["Pediment form study","山麓剥蚀面"],
  "sill-ledge": ["Sill ledge form study","岩床台阶"],
  "dike-wall": ["Dike wall form study","岩脉墙"],
  "desert-pavement": ["Desert pavement form study","荒漠砾漠"],
  "u-shaped-glacial-valley": ["U shaped glacial valley form study","U形冰川谷"],
  "marpolia": ["Marpolia (fossil filaments)","Marpolia 丝束化石"],
  "graben-basin": ["Graben basin form study","地堑盆地"],
  "dogtooth-spar-cavity": ["Dogtooth spar cavity form study","犬牙状方解石晶洞"],
  "asteriacites-resting-impression": ["Asteriacites resting impression","Asteriacites 星状停栖迹"],
  "ancyloceras": ["Ancyloceras hook-shaped ammonite shell","Ancyloceras 长柄钩菊石壳","Ancyloceras","钩菊石","鉤菊石","勾菊石"],
  "triarthrus": ["Triarthrus limb-exposed trilobite","Triarthrus（显肢三叶虫）"],
  "pulmonoscorpius": ["Pulmonoscorpius long-tailed scorpion","Pulmonoscorpius（长尾蝎类）"],
  "mesolimulus": ["Mesolimulus Jurassic horseshoe crab","Mesolimulus（侏罗纪鲎类）","Mesolimulus","中生鲎","中生鱟"],
  "borophagus": ["Borophagus","Borophagus（古哺乳形类）"],
  "nothrotheriops": ["Nothrotheriops","Nothrotheriops（古哺乳形类）"],
  "strobilepis": ["Strobilepis","鳞甲石鳖"],
  "lichas": ["Lichas","分叶头三叶虫"],
  "gnathosaurus": ["Gnathosaurus","颌龙"],
  "cheirurus": ["Cheirurus","叉尾三叶虫","手尾虫","手尾虫属"],
  "dicranophyllum": ["Dicranophyllum","叉叶木"],
  "hemipneustes": ["Hemipneustes","半呼吸海胆"],
  "globidens": ["Globidens","球齿沧龙","球齿龙","球齿龙属"],
  "tremataspis": ["Tremataspis","穿孔甲鱼"],
  "stylonurus": ["Stylonurus long-legged eurypterid","Stylonurus（长足广翅鲎）"],
  "obolus": ["Obolus (rounded brachiopod)","Obolus（圆壳腕足动物）"],
  "bajadasaurus": ["Bajadasaurus","巴哈达龙（恐龙）","巴哈达龙","巴加达龙"],
  "hallirhoa": ["Hallirhoa","Hallirhoa 海绵"],
  "conchopeltis": ["Conchopeltis — fossil and stylized model","Conchopeltis（四裂化石与艺术模型）"],
  "protospongia": ["Protospongia","Protospongia 海绵"],
  "varanops": ["Varanops","varanops"],
  "platysomus": ["Platysomus","platysomus"],
  "plenocaris": ["Plenocaris plena | Burgess Shale arthropod","布尔吉斯页岩节肢动物（Plenocaris plena）"],
  "marchantites": ["Marchantites (fossil liverwort)","化石地钱类（Marchantites）"],
  "phycosiphon-looping-trace": ["Phycosiphon looping trace","回环状迹化石（Phycosiphon）"],
  "isorophus": ["Isorophus edrioasteroid","Isorophus 海座星"],
  "doedicurus": ["Doedicurus","星尾兽（Doedicurus）"],
  "homoioptera": ["Homoioptera fan-winged palaeodictyopteran","Homoioptera（扇翅古网翅昆虫）"],
  "platecarpus": ["Platecarpus","Platecarpus（海生爬行类）"],
  "palorchestes": ["Palorchestes (Australian marsupial)","Palorchestes（澳洲古有袋类）"],
  "astrapotherium": ["Astrapotherium","Astrapotherium（古哺乳形类）"],
  "stenodictya": ["Stenodictya broad-winged palaeodictyopteran","Stenodictya（宽翅古网翅昆虫）"],
  "repenomamus": ["Repenomamus","Repenomamus（古哺乳形类）"],
  "sphecoptera": ["Sphecoptera narrow-winged megasecopteran","Sphecoptera（窄翅巨翅昆虫）"],
  "nothosaurus": ["Nothosaurus","Nothosaurus（海生爬行类）"],
  "palaeophonus": ["Palaeophonus early scorpion","Palaeophonus（早期蝎类）"],
  "trigonotarbus": ["Trigonotarbus armoured arachnid","Trigonotarbus（甲腹蛛形动物）"],
  "euphoberia": ["Euphoberia","多刺千足虫"],
  "morganucodon": ["Morganucodon","Morganucodon（古哺乳形类）"],
  "pygocephalus": ["Pygocephalus broad-bodied crustacean","Pygocephalus（宽体甲壳动物）"],
  "vegavis": ["Vegavis","Vegavis（古鸟类／鸟翼类）"],
  "belotelson": ["Belotelson Carboniferous shrimp-like swimmer","Belotelson（石炭纪虾形动物）"],
  "weinbergina": ["Weinbergina segmented horseshoe-crab relative","Weinbergina（分节鲎近亲）"],
  "offacolus": ["Offacolus box-shield chelicerate","Offacolus（匣甲螯肢动物）"],
  "lariosaurus": ["Lariosaurus","Lariosaurus（海生爬行类）"],
  "pachyornis": ["Pachyornis","Pachyornis（古鸟类／鸟翼类）"],
  "sylviornis": ["Sylviornis","Sylviornis（古鸟类／鸟翼类）"],
  "patagopteryx": ["Patagopteryx","Patagopteryx（古鸟类／鸟翼类）"],
  "crioceratites": ["Crioceratites open planar spiral ammonite","Crioceratites（开放平螺菊石）"],
  "eryon": ["Eryon flat disc lobster","Eryon（扁盘龙虾类）"],
  "placenticeras": ["Placenticeras compressed disc ammonite","Placenticeras（扁盘菊石）"],
  "coelacanthus": ["Coelacanthus","Coelacanthus 古腔棘鱼"],
  "volaticotherium": ["Volaticotherium","Volaticotherium（古哺乳形类）"],
  "ribeiria": ["Ribeiria curved rostroconch","Ribeiria（弯壳吻壳动物）"],
  "murchisonia": ["Murchisonia keeled high-spire snail","Murchisonia 具棱高塔螺"],
  "euomphalus": ["Euomphalus open-centred snail shell","Euomphalus（敞脐螺类）"],
  "fruitafossor": ["Fruitafossor","Fruitafossor"],
  "jimaodanus": ["Jimaodanus fossil alga","Jimaodanus 绿藻化石"],
  "arenicolites-u-burrow": ["Arenicolites U-burrow","Arenicolites U形潜穴"],
  "clypeina": ["Clypeina double-whorl calcareous fossil study","Clypeina 双层钙化轮盘化石研究"],
  "thalassinoides-branching-burrow": ["Thalassinoides-style branching burrow cast","Thalassinoides 式分枝潜穴铸型"],
  "marsilea": ["Marsilea water-clover patch","Marsilea 水生四叶蕨","苹属"],
  "cruziana-crawling-furrow": ["Bilobed Crawling Trail","双叶爬行沟"],
  "mucrospirifer": ["Mucrospirifer preserved winged-shell teaching specimen","Mucrospirifer 长翼保存壳体教学标本"],
  "asteroxylon": ["Asteroxylon","星木"],
  "goniophyllum": ["Goniophyllum coral","Goniophyllum（四盖珊瑚）"],
  "yohoia": ["Yohoia elbow-clawed arthropod","Yohoia（肘爪节肢动物）"],
  "salvinia": ["Salvinia: a floating fern","槐叶萍属（Salvinia）","槐叶苹属"],
  "staurolite-cross-twin": ["Staurolite-inspired cruciform penetration twin","十字石贯穿双晶"],
  "nordenskioldia": ["Nordenskioeldia fruit cluster","诺登斯基果","Nordenskioldia"],
  "didymoceras": ["Didymoceras","螺塔形菊石（Didymoceras）"],
  "cave-shield": ["Cave shield","洞穴盾状沉积"],
  "psammichnites-ribbon-trace": ["Psammichnites ribbon trace","带状遗迹（Psammichnites）"],
  "phoenicopsis": ["Phoenicopsis","拟刺葵"],
  "hypoturrilites": ["Hypoturrilites","塔形菊石"],
  "iodes-brownii": ["Iodes brownii fruit stone","微花藤属果核"],
  "gondwanagaricites": ["Gondwanagaricites fossil slab study","Gondwanagaricites 化石板研究"],
  "dicranurus": ["Dicranurus","弯角三叶虫"],
  "nelumbo": ["Nelumbo (fossil lotus leaf study)","Nelumbo（古莲叶）"],
  "clavagella": ["Clavagella (tube-dwelling bivalve)","Clavagella（管居双壳类）"],
  "nereites-lobed-meander": ["Nereites lobed meander","Nereites 叶瓣曲行迹","沙蚕迹"],
  "prasopora": ["Prasopora","葱苔虫"],
  "strophomena": ["Strophomena-inspired shell","Strophomena 腕足壳造型"],
  "burgessia": ["Burgessia (Cambrian arthropod)","Burgessia（寒武纪节肢动物）"],
  "siphusauctum": ["Siphusauctum","杯形滤食动物（Siphusauctum）","杯形滤食动物"],
  "esker": ["Esker form study","蛇形丘"],
  spinolestes: ["Spinolestes","Spinolestes（棘毛哺乳动物）"],
  schizoneura: ["Schizoneura paired leaf sheaths","Schizoneura 裂鞘木贼类"],
  "entobia-sponge-boring-network": ["Entobia sponge-boring network","Entobia 海绵钻孔网"],
  "perspicaris": ["Perspicaris (Cambrian bivalved arthropod)","Perspicaris（寒武纪双瓣壳节肢动物）"],
  "florissantia": ["Florissantia-inspired five-sepal preserved calyx organ","受 Florissantia 启发的五萼保存花器官"],
  "diplomoceras": ["Diplomoceras (trombone-shaped ammonite)","长号形菊石（Diplomoceras）"],
  lepidodendron: ["Carboniferous lycopsid concept","石炭纪鳞木"],
  montlivaltia: ["Montlivaltia-inspired stalked solitary cup coral","受 Montlivaltia 启发的有柄单体杯状珊瑚"],
  cobbania: ["Cobbania Floating Plant","Cobbania 浮水植物"],
  montsechia: ["Montsechia Water Plant","Montsechia 水生植物"],
  saccocoma: ["Stylized Saccocoma","风格化无柄海百合（Saccocoma）","风格化无柄游泳海百合"],
  vermicularia: ["vermicularia","不规则管状贝壳复原"],
  weichselia: ["weichselia"],
  calamophyton: ["枝蕨古树（Calamophyton）","枝蕨古树"],
  onoclea: ["Onoclea-inspired dimorphic fern patch","Onoclea 启发双型叶丛"],
  "leclercqia": ["Leclercqia divided-leaf shoot","divided-leaf shoot","Leclercqia 裂叶石松类植物","裂叶石松类植物","勒氏蕨属","勒氏蕨","五叉木","莱氏蕨","萊氏蕨","萊氏蕨屬"],
  "maclurites": ["Maclurites 平底盘螺","Maclurites flat-bottomed spiral shell","Maclurites"],
  "nerinea": ["Nerinea（细塔螺类）","Nerinea slender tower snail","细塔螺类","Nerinea"],
  "volutomorpha": ["Volutomorpha 膨大纺锤螺壳","Volutomorpha swollen spindle shell","膨大纺锤螺壳","swollen spindle shell"],
  "acteonella": ["Acteonella（桶形螺类）","Acteonella barrel snail","桶形螺类","barrel snail"],
  "struthioptera": ["Struthioptera 宽翼唇螺壳","Struthioptera wing-lipped shell","宽翼唇螺壳","wing-lipped shell"],
  "synthetoceras": ["合角兽"],
  "platyceras": ["Platyceras（弯帽螺类）","Platyceras curved cap snail","弯帽螺类","curved cap snail"],
  "palaeotarbus": ["Palaeotarbus early arachnid","Palaeotarbus（早期蛛形动物）"],
  "temnodontosaurus": ["Temnodontosaurus","Temnodontosaurus（海生爬行类）"],
  "cyamodus": ["Cyamodus","Cyamodus（海生爬行类）"],
  "pachypleurosaurus": ["Neusticosaurus edwardsii (stylized study)","Neusticosaurus edwardsii（三叠纪海生爬行动物）"],
  "eurhinosaurus": ["Eurhinosaurus (ichthyosaur)","Eurhinosaurus（鱼龙类）"],
  "plesiadapis": ["Plesiadapis (Paleocene mammal)","Plesiadapis（古新世哺乳动物）"],
  'lumbricaria-thread-like-coprolite': ['Lumbricaria thread like coprolite form study', 'Lumbricaria 细丝状粪化石', 'Lumbricaria', '细丝状粪化石'],
  echinosphaerites: ['Echinosphaerites form study', 'Echinosphaerites 形态研究', '棘海林檎'],
  takakkawia: ['Takakkawia eight-fin sponge', 'Takakkawia（八翼海绵）'],
  'balanced-rock': ['Balanced rock form study', '平衡岩'],
  mudpot: ['Mudpot form study', '泥浆池'],
  'exfoliation-dome': ['Exfoliation dome form study', '剥蚀穹丘'],
  pingo: ['Pingo form study', '冰核丘'],
  thamnopora: ['Thamnopora', '枝状珊瑚'],
  'fern-cluster': ['Fern cluster', '地表蕨丛'],
  gryphaea: ['Gryphaea', '弯壳牡蛎'],
  cooperoceras: ['Cooperoceras', '长角盘卷壳'],
  waptia: ['Waptia', '瓦普塔虾'],
  syringopora: ['Syringopora', '笛管珊瑚'],
  'natural-arch': ['Natural Arch', '天然石拱'],
  'conifer-tree': ['Airy conifer', '疏枝针叶树'],
  'quartz-prism-cluster': ['Quartz cluster', '石英晶簇'],
  opabinia: ['Opabinia', '五眼古生动物'],
  halysites: ['Halysites', '链珊瑚'],
  fenestella: ['Fenestella', '窗格扇苔藓动物'],
  "cooksonia": ["Cooksonia","顶囊裸轴","Cooksonia-inspired sparse sporangial shoots","受 Cooksonia 启发的稀疏顶囊裸轴"],
  canadaspis: ['Canadaspis', '甲壳底栖动物'],
  metasequoia: ["Metasequoia","水杉类化石枝","Metasequoia-inspired preserved leafy branch","Metasequoia 水杉类化石枝"],
  azolla: ["Azolla","淡水叶瓦浮垫","Azolla-inspired scale-leaved freshwater floating mat","Azolla 满江红类淡水叶瓦浮垫"],
  micrabacia: ['Micrabacia', '放射盘珊瑚'],
  wielandiella: ['Wielandiella-inspired divaricate shrub', '受 Wielandiella 启发的叉枝灌木'],
  // Preserve the established URL while displaying the adopted taxonomic identity.
  gastornis: ['Diatryma gigantea', 'Diatryma gigantea（始新世巨鸟）'],
};

// Legacy friendly names remain search aliases and an emergency fallback only.
// A published catalog name is the current editorial authority, even when a
// stable URL was once displayed under an older descriptive label.
const nonEmpty = value => typeof value === 'string' && value.trim().length > 0;

export function modelSearchAliases(asset) {
  return asset && Object.hasOwn(names, asset.id) ? [...names[asset.id]] : [];
}

export function modelShortName(asset, lang = 'en') {
  if (!asset) return '';
  const zh = isZh(lang), name = asset.name;
  if (nonEmpty(name)) return name;
  const preferred = name?.[zh ? 'zh' : 'en'];
  const other = name?.[zh ? 'en' : 'zh'];
  if (nonEmpty(preferred)) return preferred;
  if (nonEmpty(other)) return other;
  return modelSearchAliases(asset)[zh ? 1 : 0] || asset.id || '';
}

export function galleryCategoryLabel(category, lang = 'en') {
  return categoryLabel(category, lang);
}

/** Build a set of Chinese display names that collide across distinct taxa so lists can disambiguate them. */
export function duplicateZhNames(assets = []) {
  const counts = new Map();
  for (const asset of assets) {
    const label = modelShortName(asset, 'zh');
    if (label) counts.set(label, (counts.get(label) || 0) + 1);
  }
  const dupes = new Set();
  for (const [label, count] of counts) if (count > 1) dupes.add(label);
  return dupes;
}

/** Disambiguate colliding Chinese names with the model's English/taxonomic name. */
export function disambiguatedName(asset, lang = 'en', zhDupes = null) {
  const primary = modelShortName(asset, lang);
  if (!isZh(lang) || !zhDupes?.has(primary)) return primary;
  const secondary = modelShortName(asset, 'en');
  if (!secondary || secondary === primary || primary.includes(secondary)) return primary;
  return `${primary} · ${secondary}`;
}
