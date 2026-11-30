import type { Level, Segment, Story } from "./types.js";
import { LEVELS } from "./types.js";
import { normalizeSegments } from "./render.js";

/**
 * Tayyor hikoyalar kutubxonasi (bepul rejim). Faqat o'zbekcha -> inglizcha yo'nalish uchun.
 *
 * Har bir so'z alohida belgilanadi:  so'z{english}  yoki  so'z{english|daraja}
 *   daraja 1 = oson (birinchi bo'lib inglizchaga o'tadi), 2 = o'rta (standart), 3 = qiyin (oxirida)
 *   Ot so'zlarda o'zbekcha qo'shimcha qoladi: maktabga{school-ga}
 * `full` — hikoyaning to'g'ri inglizcha tarjimasi (oxirgi bosqichda ko'rsatiladi).
 */
const RAW: { level: Level; title: string; body: string; full: string }[] = [
  // ---------------- A1 ----------------
  {
    level: "A1",
    title: "🌅 Oddiy ertalab",
    body: "Bugun{Today|1} ertalab{morning|1} soat{at|3} yettida{seven|1} uyg'ondim{woke up}. Quyosh{the sun|1} derazadan{window-dan|1} ko'rinib{shining|3} turardi{was|3}. Men{I|1} choy{tea|1} ichdim{drank} va{and|1} non{bread|1} yedim{ate}. Keyin{then} sumkamni{my bag|1} oldim{took} va{and|1} maktabga{school-ga|1} yo'l{way|3} oldim{set off|3}. Yo'lda{on the way} do'stim{my friend|1} Aziz{Aziz|1} bilan{with} uchrashdim{met}. U{he|1} juda{very|1} xursand{happy|1} edi{was}.",
    full: "This morning I woke up at seven. The sun was shining through the window. I drank tea and ate bread. Then I took my bag and set off to school. On the way I met my friend Aziz. He was very happy.",
  },
  {
    level: "A1",
    title: "🛒 Bozorda",
    body: "Shanba{Saturday|1} kuni{on|3} onam{my mom|1} bilan{with} bozorga{market-ga|1} bordik{went}. Onam{my mom|1} olma{apples|1} va{and|1} pomidor{tomatoes|1} sotib{buying|3} oldi{got|3}. Sotuvchi{the seller} bizga{to us} katta{big|1} qovun{melon|1} ko'rsatdi{showed}. U{it|1} juda{very|1} shirin{sweet|1} edi{was}! Uyga{home-ga|1} qaytganimizda{when we came back|3} dadam{my dad|1} kechki{evening|2} ovqat{food|1} tayyorlab{ready|3} qo'ygan{had made|3} edi{was|3}. Hammamiz{we all} xursand{happy|1} edik{were}.",
    full: "On Saturday my mom and I went to the market. My mom bought apples and tomatoes. The seller showed us a big melon. It was very sweet! When we came home dad had already made dinner. We all were happy.",
  },
  {
    level: "A1",
    title: "🐱 Mening mushugim",
    body: "Mening{my|1} mushugim{cat|1} bor{there is}. Uning{her|2} ismi{name|1} Momiq{Momiq|1}. U{she|1} oq{white|1} va{and|1} juda{very|1} kichkina{small|1}. U{she|1} sut{milk|1} ichishni{drinking} yaxshi{good|1} ko'radi{sees|3}. Kunduzi{in the daytime|3} u{she|1} deraza{window|1} oldida{in front of} uxlaydi{sleeps}. Kechqurun{in the evening} esa{and|3} u{she|1} men{me|1} bilan{with} o'ynaydi{plays}. Men{I|1} uni{her} juda{very|1} yaxshi{good|1} ko'raman{see|3}.",
    full: "I have a cat. Her name is Momiq. She is white and very small. She loves drinking milk. In the daytime she sleeps by the window. In the evening she plays with me. I love her very much.",
  },
  {
    level: "A1",
    title: "🍳 Nonushta",
    body: "Har{every|2} kuni{day|1} ertalab{morning|1} men{I|1} nonushta{breakfast|1} qilaman{make|3}. Stol{table|1} ustida{on} non{bread|1}, sariyog'{butter|1} va{and|1} tuxum{eggs|1} bor{there are}. Onam{my mom|1} menga{to me} issiq{hot|2} choy{tea|1} quyadi{pours|3}. Ukam{my brother|1} esa{and|3} sut{milk|1} ichadi{drinks}. Biz{we|1} birga{together} ovqatlanamiz{eat} va{and|1} kulamiz{laugh}. Nonushta{breakfast|1} kunning{of the day|3} eng{most|3} yaxshi{good|1} vaqti{time|1}.",
    full: "Every morning I have breakfast. On the table there is bread, butter and eggs. My mom pours me hot tea. My little brother drinks milk. We eat together and laugh. Breakfast is the best time of the day.",
  },
  {
    level: "A1",
    title: "🏫 Maktabda",
    body: "Mening{my|1} maktabim{school|1} uyimizga{our house-ga|1} yaqin{near}. Bizning{our|1} sinfimiz{class|1} katta{big|1} va{and|1} yorug'{bright}. Men{I|1} do'stim{my friend|1} bilan{with} bir{one|1} partada{desk-da|1} o'tiraman{sit}. O'qituvchimiz{our teacher|1} juda{very|1} mehribon{kind}. Biz{we|1} kitob{books|1} o'qiymiz{read} va{and|1} rasm{pictures|1} chizamiz{draw}. Tanaffusda{at break time|3} biz{we|1} hovlida{yard-da|2} yuguramiz{run}.",
    full: "My school is near our house. Our classroom is big and bright. I sit at one desk with my friend. Our teacher is very kind. We read books and draw pictures. At break time we run in the yard.",
  },
  {
    level: "A1",
    title: "🌧 Yomg'irli kun",
    body: "Bugun{today|1} yomg'ir{rain|1} yog'yapti{is falling}. Osmon{the sky|1} kulrang{grey}. Men{I|1} soyabonimni{my umbrella|1} oldim{took} va{and|1} tashqariga{outside} chiqdim{went}. Ko'chada{street-da|1} suv{water|1} ko'p{a lot|2} edi{was}. Oyoq{foot|2} kiyimim{wear|3} ho'l{wet} bo'ldi{became|3}. Uyga{home-ga|1} qaytib{coming back|3} men{I|1} issiq{hot|2} choy{tea|1} ichdim{drank}. Endi{now|2} men{I|1} xursandman{am happy|1}.",
    full: "Today it is raining. The sky is grey. I took my umbrella and went outside. In the street there was a lot of water. My shoes got wet. Back at home I drank hot tea. Now I am happy.",
  },
  // ---------------- A2 ----------------
  {
    level: "A2",
    title: "⚽ Hovlida futbol",
    body: "Kecha{yesterday|1} kechqurun{evening|1} men{I|1} do'stlarim{my friends|1} bilan{with} futbol{football|1} o'ynadim{played}. Havo{the weather|1} biroz{a bit|3} sovuq{cold|1} edi{was}, lekin{but|1} biz{we|1} tez{fast} yugurdik{ran}. Men{I|1} ikkita{two|1} gol{goals|1} urdim{scored|3}! Bizning{our|1} jamoa{team|1} g'alaba{victory|3} qozondi{won|3}. O'yindan{the game-dan|2} keyin{after} hammamiz{we all} suv{water|1} ichdik{drank} va{and|1} charchab{tired} uyga{home-ga|1} qaytdik{returned|3}.",
    full: "Yesterday evening I played football with my friends. The weather was a bit cold, but we ran fast. I scored two goals! Our team won. After the game we all drank water and went home tired.",
  },
  {
    level: "A2",
    title: "📱 Telefon buzildi",
    body: "Bugun{today|1} telefonim{my phone|1} buzilib{broken|3} qoldi{became|3}. Men{I|1} juda{very|1} xafa{sad} bo'ldim{was|3}. Akam{my brother|1} menga{to me} yordam{help|1} berdi{gave} va{and|1} uni{it} ustaga{repairman-ga|2} olib{taking|3} bordi{went}. Usta{the repairman|2} uni{it} yarim{half|2} soatda{hour-da|1} tuzatdi{fixed}. Endi{now|2} telefonim{my phone|1} yana{again} yaxshi{well|1} ishlayapti{is working} va{and|1} men{I|1} musiqa{music|1} tinglayapman{am listening|3}.",
    full: "Today my phone broke. I was very sad. My brother helped me and took it to a repairman. The repairman fixed it in half an hour. Now my phone works well again and I am listening to music.",
  },
  {
    level: "A2",
    title: "🚌 Avtobusda",
    body: "Bugun{today|1} men{I|1} avtobusda{bus-da|1} ishga{work-ga|1} bordim{went}. Avtobus{the bus|1} juda{very|1} gavjum{crowded|3} edi{was}. Men{I|1} deraza{window|1} yonida{next to} turdim{stood}. Bir{one|1} keksa{old} ayol{woman|1} kirdi{came in}, va{and|1} men{I|1} unga{to her} joyimni{my seat} berdim{gave}. U{she|1} menga{to me} rahmat{thank you|1} dedi{said}. Shu{that|2} kuni{day|1} kayfiyatim{my mood|3} juda{very|1} yaxshi{good|1} bo'ldi{was|3}.",
    full: "Today I went to work by bus. The bus was very crowded. I stood by the window. An old woman got on, and I gave her my seat. She said thank you to me. That day I was in a very good mood.",
  },
  {
    level: "A2",
    title: "🎂 Tug'ilgan kun",
    body: "Kecha{yesterday|1} singlimning{my sister's|1} tug'ilgan{born|3} kuni{day|1} edi{was}. Biz{we|1} katta{big|1} tort{cake|1} sotib{buying|3} oldik{got|3}. Uyga{home-ga|1} ko'p{many|2} mehmonlar{guests} keldi{came}. Hamma{everyone} unga{to her} sovg'a{presents|1} berdi{gave}. Men{I|1} unga{to her} chiroyli{beautiful} kitob{book|1} sovg'a{present|1} qildim{made|3}. Biz{we|1} qo'shiq{songs|1} aytdik{sang} va{and|1} raqsga{dance-ga|2} tushdik{went|3}. Singlim{my sister|1} juda{very|1} baxtli{happy|1} edi{was}.",
    full: "Yesterday was my sister's birthday. We bought a big cake. Many guests came to our house. Everyone gave her presents. I gave her a beautiful book. We sang songs and danced. My sister was very happy.",
  },
  {
    level: "A2",
    title: "💊 Shifokorda",
    body: "Kecha{yesterday|1} boshim{my head|1} og'ridi{hurt} va{and|1} isitmam{my fever|2} chiqdi{came out|3}. Bugun{today|1} ertalab{morning|1} men{I|1} shifokorga{doctor-ga|1} bordim{went}. Shifokor{the doctor|1} meni{me} tekshirdi{checked} va{and|1} dori{medicine|1} yozib{writing|3} berdi{gave}. U{he|1} dedi{said}: «Ko'p{a lot of|2} suv{water|1} iching{drink} va{and|1} dam{rest|2} oling{take|3}». Endi{now|2} o'zimni{myself|3} yaxshiroq{better} his{feel|3} qilyapman{I do|3}.",
    full: "Yesterday I had a headache and I had a fever. This morning I went to the doctor. The doctor checked me and gave me medicine. He said: «Drink a lot of water and rest». Now I feel better.",
  },
  {
    level: "A2",
    title: "🍲 Yakshanba oshi",
    body: "Yakshanba{Sunday|1} kuni{on|3} dadam{my dad|1} osh{plov|1} pishirdi{cooked}. U{he|1} bozordan{market-dan|1} go'sht{meat|1}, sabzi{carrots|1} va{and|1} guruch{rice|1} olib{taking|3} keldi{came}. Men{I|1} unga{to him} piyoz{onions|1} to'g'rashda{cutting-da|3} yordam{help|1} berdim{gave}. Osh{the plov|1} ikki{two|1} soatda{hour-da|1} tayyor{ready} bo'ldi{was|3}. Butun{whole} oila{the family|1} dasturxon{table|1} atrofida{around} o'tirdi{sat}. Osh{the plov|1} juda{very|1} mazali{delicious} bo'ldi{was|3}!",
    full: "On Sunday my dad cooked plov. He brought meat, carrots and rice from the market. I helped him cut the onions. The plov was ready in two hours. The whole family sat around the table. The plov was very delicious!",
  },
  {
    level: "A2",
    title: "📚 Kutubxonada",
    body: "Shanba{Saturday|1} kuni{on|3} men{I|1} kutubxonaga{library-ga|1} bordim{went}. U{that|2} yerda{place-da|2} juda{very|1} jim{quiet} edi{was}. Men{I|1} qiziqarli{interesting} kitob{book|1} tanladim{chose}. Kitob{the book|1} sarguzasht{adventure|2} haqida{about} edi{was}. Men{I|1} ikki{two|1} soat{hours|1} o'qidim{read}. Keyin{then} men{I|1} kitobni{the book|1} uyga{home-ga|1} olib{taking|3} ketdim{went} va{and|1} kechqurun{evening|1} uni{it} oxirigacha{to the end|3} o'qidim{read}.",
    full: "On Saturday I went to the library. It was very quiet there. I chose an interesting book. The book was about an adventure. I read for two hours. Then I took the book home and finished it in the evening.",
  },
  {
    level: "A2",
    title: "🚲 Yangi velosiped",
    body: "Yozda{summer-da|1} dadam{my dad|1} menga{to me} yangi{new|1} velosiped{bike|1} sotib{buying|3} oldi{got|3}. U{it|1} qizil{red|1} edi{was}. Birinchi{first} kuni{day|1} men{I|1} yiqildim{fell}, lekin{but|1} yig'lamadim{didn't cry}. Har{every|2} kuni{day|1} men{I|1} parkda{park-da|1} mashq{practice|2} qildim{did|3}. Bir{one|1} haftadan{week-dan|1} keyin{after} men{I|1} juda{very|1} tez{fast} haydadim{rode}.",
    full: "In summer my dad bought me a new bike. It was red. On the first day I fell down, but I didn't cry. Every day I practised in the park. After a week I rode very fast.",
  },
  // ---------------- B1 ----------------
  {
    level: "B1",
    title: "☕ Choyxonada",
    body: "Juma{Friday|1} kuni{on|3} kechqurun{evening|1} men{I|1} do'stlarim{my friends|1} bilan{with} choyxonada{teahouse-da|1} uchrashdim{met}. Biz{we|1} ko'k{green|1} choy{tea|1} buyurtma{order|2} qildik{made|3} va{and|1} somsa{samsa|1} yedik{ate}. Aziz{Aziz|1} yangi{new|1} ishi{his job|1} haqida{about} gapirdi{talked}. U{he|1} charchagan{tired} edi{was}, lekin{but|1} ishidan{his work-dan|2} mamnun{pleased|3} edi{was}. Biz{we|1} soatlab{for hours} suhbatlashdik{chatted|3} va{and|1} kuldik{laughed}. Uyga{home-ga|1} qaytayotganimda{on my way back|3} o'zimni{myself|3} juda{very|1} yengil{light} his{feel|3} qildim{I did|3}.",
    full: "On Friday evening I met my friends at a teahouse. We ordered green tea and ate samsa. Aziz talked about his new job. He was tired, but he was happy with his work. We talked for hours and laughed. On my way home I felt very light.",
  },
  {
    level: "B1",
    title: "🌐 Internet o'chdi",
    body: "Kecha{yesterday|1} kechqurun{evening|1} birdan{suddenly} internet{the internet|1} o'chib{off|3} qoldi{went|3}. Men{I|1} uy{home|1} vazifamni{my task|2} tugatmagan{hadn't finished|3} edim{was|3}. Avval{at first} asabiylashdim{got nervous|3}, keyin{then} kitob{a book|1} oldim{took}. Ma'lum{known|3} bo'lishicha{it turned out|3} kitob{book|1} o'qish{reading} ham{also} qiziqarli{interesting} ekan{is|3}! Biz{we|1} oila{family|1} bilan{with} stol{table|1} o'yini{game|1} o'ynadik{played}. Bu{this|1} kecha{night|1} eng{most|3} yaxshi{good|1} kechalardan{nights-dan|2} biri{one of|3} bo'ldi{was|3}.",
    full: "Last night suddenly the internet went off. I hadn't finished my homework. At first I got nervous, then I picked up a book. It turned out that reading is fun too! We played a board game as a family. This evening was one of the best evenings.",
  },
  {
    level: "B1",
    title: "🏋️ Sport zal",
    body: "Men{I|1} sog'lom{healthy} bo'lishga{to be|3} qaror{decision|3} qildim{made|3} va{and|1} sport{sport|1} zalga{gym-ga|1} yozildim{signed up|3}. Birinchi{first} kuni{day|1} murabbiy{the coach|2} menga{to me} oddiy{simple} mashqlar{exercises|2} ko'rsatdi{showed}. Ertasi{next|2} kuni{day|1} butun{whole} tanam{my body|1} og'rib{aching|3} qoldi{became|3}. Ammo{but|1} men{I|1} taslim{surrender|3} bo'lmadim{didn't|3}. Bir{one|1} oydan{month-dan|1} keyin{after} men{I|1} o'zimni{myself|3} ancha{much} baquvvat{stronger|3} his{feel|3} qila{doing|3} boshladim{started}.",
    full: "I decided to get healthy and signed up for the gym. On the first day the coach showed me simple exercises. The next day my whole body hurt. But I didn't give up. After a month I started to feel much stronger.",
  },
  {
    level: "B1",
    title: "✈️ Birinchi parvoz",
    body: "O'tgan{last|2} yozda{summer-da|1} men{I|1} birinchi{first} marta{time|1} samolyotda{plane-da|1} uchdim{flew}. Aeroportda{airport-da|1} men{I|1} biroz{a bit|3} hayajonlandim{got excited|3}. Samolyot{the plane|1} havoga{air-ga|2} ko'tarilganda{when it rose|3} qulog'im{my ears|1} bitib{blocked|3} qoldi{became|3}. Derazadan{window-dan|1} men{I|1} bulutlarni{the clouds|1} ko'rdim{saw}. Ular{they|1} xuddi{just} paxtaga{cotton-ga|2} o'xshardi{looked like|3}. Uch{three|1} soatdan{hour-dan|1} keyin{after} biz{we|1} muvaffaqiyatli{successfully|3} qo'ndik{landed|3}.",
    full: "Last summer I flew on a plane for the first time. At the airport I got a bit excited. When the plane took off my ears got blocked. Through the window I saw the clouds. They looked just like cotton. Three hours later we landed safely.",
  },
  {
    level: "B1",
    title: "🐶 Adashgan kuchukcha",
    body: "Bugun{today|1} men{I|1} parkda{park-da|1} kichkina{little|1} kuchukcha{puppy|1} ko'rdim{saw}. U{it|1} yolg'iz{alone} edi{was} va{and|1} qaltirardi{was shaking|3}. Men{I|1} uni{it} oldim{took} va{and|1} e'lon{announcement|3} yozdim{wrote}. Kechqurun{evening|1} bir{one|1} qizcha{little girl|1} onasi{her mother|1} bilan{with} qo'ng'iroq{call|2} qildi{made|3}. Kuchukcha{the puppy|1} uniki{hers} ekan{was|3}! Qizcha{the girl|1} shunchalik{so} xursand{happy|1} bo'ldiki{was that|3}, yig'lab{crying|2} yubordi{burst out|3}.",
    full: "Today I saw a little puppy in the park. It was alone and was shaking. I picked it up and wrote an announcement. In the evening a little girl called with her mother. The puppy was hers! The girl was so happy that she cried.",
  },
  {
    level: "B1",
    title: "🧹 Katta tozalash",
    body: "Shanba{Saturday|1} kuni{on|3} onam{my mom|1} katta{big|1} tozalash{cleaning|2} e'lon{announcement|3} qildi{made|3}. Men{I|1} xonamni{my room|1} yig'ishtirdim{tidied|3}, ukam{my brother|1} esa{and|3} changni{the dust|2} artdi{wiped|3}. Dadam{my dad|1} gilamlarni{the carpets|1} hovliga{yard-ga|2} olib{taking|3} chiqdi{went out}. Kechqurun{evening|1} uy{the house|1} yaltirab{shining|3} ketdi{became|3}. Charchagan{tired} bo'lsak{if we were|3} ham{even|3} natijadan{the result-dan|2} mamnun{pleased|3} edik{were}.",
    full: "On Saturday my mom announced a big cleaning day. I tidied my room, and my brother wiped the dust. Dad took the carpets out to the yard. In the evening the house was shining. Although we were tired we were happy with the result.",
  },
  {
    level: "B1",
    title: "🎬 Kinoga",
    body: "Kecha{yesterday|1} men{I|1} do'stim{my friend|1} bilan{with} kinoga{cinema-ga|1} bordim{went}. Biz{we|1} kulgili{funny} film{film|1} tanladik{chose}. Chiptalar{the tickets|1} qimmat{expensive} emas{not} edi{were}. Film{film|1} oldidan{before} biz{we|1} popkorn{popcorn|1} sotib{buying|3} oldik{got|3}. Zal{the hall|1} odamlar{people|1} bilan{with} to'la{full} edi{was}. Film{the film|1} shunchalik{so} kulgili{funny} ediki{was that|3} biz{we|1} kulib{laughing|2} yig'lab{crying|2} yubordik{burst out|3}.",
    full: "Yesterday I went to the cinema with my friend. We chose a funny movie. The tickets were not expensive. Before the film we bought popcorn. The hall was full of people. The film was so funny that we laughed until we cried.",
  },
  {
    level: "B1",
    title: "🚕 Shoshilinch taksi",
    body: "Ertalab{morning|1} men{I|1} kech{late} qoldim{was|3}, shuning{that|3} uchun{for|3} taksi{a taxi|1} chaqirdim{called}. Haydovchi{the driver|1} juda{very|1} xushmuomala{friendly|3} ekan{was|3}. Yo'lda{on the way} tirbandlik{traffic jam|2} bor{there} edi{was}, lekin{but|1} u{he|1} qisqa{short} yo'ldan{road-dan|1} olib{taking|3} ketdi{went}. Men{I|1} ishga{work-ga|1} o'z{own|3} vaqtida{time-da|1} yetib{arriving|3} keldim{came}. Men{I|1} unga{to him} choychaqa{a tip|2} berdim{gave} va{and|1} chin{true|3} dildan{heart-dan|2} rahmat{thanks|1} aytdim{said}.",
    full: "In the morning I was late, so I called a taxi. The driver was very friendly. On the way there was a traffic jam, but he took a shortcut. I got to work on time. I gave him a tip and thanked him sincerely.",
  },
  // ---------------- B2 ----------------
  {
    level: "B2",
    title: "💼 Ish suhbati",
    body: "Kecha{yesterday|1} men{I|1} ish{job|1} suhbatiga{interview-ga|2} bordim{went}. Kechasi{at night} mijja{a wink|3} qoqmadim{didn't sleep|3}, chunki{because} juda{very|1} xavotirda{worried|3} edim{was}. Men{I|1} ofisga{office-ga|1} o'n{ten|1} daqiqa{minutes|1} oldin{early} yetib{arriving|3} keldim{came}. Menejer{the manager|1} tajribam{my experience|2} haqida{about} so'radi{asked}. Men{I|1} o'zimni{myself|3} qo'lga{hand-ga|2} olib{taking|3}, aniq{clearly} javob{answer|2} berdim{gave}. Bugun{today|1} ertalab{morning|1} men{I|1} ishga{job-ga|1} qabul{accepted|3} qilinganimni{that I was|3} bildim{found out|3} — ishonolmay{couldn't believe|3} qoldim{I|3}!",
    full: "Yesterday I went to a job interview. At night I didn't sleep a wink, because I was very nervous. I arrived at the office ten minutes early. The manager asked about my experience. I pulled myself together and answered clearly. This morning I found out that I got the job — I couldn't believe it!",
  },
  {
    level: "B2",
    title: "🏠 Yangi uyga ko'chish",
    body: "O'tgan{last|2} oy{month|1} biz{we|1} yangi{new|1} uyga{house-ga|1} ko'chib{moving|3} o'tdik{went|3}. Hamma{all|2} narsani{things|2} qutilarga{boxes-ga|1} joylash{packing|3} bir{one|1} hafta{week|1} vaqt{time|1} oldi{took}. Ko'chish{moving|2} kuni{day|1} yomg'ir{rain|1} quyib{pouring|3} berdi{gave|3}, shuning{that|3} uchun{for|3} mebellar{the furniture|2} ho'l{wet} bo'ldi{got}. Qo'shnilarimiz{our neighbours|2} bizga{to us} qo'l{a hand|2} uzatishdi{lent|3} va{and|1} issiq{hot|2} ovqat{food|1} olib{taking|3} kelishdi{came}. Shunda{then} tushundimki{I realised|3} yangi{new|1} joyda{place-da|1} o'zimni{myself|3} uydagidek{at home|3} his{feel|3} qilaman{I will|3}.",
    full: "Last month we moved to a new house. Packing everything into boxes took a week. On moving day it was pouring with rain, so the furniture got wet. Our neighbours lent us a hand and brought hot food. That's when I realised that I would feel at home in the new place.",
  },
  {
    level: "B2",
    title: "🛍 Chegirma tuzog'i",
    body: "Shanba{Saturday|1} kuni{on|3} do'konda{shop-da|1} katta{big|1} chegirma{sale|2} bo'ldi{was}. Men{I|1} faqat{only} bitta{one|1} ko'ylak{shirt|1} olmoqchi{wanted to buy|3} edim{was|3}. Lekin{but|1} o'zimni{myself|3} tutolmadim{couldn't hold|3} va{and|1} uchta{three|1} sumka{bags|1} bilan{with} chiqdim{left}. Uyga{home-ga|1} kelib{coming} hisoblasam{when I counted|3}, oyligimning{my salary's|2} yarmini{half|2} sarflab{spent|3} qo'yibman{I had|3}. Endi{now|2} oy{month|1} oxirigacha{until the end|3} tejab{saving|3} yashashim{living|3} kerak{must}. Keyingi{next|2} safar{time|1} ro'yxat{a list|2} bilan{with} boraman{I'll go}.",
    full: "On Saturday there was a big sale at the shop. I only wanted to buy one shirt. But I couldn't help myself and left with three bags. When I got home and did the maths, I had spent half my salary. Now I have to save money until the end of the month. Next time I'll go with a list.",
  },
  {
    level: "B2",
    title: "🌙 Uyqusiz tun",
    body: "Kecha{yesterday|1} men{I|1} tun{night|1} yarmida{middle-da|2} uyg'onib{waking up|3} ketdim{went|3}. Tashqarida{outside} bir{a|1} it{dog|1} tinmay{nonstop|3} vovullardi{was barking}. Men{I|1} qayta{again} uxlashga{to sleep} harakat{try|2} qildim{did|3}, lekin{but|1} foydasi{its use|3} bo'lmadi{wasn't|3}. Oxiri{in the end} men{I|1} turib{getting up|3} kitob{a book|1} o'qidim{read}. Ertalab{morning|1} men{I|1} ishga{work-ga|1} zo'rg'a{barely|3} yetib{arriving|3} bordim{went}. Kun{day|1} bo'yi{all|3} men{I|1} qahva{coffee|1} ichib{drinking}, ko'zimni{my eyes|1} ochib{open} turdim{kept|3}.",
    full: "Last night I woke up in the middle of the night. Outside a dog kept barking. I tried to go back to sleep, but it was no use. In the end I got up and read a book. In the morning I barely made it to work. All day I kept my eyes open with coffee.",
  },
  {
    level: "B2",
    title: "🧳 Yo'qolgan chamadon",
    body: "Men{I|1} Istanbulga{Istanbul-ga|1} uchib{flying|3} bordim{went}, lekin{but|1} chamadonim{my suitcase|1} kelmadi{didn't come}. Aeroport{airport|1} xodimi{staff|2} ariza{a form|2} yozishimni{me to write|3} so'radi{asked}. Ikki{two|1} kun{days|1} men{I|1} bitta{one|1} ko'ylakda{shirt-da|1} yurdim{walked}. Uchinchi{third} kuni{day|1} mehmonxonaga{hotel-ga|1} qo'ng'iroq{call|2} qilishdi{they made|3} — chamadon{the suitcase|1} topilibdi{had been found|3}! Shundan{since then|3} beri{ever|3} men{I|1} muhim{important} narsalarni{things|2} qo'l{hand|1} yukimda{luggage-da|2} olib{taking|3} yuraman{I go}.",
    full: "I flew to Istanbul, but my suitcase didn't arrive. The airport staff asked me to fill in a form. For two days I wore the same shirt. On the third day they called the hotel — the suitcase had been found! Since then I keep important things in my hand luggage.",
  },
  {
    level: "B2",
    title: "🔥 Birinchi ovqatim",
    body: "Onam{my mom|1} safarga{trip-ga|1} ketdi{went}, men{I|1} esa{and|3} birinchi{first} marta{time|1} o'zim{myself|3} ovqat{food|1} pishirishga{to cook} jur'at{courage|3} qildim{found|3}. Men{I|1} internetdan{internet-dan|1} oddiy{simple} retsept{recipe|1} topdim{found}. Hamma{every|2} narsa{thing|2} yaxshi{good|1} ketayotgan{going|3} edi{was}, piyozni{the onions|1} kuydirib{burning|3} qo'ymagunimcha{until I|3}. Oshxona{the kitchen|1} tutunga{smoke-ga|2} to'ldi{filled}. Lekin{but|1} men{I|1} ruhimni{my spirit|3} tushirmadim{didn't drop|3} va{and|1} boshidan{the start-dan|2} boshladim{started}. Ikkinchi{second} urinish{try|2} kutganimdan{than I expected|3} ham{even|3} yaxshi{better|1} chiqdi{turned out|3}.",
    full: "My mom went on a trip, and I dared to cook by myself for the first time. I found a simple recipe online. Everything was going well, until I burnt the onions. The kitchen filled with smoke. But I didn't lose heart and started from scratch. The second try turned out better than I expected.",
  },
  // ---------------- C1 ----------------
  {
    level: "C1",
    title: "🎓 Diplom kuni",
    body: "Bugun{today|1} men{I|1} universitetni{university|1} a'lo{excellent|2} baholar{grades|2} bilan{with} tamomladim{graduated|3}. To'rt{four|1} yil{years|1} davomida{during|3} men{I|1} kitoblar{books|1} va{and|1} imtihonlar{exams|1} bilan{with} kurashdim{struggled|3}. Ba'zan{sometimes} hammasini{everything|2} tashlab{dropping|3} ketgim{to leave|3} kelardi{I wanted|3}. Ammo{but|1} ota-onam{my parents|1} doim{always} yonimda{beside me|2} turishdi{stood}. Marosimda{ceremony-da|2} onamning{my mother's|1} ko'zlari{eyes|1} yoshlandi{filled with tears|3}. Shunda{then} mehnatim{my hard work|2} bekorga{for nothing|3} ketmaganini{hadn't gone|3} tushundim{I realised|3}. Endi{now|2} hayotimda{my life-da|2} yangi{new|1} sahifa{page|1} ochilmoqda{is opening|3}.",
    full: "Today I graduated from university with honours. For four years I struggled with books and exams. Sometimes I felt like giving up. But my parents always stood by me. At the ceremony my mother's eyes filled with tears. Then I realised my hard work had paid off. Now a new chapter of my life is beginning.",
  },
  {
    level: "C1",
    title: "🏔 Tog'da adashib",
    body: "O'tgan{last|2} dam{rest|2} olishda{taking-da|3} biz{we|1} do'stlar{friends|1} bilan{with} tog'ga{mountain-ga|1} chiqdik{climbed}. Bizda{we|1} xarita{a map|1} bor{had|2} edi{was|3}, lekin{but|1} yo'lni{the way|1} adashtirib{losing|3} qo'ydik{we did|3}. Quyosh{the sun|1} botayotgan{setting|3} edi{was} va{and|1} vahima{panic|2} bosa{pressing|3} boshladi{started}. Aziz{Aziz|1} sovuqqonligini{his cool|3} yo'qotmadi{didn't lose|3} va{and|1} daryo{river|1} bo'ylab{along} yurishni{walking} taklif{suggestion|3} qildi{made|3}. Bir{one|1} soatdan{hour-dan|1} keyin{after} qishloq{village|1} chiroqlari{lights|1} ko'rindi{appeared|3}. O'sha{that|2} kuni{day|1} men{I|1} tabiatni{nature|1} yengil{lightly} o'ylamaslikni{not to think|3} o'rgandim{learned}.",
    full: "Last weekend we went hiking in the mountains with friends. We had a map, but we lost our way. The sun was setting and panic started to set in. Aziz kept his cool and suggested walking along the river. An hour later we saw the village lights. That day I learned never to take nature lightly.",
  },
  {
    level: "C1",
    title: "📵 Telefonsiz bir hafta",
    body: "Bir{one|1} kuni{day|1} men{I|1} telefonsiz{without a phone|2} bir{one|1} hafta{week|1} yashashga{to live} so'z{word|1} berdim{gave}. Birinchi{first} kuni{day|1} qo'lim{my hand|1} beixtiyor{automatically|3} cho'ntagimga{my pocket-ga|1} cho'zilaverdi{kept reaching|3}. Zerikish{boredom|2} tinkamni{my strength|3} quritdi{drained|3}. Lekin{but|1} uchinchi{third} kundan{day-dan|1} boshlab{starting} men{I|1} vaqtim{my time|1} ko'payganini{had grown|3} sezdim{noticed|3}. Men{I|1} kitob{books|1} o'qidim{read} va{and|1} eski{old} do'stlarimga{my friends-ga|1} xat{letters|1} yozdim{wrote}. Hafta{week|1} oxirida{end-da|2} hayotim{my life|1} ancha{much} sokinlashdi{became calmer|3}.",
    full: "One day I promised to live without my phone for a week. On the first day my hand kept reaching for my pocket. Boredom drove me crazy. But from the third day I noticed I had more time. I read books and wrote to my old friends. By the end of the week my life had become much calmer.",
  },
  {
    level: "C1",
    title: "🎵 Shovqinli qo'shni",
    body: "Qo'shnimiz{our neighbour|2} Karim{Karim|1} aka{brother|2} har{every|2} kecha{night|1} baland{loud} ovozda{voice-da|1} musiqa{music|1} qo'yardi{played}. Avvaliga{at first} indamadim{I said nothing|3}, ammo{but|1} sabr{patience|2} kosam{my cup|2} to'ldi{filled up|3}. Bir{one|1} kuni{day|1} men{I|1} eshigini{his door|1} taqillatdim{knocked|3} va{and|1} gapni{the talk|2} aylantirmasdan{without circling|3} muammoni{the problem|1} aytdim{told}. U{he|1} xijolat{embarrassed|3} bo'ldi{was} va{and|1} uzr{sorry|2} so'radi{asked|3}. Ma'lum{known|3} bo'lishicha{it turned out|3} uning{his|1} qulog'i{ear|1} og'ir{heavy|3} ekan{was|3}. Endi{now|2} biz{we|1} yaxshi{good|1} do'stmiz{friends|1}.",
    full: "Our neighbour Karim played loud music every night. At first I said nothing, but my patience ran out. One day I knocked on his door and told him the problem without beating around the bush. He was embarrassed and apologised. It turned out that he was hard of hearing. Now we are good friends.",
  },
];

