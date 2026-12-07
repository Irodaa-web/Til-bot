/**
 * Tayyor (oflayn) hikoyalardagi so'z juftliklarining lug'at shakli — qo'lda tekshirilgan jadval.
 * Har qator: "hikoyadagi so'z|tarjimasi" yoki "hikoyadagi so'z|tarjimasi > lug'at shakli|tarjimasi".
 * Jadvalda yo'q juftliklar (ibora bo'lagi, yordamchi so'z: "sotib|buying", "bor|there is") mashqqa olinmaydi.
 */
const RAW = `
bugun|today
ertalab|morning
yettida|seven > yetti|seven
uyg'ondim|woke up > uyg'onmoq|wake up
quyosh|the sun > quyosh|sun
derazadan|window > deraza|window
choy|tea
ichdim|drank > ichmoq|drink
non|bread
yedim|ate > yemoq|eat
keyin|then
sumkamni|my bag > sumka|bag
oldim|took > olmoq|take
maktabga|school > maktab|school
yo'l|way
do'stim|my friend > do'st|friend
uchrashdim|met > uchrashmoq|meet
xursand|happy
shanba|saturday > shanba|Saturday
onam|my mom > ona|mother
bozorga|market > bozor|market
olma|apples > olma|apple
pomidor|tomatoes > pomidor|tomato
sotuvchi|the seller > sotuvchi|seller
katta|big
qovun|melon
ko'rsatdi|showed > ko'rsatmoq|show
shirin|sweet
uyga|home > uy|home
qaytganimizda|when we came back > qaytmoq|come back
dadam|my dad > dada|dad
kechki|evening
ovqat|food
mushugim|cat > mushuk|cat
ismi|name > ism|name
oq|white
kichkina|small
sut|milk
ichishni|drinking > ichmoq|drink
yaxshi|good
ko'radi|sees > ko'rmoq|see
kunduzi|in the daytime
deraza|window
uxlaydi|sleeps > uxlamoq|sleep
kechqurun|in the evening
o'ynaydi|plays > o'ynamoq|play
ko'raman|see > ko'rmoq|see
har|every
kuni|day > kun|day
nonushta|breakfast
stol|table
sariyog'|butter
tuxum|eggs > tuxum|egg
issiq|hot
quyadi|pours > quymoq|pour
ukam|my brother > uka|brother
ichadi|drinks > ichmoq|drink
birga|together
ovqatlanamiz|eat > ovqatlanmoq|eat
kulamiz|laugh > kulmoq|laugh
kunning|of the day > kun|day
eng|most
vaqti|time > vaqt|time
maktabim|school > maktab|school
uyimizga|our house > uy|house
yaqin|near
sinfimiz|class > sinf|class
yorug'|bright
bir|one
partada|desk > parta|desk
o'tiraman|sit > o'tirmoq|sit
o'qituvchimiz|our teacher > o'qituvchi|teacher
mehribon|kind
kitob|books > kitob|book
o'qiymiz|read > o'qimoq|read
rasm|pictures > rasm|picture
chizamiz|draw > chizmoq|draw
tanaffusda|at break time > tanaffus|break
hovlida|yard > hovli|yard
yuguramiz|run > yugurmoq|run
yomg'ir|rain
yog'yapti|is falling > yog'moq|fall
osmon|the sky > osmon|sky
kulrang|grey
soyabonimni|my umbrella > soyabon|umbrella
tashqariga|outside > tashqari|outside
ko'chada|street > ko'cha|street
suv|water
ko'p|a lot > ko'p|many
oyoq|foot
kiyimim|wear > kiyim|clothes
ho'l|wet
qaytib|coming back > qaytmoq|come back
endi|now
xursandman|am happy > xursand|happy
kecha|yesterday
kechqurun|evening
do'stlarim|my friends > do'st|friend
futbol|football
o'ynadim|played > o'ynamoq|play
havo|the weather > havo|weather
biroz|a bit
sovuq|cold
tez|fast
yugurdik|ran > yugurmoq|run
ikkita|two > ikki|two
gol|goals > gol|goal
jamoa|team
g'alaba|victory
qozondi|won > qozonmoq|win
o'yindan|the game > o'yin|game
ichdik|drank > ichmoq|drink
charchab|tired > charchamoq|get tired
qaytdik|returned > qaytmoq|return
telefonim|my phone > telefon|phone
buzilib|broken > buzilmoq|break
xafa|sad
akam|my brother > aka|brother
yordam|help
berdi|gave > bermoq|give
ustaga|repairman > usta|repairman
usta|the repairman > usta|repairman
yarim|half
soatda|hour > soat|hour
tuzatdi|fixed > tuzatmoq|fix
yana|again
ishlayapti|is working > ishlamoq|work
musiqa|music
tinglayapman|am listening > tinglamoq|listen
avtobusda|bus > avtobus|bus
ishga|work > ish|work
avtobus|the bus > avtobus|bus
gavjum|crowded
turdim|stood > turmoq|stand
keksa|old
ayol|woman
kirdi|came in > kirmoq|come in
joyimni|my seat > joy|seat
berdim|gave > bermoq|give
rahmat|thank you
dedi|said > demoq|say
kayfiyatim|my mood > kayfiyat|mood
singlimning|my sister's > singil|sister
tort|cake
ko'p|many
mehmonlar|guests > mehmon|guest
hamma|everyone
sovg'a|presents > sovg'a|present
chiroyli|beautiful
kitob|book
sovg'a|present
qo'shiq|songs > qo'shiq|song
raqsga|dance > raqs|dance
singlim|my sister > singil|sister
baxtli|happy
boshim|my head > bosh|head
og'ridi|hurt > og'rimoq|hurt
isitmam|my fever > isitma|fever
shifokorga|doctor > shifokor|doctor
shifokor|the doctor > shifokor|doctor
tekshirdi|checked > tekshirmoq|check
dori|medicine
yozib|writing > yozmoq|write
ko'p|a lot of > ko'p|many
iching|drink > ichmoq|drink
yakshanba|sunday > yakshanba|Sunday
osh|plov
pishirdi|cooked > pishirmoq|cook
bozordan|market > bozor|market
go'sht|meat
sabzi|carrots > sabzi|carrot
guruch|rice
piyoz|onions > piyoz|onion
to'g'rashda|cutting > to'g'ramoq|cut
osh|the plov > osh|plov
ikki|two
tayyor|ready
butun|whole
oila|the family > oila|family
o'tirdi|sat > o'tirmoq|sit
mazali|delicious
kutubxonaga|library > kutubxona|library
yerda|place > yer|place
jim|quiet
qiziqarli|interesting
tanladim|chose > tanlamoq|choose
kitob|the book > kitob|book
sarguzasht|adventure
haqida|about
soat|hours > soat|hour
o'qidim|read > o'qimoq|read
kitobni|the book > kitob|book
yozda|summer > yoz|summer
yangi|new
velosiped|bike
qizil|red
birinchi|first
yiqildim|fell > yiqilmoq|fall
yig'lamadim|didn't cry > yig'lamoq|cry
mashq|practice
haftadan|week > hafta|week
haydadim|rode > haydamoq|ride
juma|friday > juma|Friday
choyxonada|teahouse > choyxona|teahouse
buyurtma|order
somsa|samsa
yedik|ate > yemoq|eat
ishi|his job > ish|job
gapirdi|talked > gapirmoq|talk
charchagan|tired
ishidan|his work > ish|work
mamnun|pleased
suhbatlashdik|chatted > suhbatlashmoq|chat
kuldik|laughed > kulmoq|laugh
yengil|light
birdan|suddenly
uy|home
vazifamni|my task > vazifa|task
tugatmagan|hadn't finished > tugatmoq|finish
avval|at first
asabiylashdim|got nervous > asabiylashmoq|get nervous
kitob|a book > kitob|book
ma'lum|known
o'qish|reading
oila|family
o'yini|game > o'yin|game
o'ynadik|played > o'ynamoq|play
sog'lom|healthy
qaror|decision
zalga|gym > zal|gym
yozildim|signed up > yozilmoq|sign up
murabbiy|the coach > murabbiy|coach
oddiy|simple
mashqlar|exercises > mashq|exercise
tanam|my body > tana|body
og'rib|aching > og'rimoq|ache
oydan|month > oy|month
ancha|much
baquvvat|stronger > baquvvat|strong
boshladim|started > boshlamoq|start
o'tgan|last
marta|time
samolyotda|plane > samolyot|plane
uchdim|flew > uchmoq|fly
aeroportda|airport > aeroport|airport
hayajonlandim|got excited > hayajonlanmoq|get excited
samolyot|the plane > samolyot|plane
havoga|air > havo|air
ko'tarilganda|when it rose > ko'tarilmoq|rise
qulog'im|my ears > quloq|ear
bulutlarni|the clouds > bulut|cloud
ko'rdim|saw > ko'rmoq|see
paxtaga|cotton > paxta|cotton
o'xshardi|looked like > o'xshamoq|look like
uch|three
soatdan|hour > soat|hour
muvaffaqiyatli|successfully
qo'ndik|landed > qo'nmoq|land
kichkina|little
kuchukcha|puppy
yolg'iz|alone
qaltirardi|was shaking > qaltiramoq|shake
e'lon|announcement
yozdim|wrote > yozmoq|write
qizcha|little girl
onasi|her mother > ona|mother
qo'ng'iroq|call
kuchukcha|the puppy > kuchukcha|puppy
qizcha|the girl > qizcha|little girl
yig'lab|crying > yig'lamoq|cry
tozalash|cleaning
xonamni|my room > xona|room
yig'ishtirdim|tidied > yig'ishtirmoq|tidy up
changni|the dust > chang|dust
artdi|wiped > artmoq|wipe
gilamlarni|the carpets > gilam|carpet
hovliga|yard > hovli|yard
uy|the house > uy|house
yaltirab|shining > yaltiramoq|shine
natijadan|the result > natija|result
kinoga|cinema > kino|cinema
kulgili|funny
tanladik|chose > tanlamoq|choose
chiptalar|the tickets > chipta|ticket
qimmat|expensive
popkorn|popcorn
zal|the hall > zal|hall
odamlar|people > odam|person
to'la|full
kulib|laughing > kulmoq|laugh
kech|late
taksi|a taxi > taksi|taxi
chaqirdim|called > chaqirmoq|call
haydovchi|the driver > haydovchi|driver
xushmuomala|friendly
tirbandlik|traffic jam
qisqa|short
yo'ldan|road > yo'l|road
o'z|own
choychaqa|a tip > choychaqa|tip
rahmat|thanks > rahmat|thank you
aytdim|said > aytmoq|say
ish|job
kechasi|at night
chunki|because
ofisga|office > ofis|office
o'n|ten
daqiqa|minutes > daqiqa|minute
menejer|the manager > menejer|manager
tajribam|my experience > tajriba|experience
so'radi|asked > so'ramoq|ask
aniq|clearly
javob|answer
ishga|job > ish|job
ishonolmay|couldn't believe > ishonmoq|believe
oy|month
uyga|house > uy|house
ko'chib|moving > ko'chmoq|move
narsani|things > narsa|thing
qutilarga|boxes > quti|box
joylash|packing > joylamoq|pack
hafta|week
vaqt|time
oldi|took > olmoq|take
ko'chish|moving
mebellar|the furniture > mebel|furniture
qo'shnilarimiz|our neighbours > qo'shni|neighbour
qo'l|a hand > qo'l|hand
shunda|then
tushundimki|i realised > tushunmoq|understand
joyda|place > joy|place
do'konda|shop > do'kon|shop
chegirma|sale
faqat|only
bitta|one > bir|one
ko'ylak|shirt
tutolmadim|couldn't hold > tutmoq|hold
uchta|three > uch|three
sumka|bags > sumka|bag
kelib|coming > kelmoq|come
hisoblasam|when i counted > hisoblamoq|count
oyligimning|my salary's > oylik|salary
yarmini|half > yarim|half
sarflab|spent > sarflamoq|spend
tejab|saving > tejamoq|save
yashashim|living > yashamoq|live
kerak|must
keyingi|next
ro'yxat|a list > ro'yxat|list
boraman|i'll go > bormoq|go
tun|night
uyg'onib|waking up > uyg'onmoq|wake up
tashqarida|outside > tashqari|outside
tinmay|nonstop
vovullardi|was barking > vovullamoq|bark
qayta|again
uxlashga|to sleep > uxlamoq|sleep
turib|getting up > turmoq|get up
zo'rg'a|barely
kun|day
qahva|coffee
ichib|drinking > ichmoq|drink
ko'zimni|my eyes > ko'z|eye
ochib|open > ochmoq|open
uchib|flying > uchmoq|fly
chamadonim|my suitcase > chamadon|suitcase
kelmadi|didn't come > kelmoq|come
aeroport|airport
xodimi|staff > xodim|staff
ariza|a form > ariza|form
yozishimni|me to write > yozmoq|write
kun|days > kun|day
ko'ylakda|shirt > ko'ylak|shirt
yurdim|walked > yurmoq|walk
uchinchi|third
mehmonxonaga|hotel > mehmonxona|hotel
chamadon|the suitcase > chamadon|suitcase
muhim|important
narsalarni|things > narsa|thing
qo'l|hand
yukimda|luggage > yuk|luggage
safarga|trip > safar|trip
pishirishga|to cook > pishirmoq|cook
jur'at|courage
retsept|recipe
topdim|found > topmoq|find
narsa|thing
piyozni|the onions > piyoz|onion
kuydirib|burning > kuydirmoq|burn
oshxona|the kitchen > oshxona|kitchen
tutunga|smoke > tutun|smoke
ruhimni|my spirit > ruh|spirit
ikkinchi|second
urinish|try > urinish|attempt
kutganimdan|than i expected > kutmoq|expect
universitetni|university > universitet|university
a'lo|excellent
baholar|grades > baho|grade
tamomladim|graduated > tamomlamoq|finish
to'rt|four
yil|years > yil|year
davomida|during
kitoblar|books > kitob|book
imtihonlar|exams > imtihon|exam
kurashdim|struggled > kurashmoq|struggle
ba'zan|sometimes
ota-onam|my parents > ota-ona|parents
doim|always
turishdi|stood > turmoq|stand
marosimda|ceremony > marosim|ceremony
onamning|my mother's > ona|mother
ko'zlari|eyes > ko'z|eye
mehnatim|my hard work > mehnat|hard work
tushundim|i realised > tushunmoq|understand
hayotimda|my life > hayot|life
sahifa|page
ochilmoqda|is opening > ochilmoq|open
do'stlar|friends > do'st|friend
tog'ga|mountain > tog'|mountain
chiqdik|climbed > chiqmoq|climb
xarita|a map > xarita|map
yo'lni|the way > yo'l|way
adashtirib|losing > adashtirmoq|lose
botayotgan|setting > botmoq|set
vahima|panic
boshladi|started > boshlamoq|start
yo'qotmadi|didn't lose > yo'qotmoq|lose
daryo|river
bo'ylab|along
yurishni|walking > yurmoq|walk
taklif|suggestion
qishloq|village
chiroqlari|lights > chiroq|light
ko'rindi|appeared > ko'rinmoq|appear
tabiatni|nature > tabiat|nature
o'ylamaslikni|not to think > o'ylamoq|think
o'rgandim|learned > o'rganmoq|learn
yashashga|to live > yashamoq|live
so'z|word
qo'lim|my hand > qo'l|hand
cho'ntagimga|my pocket > cho'ntak|pocket
zerikish|boredom
kundan|day > kun|day
vaqtim|my time > vaqt|time
sezdim|noticed > sezmoq|notice
eski|old
do'stlarimga|my friends > do'st|friend
xat|letters > xat|letter
oxirida|end > oxir|end
hayotim|my life > hayot|life
qo'shnimiz|our neighbour > qo'shni|neighbour
aka|brother
baland|loud
ovozda|voice > ovoz|voice
avvaliga|at first
sabr|patience
eshigini|his door > eshik|door
taqillatdim|knocked > taqillatmoq|knock
muammoni|the problem > muammo|problem
aytdim|told > aytmoq|tell
uzr|sorry
qulog'i|ear > quloq|ear
og'ir|heavy
do'stmiz|friends > do'st|friend
`;

export const UZ_EN_BASE: ReadonlyMap<string, { src: string; tr: string }> = new Map(
  RAW.trim().split("\n").map((line) => {
    const [from, to = from] = line.split(" > ");
    const [src, tr] = to.split("|");
    return [from, { src, tr }] as const;
  }),
);
