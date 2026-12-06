import type { Lang, Level } from "./types.js";

/**
 * Daraja dasturi: har darajada o'quvchi bilishi SHART bo'lgan so'zlar, grammatika va mavzular.
 *
 * So'zlar ro'yxati (ingliz tili, A1–B1) — loyiha uchun tuzilgan: umumiy chastota va CEFR "qila oladi"
 * mezonlari asosida, kundalik kattalar hayoti mavzulari bo'yicha. Har so'z lug'at shaklida (lemma).
 * Bir so'z faqat bitta darajada turadi (birinchi uchragan darajada). Yordamchi so'zlar (the, and, in...)
 * kirmaydi — ular hikoyada o'z-o'zidan uchraydi.
 * Boshqa tillar va B2–C1 uchun ro'yxat hali yo'q — u yerda AI darajaga mos so'z tanlaydi.
 */
const RAW_EN: Record<"A1" | "A2" | "B1", string> = {
  A1: `
boyfriend girlfriend uncle aunt cousin guest neighbour boss tooth body heart
apartment toilet lamp sofa box cup glass plate fork knife spoon
pizza sandwich chocolate pasta onion carrot lemon butter oil pepper
dollar supermarket bakery cinema library church mosque museum zoo beach
boat ship motorbike
january february march april may june july august september october november december
monday tuesday wednesday thursday friday saturday sunday spring summer autumn winter
sunny cloudy windy pet horse cow sheep insect
radio television camera watch clock bottle umbrella toy
eleven twelve twenty thirty forty fifty hundred thousand million third half
grey pink purple
fine great terrible lovely funny late early ready sure same other next last only real true little high low
send ride stop try cut draw paint clean dream feel hope smile laugh cry show turn win lose miss move rest shop spell enjoy order
man woman boy girl child baby friend family mother father parent brother sister son daughter husband wife
grandmother grandfather name people person teacher student doctor nurse driver worker
head hand eye face hair leg arm foot mouth nose ear back
house home room kitchen bedroom bathroom door window table chair bed floor wall garden flat key
food water bread milk tea coffee egg apple banana orange rice meat chicken fish soup salad cake sugar salt
fruit vegetable potato tomato cheese juice breakfast lunch dinner restaurant cafe
shirt dress shoe coat hat bag clothes jacket trousers
city town street shop school university office hospital park bank station airport hotel market country village
car bus train bike taxi plane road
day week month year morning afternoon evening night today tomorrow yesterday time hour minute weekend
birthday holiday party
sun rain snow weather sky tree flower dog cat animal bird sea river
book pen phone computer money ticket photo picture film music song game ball letter email page
red blue green yellow black white brown colour
one two three four five six seven eight nine ten hundred first second number
good bad big small new old young happy sad hot cold warm nice beautiful long short tall fast slow
easy difficult cheap expensive tired hungry busy free favourite right wrong open closed clean dirty
be have do go come see look watch listen hear say speak talk tell ask answer read write eat drink cook
sleep work live like love want need know think make get give take buy pay sell start finish walk run swim
play sing dance help call meet visit stay wait learn study teach understand forget sit stand wash wear
put use carry open close
`,
  A2: `
ambulance accident police farm factory queue lift backpack suitcase souvenir tourist visitor sightseeing reservation reception
vegetarian dessert snack recipe ingredient bowl pot meal cough flu pain stomach throat blood
sweater jeans boots gloves scarf uniform size furniture carpet curtain mirror pillow blanket towel
text video laptop tablet keyboard battery charger wage shift department career
festival wedding ceremony celebration gift present north south east west corner bridge tower square
hill valley desert coast ocean habit routine chore laundry
argue apologise discuss
alone abroad anywhere everywhere somewhere outside inside upstairs downstairs afterwards ago once twice
noisy tidy messy lazy clever stupid brave shy honest calm proud broken spare useless wonderful awful excellent perfect
arrive leave travel drive fly bring send receive find lose win choose decide plan hope try change move
build break fix grow fall feel hurt smile laugh cry worry agree explain describe invite join borrow lend
rent book order cost spend save check fill follow share prepare repair climb collect cross enjoy hate prefer
believe guess imagine improve include notice offer pass pick promise protect reach relax return ring shout
shut solve suggest touch turn wake wish remember happen become seem stop miss hold kill keep let
job company manager boss colleague customer meeting interview business price assistant receipt bill
list menu dish plate cup glass bottle fridge sofa shower stairs neighbour area centre traffic journey trip
luggage passport platform flight seat map guide beach mountain island lake forest field temperature cloud
wind storm health medicine headache fever dentist appointment pharmacy exercise sport team match player gym
hobby concert museum theatre newspaper magazine news story message internet website screen password
information problem idea reason example question mistake advice opinion difference future past moment
age life world culture language course exam lesson homework class subject
angry afraid bored boring interesting exciting excited surprised worried nervous friendly kind polite rude
quiet loud crowded comfortable dangerous safe healthy ill careful lucky popular famous modern traditional
fresh delicious heavy light dark bright wide narrow empty full early late ready strange similar different
important possible impossible necessary
already yet just still soon later recently suddenly finally quickly slowly carefully probably maybe almost enough
`,
  B1: `
accommodation advertisement application atmosphere background budget candidate celebrity charity committee complaint
consequence contribution conversation deadline description destination discount education emergency employee employer
entertainment estimate exhibition expense explanation freedom guarantee headline identity illness impression improvement
injury instruction insurance invitation journalist leisure loan luxury membership mood network neighbourhood occasion
pension permission pollution poverty qualification recycling reduction refund reputation reward security shortage
signature situation software statement subscription symptom target tax tourism unemployment update vacancy violence wealth workplace
according apparently approximately definitely especially exactly fortunately unfortunately gradually immediately mostly
obviously occasionally originally particularly possibly properly seriously slightly surprisingly totally
ashamed anxious delighted disappointed embarrassed frustrated grateful jealous relieved upset
challenging convenient impressive inconvenient incredible ridiculous stressful
adapt advise announce appreciate assume attract behave blame calculate cancel celebrate communicate complete concentrate
confirm connect contact convince criticise define delay deny design destroy determine emphasise employ examine exchange
exist expand explore express extend gain ignore inform injure insist interrupt introduce invest judge justify maintain
measure memorise motivate negotiate operate organise participate perform permit postpone prevent promote protest qualify
react recover regret reject release rely remove repeat represent request rescue reserve resign retire reveal review satisfy
select separate settle specialise struggle succeed suffer suit supply suspect translate trust
achieve admit afford allow apply arrange attend avoid complain compare consider contain continue create
deliver depend develop discover doubt earn encourage expect fail handle hire increase reduce influence intend
involve manage mention obtain persuade predict pretend produce prove provide publish realise recognise
recommend refuse remind replace require respond risk search support survive tend warn waste
ability advantage disadvantage aim amount attitude audience behaviour benefit career challenge choice
community competition condition confidence connection contract crime damage decision degree demand detail
device effect effort environment equipment event evidence experience expert fashion feature government habit
income industry knowledge law level limit method nature opportunity organisation population pressure process
product progress purpose quality relationship research resource responsibility result rule salary skill
society solution source staff standard stress success suggestion survey task technology tradition trend
variety volunteer
accurate annual available aware basic brief certain common confident creative critical efficient essential
familiar fair financial flexible formal general generous honest huge independent individual local main major
minor negative obvious original particular personal physical positive practical previous private
professional public recent reliable responsible serious social specific successful suitable typical unusual
useful various
actually however therefore eventually generally nearly rarely regularly
`,
};