const WORD = /([\p{L}\p{N}'ʻ’-]+)\{([^}|]+)(?:\|(\d))?\}/gu;

/** Matndagi gaplar chegarasi: . ! ? dan keyin. */
export function splitSentences(text: string): string[] {
  return text.trim().split(/(?<=[.!?])\s+/).filter(Boolean);
}

function parse(body: string): Segment[] {
  const segs: Segment[] = [];
  let last = 0;
  let i = 0;
  let sentence = 0;
  const plain = (text: string) => {
    segs.push({ text, en: "", rank: 0, s: sentence });
    if (/[.!?]/.test(text)) sentence++;
  };
  for (let m; (m = WORD.exec(body)); i++) {
    if (m.index > last) plain(body.slice(last, m.index));
    const tier = Number(m[3] ?? 2);
    // bir xil darajadagi so'zlar matn bo'ylab aralash tartibda o'tadi
    segs.push({ text: m[1], en: m[2].trim(), rank: tier * 1000 + (Math.imul(i + 1, 2654435761) >>> 0) % 997 + 1, s: sentence });
    last = WORD.lastIndex;
  }
  if (last < body.length) plain(body.slice(last));
  return normalizeSegments(segs);
}

export const OFFLINE_COUNT = RAW.length;

export function offlineStory(index: number): Story | null {
  const raw = RAW[index];
  if (!raw) return null;
  return {
    id: `o${index}`, level: raw.level, title: raw.title, base: "uz", target: "en",
    segments: parse(raw.body), full: raw.full, sentences: splitSentences(raw.full),
  };
}

/**
 * Tasodifiy hikoya tanlaydi: avval o'sha darajadan, `exclude` dagilarni takrorlamasdan.
 * Hammasi o'qilgan bo'lsa — qo'shni darajalardan ham oladi.
 */
export function randomOfflineStory(level: Level, exclude: Set<string> = new Set()): Story {
  const li = LEVELS.indexOf(level);
  const near = (i: number) => Math.abs(LEVELS.indexOf(RAW[i].level) - li);
  const all = RAW.map((_, i) => i);
  const pools = [
    all.filter((i) => near(i) === 0 && !exclude.has(`o${i}`)),
    all.filter((i) => near(i) === 1 && !exclude.has(`o${i}`)),
    all.filter((i) => near(i) === 0),
  ];
  const pool = pools.find((p) => p.length > 0) ?? all;
  const index = pool[Math.floor(Math.random() * pool.length)];
  return offlineStory(index)!;
}