/** Frazali fe'llar (bir nechta so'zli) — darajasi bilan. */
const PHRASES_EN: Record<"A1" | "A2" | "B1", string[]> = {
  A1: ["get up", "sit down", "come in"],
  A2: ["wake up", "look for", "pick up", "put on", "take off", "turn on", "turn off", "find out", "give up", "go out", "come back"],
  B1: ["run out of", "look after", "look forward to", "put off", "set up", "carry on", "deal with", "get on with", "take up", "turn down", "come up with", "figure out"],
};

const LIST_LEVELS = ["A1", "A2", "B1"] as const;

/** Ingliz tili: lemma -> daraja. Takrorlangan so'z birinchi darajada qoladi. */
const EN_LEVEL = new Map<string, Level>();
for (const l of LIST_LEVELS) {
  for (const w of [...RAW_EN[l].split(/\s+/), ...PHRASES_EN[l]]) {
    const k = w.trim().toLowerCase();
    if (k && !EN_LEVEL.has(k)) EN_LEVEL.set(k, l);
  }
}

/** Shu til va daraja uchun "bilishi shart" so'zlar ro'yxati (yo'q bo'lsa — bo'sh). */
export function levelWords(target: Lang, level: Level): string[] {
  if (target !== "en") return [];
  return [...EN_LEVEL].filter(([, l]) => l === level).map(([w]) => w);
}
/** So'zning dasturdagi darajasi (ro'yxatda bo'lmasa — null). */
export function wordLevel(target: Lang, lemma: string): Level | null {
  return target === "en" ? EN_LEVEL.get(lemma.trim().toLowerCase()) ?? null : null;
}
export const hasWordList = (target: Lang, level: Level) => levelWords(target, level).length > 0;

// ---------------- grammatika ----------------
/** Har darajada o'zlashtiriladigan grammatika (ingliz tili). Hikoyalar navbat bilan shularni ishlatadi. */
export const GRAMMAR_EN: Record<Level, { id: string; en: string; uz: string; ru: string }[]> = {
  A1: [
    { id: "be", en: "to be: am / is / are", uz: "to be: am / is / are", ru: "to be: am / is / are" },
    { id: "pres-simple", en: "Present Simple", uz: "Hozirgi oddiy zamon (Present Simple)", ru: "Present Simple" },
    { id: "there-is", en: "there is / there are", uz: "there is / there are (bor)", ru: "there is / there are" },
    { id: "can", en: "can / can't", uz: "can / can't (qila olaman)", ru: "can / can't" },
    { id: "have-got", en: "have / has", uz: "have / has (bor, ega)", ru: "have / has" },
    { id: "was-were", en: "was / were", uz: "was / were (edi)", ru: "was / were" },
    { id: "prep-place", en: "prepositions of place (in, on, under, next to)", uz: "joy predloglari (in, on, under)", ru: "предлоги места (in, on, under)" },
    { id: "imperative", en: "imperatives (Open the door.)", uz: "buyruq gaplar", ru: "повелительное наклонение" },
  ],
  A2: [
    { id: "past-simple", en: "Past Simple (regular and irregular)", uz: "O'tgan oddiy zamon (Past Simple)", ru: "Past Simple" },
    { id: "pres-cont", en: "Present Continuous", uz: "Hozirgi davomiy zamon (Present Continuous)", ru: "Present Continuous" },
    { id: "future", en: "going to / will", uz: "Kelasi zamon: going to / will", ru: "будущее: going to / will" },
    { id: "compare", en: "comparatives and superlatives", uz: "qiyoslash: bigger, the biggest", ru: "сравнение: bigger, the biggest" },
    { id: "countable", en: "some / any / much / many", uz: "some / any / much / many", ru: "some / any / much / many" },
    { id: "have-to", en: "have to / must / should", uz: "have to / must / should (kerak)", ru: "have to / must / should" },
    { id: "frequency", en: "adverbs of frequency (always, often, never)", uz: "takror ravishlari (always, often)", ru: "наречия частоты" },
    { id: "pres-perf-ever", en: "Present Perfect with ever / never", uz: "Present Perfect: ever / never", ru: "Present Perfect: ever / never" },
  ],
  B1: [
    { id: "pp-vs-ps", en: "Present Perfect vs Past Simple", uz: "Present Perfect va Past Simple farqi", ru: "Present Perfect и Past Simple" },
    { id: "past-cont", en: "Past Continuous", uz: "O'tgan davomiy zamon (Past Continuous)", ru: "Past Continuous" },
    { id: "cond-1-2", en: "first and second conditional", uz: "1- va 2-shart gaplar (if)", ru: "условные 1 и 2 типа" },
    { id: "used-to", en: "used to", uz: "used to (avval ... edi)", ru: "used to" },
    { id: "passive", en: "passive voice (present and past)", uz: "majhul nisbat (is made, was built)", ru: "страдательный залог" },
    { id: "relative", en: "relative clauses (who, which, that)", uz: "nisbiy gaplar (who, which, that)", ru: "придаточные (who, which, that)" },
    { id: "modals-possib", en: "might / may / could for possibility", uz: "ehtimol: might / may / could", ru: "might / may / could" },
    { id: "linking", en: "linking words (although, however, unless)", uz: "bog'lovchilar (although, however)", ru: "связки (although, however)" },
  ],
  B2: [
    { id: "past-perf", en: "Past Perfect", uz: "Past Perfect", ru: "Past Perfect" },
    { id: "cond-3", en: "third and mixed conditionals", uz: "3-shart va aralash shart gaplar", ru: "условные 3 типа и смешанные" },
    { id: "reported", en: "reported speech", uz: "o'zlashtirma gap", ru: "косвенная речь" },
    { id: "wish", en: "wish / if only", uz: "wish / if only (qani edi)", ru: "wish / if only" },
    { id: "deduction", en: "must have / can't have (deduction)", uz: "taxmin: must have / can't have", ru: "must have / can't have" },
    { id: "fut-perf", en: "Future Continuous and Future Perfect", uz: "Future Continuous va Future Perfect", ru: "Future Continuous и Future Perfect" },
    { id: "causative", en: "causative have / get something done", uz: "have something done (qildirish)", ru: "have something done" },
    { id: "passive-all", en: "passive in all tenses", uz: "majhul nisbat barcha zamonlarda", ru: "пассив во всех временах" },
  ],
  C1: [
    { id: "inversion", en: "inversion (Never have I..., No sooner...)", uz: "inversiya (Never have I...)", ru: "инверсия (Never have I...)" },
    { id: "cleft", en: "cleft sentences (What I need is...)", uz: "ta'kidlovchi gaplar (What I need is...)", ru: "эмфатические конструкции" },
    { id: "participle", en: "participle clauses (Having finished...)", uz: "sifatdoshli birikmalar (Having finished...)", ru: "причастные обороты" },
    { id: "advanced-modals", en: "advanced modal meanings", uz: "modal fe'llarning murakkab ma'nolari", ru: "сложные значения модальных" },
    { id: "nominal", en: "nominalisation and formal style", uz: "rasmiy uslub, otlashtirish", ru: "номинализация, формальный стиль" },
    { id: "discourse", en: "discourse markers (nevertheless, consequently)", uz: "matn bog'lovchilari (nevertheless)", ru: "дискурсивные маркеры" },
  ],
};

// ---------------- mavzular ----------------
/**
 * Mavzu qiyinlikka ta'sir qilmaydi (uni daraja belgilaydi), lekin maxsus so'zli mavzular yuqori darajada ochiladi.
 * Har doim kattalar hayoti: til oddiy, mazmun bolalarcha emas.
 */
export const TOPIC_GUIDE: Record<Level, string> = {
  A1: "concrete everyday adult life: family, home, food, shopping, a normal work or study day, transport, weather",
  A2: "everyday adult life: travel, health, hobbies, holidays, restaurants, friends, the city, jobs",
  B1: "work situations and problems, education, technology in daily life, money, the environment, culture, relationships",
  B2: "career, society, science, media, business, psychology, ethical choices, global issues",
  C1: "any topic including abstract ones: economics, arts, philosophy, social change, professional dilemmas",
};

/** Hikoya uchun bitta grammatika mavzusi (navbat bilan). */
export function grammarFocus(level: Level, seed = Math.random()): { id: string; en: string } {
  const list = GRAMMAR_EN[level];
  return list[Math.floor(seed * list.length) % list.length];
}
