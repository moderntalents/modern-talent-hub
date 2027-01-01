// Kiswahili, Gredi ya 4 hadi 9. Muundo wa mistari umeelezwa katika parse.ts.

export const KISWAHILI = String.raw`
@ Kiswahili | G4
# Sarufi > Aina za maneno > Nomino na vitenzi
- Kutambua nomino na vitenzi katika sentensi
M e | Neno lipi ni nomino? "Mtoto anacheza vizuri." | Mtoto | anacheza | vizuri | Hakuna | Nomino ni jina la mtu, mnyama, mahali au kitu. "Mtoto" ni jina la mtu.
M e | Neno lipi ni kitenzi? "Baba analima shamba kubwa." | analima | Baba | shamba | kubwa | Kitenzi huonyesha tendo linalofanyika. Hapa tendo ni kulima.
T e | "Nairobi" ni nomino ya kawaida. | false | "Nairobi" ni nomino ya pekee. Nomino ya pekee hutaja jina maalumu la mtu au mahali, na huanza kwa herufi kubwa.
S i | Andika nomino na kitenzi katika sentensi hii: "Paka amelala." | Nomino ni paka :: paka, @nomino ;; Kitenzi ni amelala :: amelala, lala, kulala, @kitenzi, @* | Nomino ni "paka" na kitenzi ni "amelala". | Paka ni jina la mnyama. Amelala huonyesha tendo.
# Sarufi > Umoja na wingi > Umoja na wingi
- Kubadilisha maneno na sentensi kutoka umoja hadi wingi
M e | Wingi wa "kitabu" ni upi? | vitabu | mavitabu | kitabu | watabu | Nomino zinazoanza kwa ki- hubadilika kuwa vi- katika wingi.
F e | Andika wingi: Mtoto analala. ____ wanalala. | Watoto | Nomino za watu zinazoanza kwa m- hubadilika kuwa wa- katika wingi: mtoto, watoto.
F i | Andika wingi wa neno "jicho": ____. | macho | "Jicho" huwa "macho" katika wingi. | Kuandika "majicho".
M i | Wingi wa sentensi "Mti huu ni mrefu" ni upi? | Miti hii ni mirefu. | Miti huu ni mrefu. | Mti hii ni mirefu. | Miti hizi ni warefu. | Mti huwa miti, huu huwa hii, na mrefu huwa mirefu. | Kubadilisha nomino pekee na kuacha maneno mengine.
# Msamiati > Msamiati wa mazingira > Familia na nyumbani
- Kutumia msamiati wa familia na vifaa vya nyumbani
M e | Dada wa mama yako unamwitaje? | Mama mdogo au mama mkubwa | Shangazi | Bibi | Binamu | Dada wa mama ni mama mdogo au mama mkubwa. Shangazi ni dada wa baba.
F e | Kaka wa mama yako ni ____ wako. | mjomba ; mjomba wangu | Mjomba ni kaka wa mama.
M i | Kifaa kipi hutumika kusongea ugali? | Mwiko | Kisu | Ungo | Kinu | Mwiko hutumika kusonga ugali. Ungo hutumika kupepeta, na kinu hutumika kutwangia.
T i | Mtoto wa shangazi yako ni binamu yako. | true | Binamu ni mtoto wa shangazi au wa mjomba.

@ Kiswahili | G5
# Sarufi > Aina za maneno > Vivumishi
- Kutambua na kutumia vivumishi
M e | Neno lipi ni kivumishi? "Msichana mrefu amefika." | mrefu | Msichana | amefika | Hakuna | Kivumishi huelezea zaidi kuhusu nomino. "Mrefu" humwelezea msichana.
F e | Kamilisha kwa umbo sahihi la "zuri": Kitabu ____. | kizuri | Kitabu huchukua ki-, kwa hivyo kivumishi huwa kizuri.
M i | Chagua sentensi sahihi. | Viatu vyangu ni vipya. | Viatu zangu ni mpya. | Viatu yangu ni kipya. | Viatu wangu ni wapya. | Viatu ni wingi wa kiatu, na huchukua vy- na vi-: vyangu, vipya.
S i | Tumia kivumishi "-dogo" na nomino "mtoto" katika umoja na wingi. | Umoja: mtoto mdogo :: mtoto mdogo, @umoja ;; Wingi: watoto wadogo :: watoto wadogo, @wingi, @* | Mtoto mdogo; watoto wadogo. | Kivumishi hufuata nomino: m- katika umoja na wa- katika wingi.
# Sarufi > Nyakati > Nyakati na hali
- Kutumia wakati uliopo, uliopita na ujao
M e | Sentensi ipi iko katika wakati ujao? | Nitasoma kesho. | Ninasoma sasa. | Nilisoma jana. | Nimesoma tayari. | Kiambishi -ta- huonyesha wakati ujao.
F e | Kamilisha kwa wakati uliopita: Jana sisi ____ mpira. (cheza) | tulicheza | Kiambishi -li- huonyesha wakati uliopita: tu-li-cheza.
M i | Kiambishi "-na-" katika "Anapika" huonyesha wakati gani? | Wakati uliopo | Wakati uliopita | Wakati ujao | Hali ya masharti | -na- huonyesha tendo linaloendelea sasa.
F a | Kanusha: "Nitakula." ____ | Sitakula | Katika wakati ujao, "ni-" hubadilika kuwa "si-" na "-ta-" hubaki: sitakula. | Kuandika "Hanitakula".
# Msamiati > Methali na vitendawili > Methali
- Kukamilisha na kueleza methali
M e | Kamilisha methali: Haraka haraka | haina baraka. | huleta heri. | ndiyo mwendo. | ni ya leo. | Methali hii hutufundisha kufanya mambo kwa utulivu.
F e | Kamilisha methali: Asiyesikia la mkuu huvunjika ____. | guu ; mguu | Methali hii hutuonya kwamba anayepuuza ushauri wa wakubwa hupata taabu.
M i | Methali "Umoja ni nguvu, utengano ni udhaifu" hutufundisha nini? | Kushirikiana | Kufanya haraka | Kuweka akiba | Kulala mapema | Watu wakishirikiana hufanikiwa zaidi kuliko mmoja mmoja.
S a | Eleza maana ya methali "Akiba haiozi". | Kuweka au kuhifadhi kitu :: weka*, *weka, *weke, *hifadhi, *tunza, *tunze, !*siweke, !*sihifadhi, !*situnze, !si vizuri&!*toweka, !sio vizuri, !si lazima ;; Husaidia siku za baadaye :: baadaye, mbele, kesho, usoni, siku*, *saidia, *saidie, *kufaa, *tufaa, shida, dharura, matatizo, *hitaji | Ni vizuri kuweka akiba kwa sababu itakusaidia siku za baadaye. | Methali hii hutuhimiza tuhifadhi mali au pesa kwa matumizi ya baadaye.

@ Kiswahili | G6
# Sarufi > Aina za maneno > Vielezi na viunganishi
- Kutambua na kutumia vielezi na viunganishi
M e | Neno lipi ni kielezi? "Juma anakimbia haraka." | haraka | Juma | anakimbia | Hakuna | Kielezi hueleza jinsi tendo linavyofanyika. "Haraka" hueleza jinsi Juma anavyokimbia.
M e | Chagua kiunganishi sahihi: Nilitaka kucheza ____ mvua ilinyesha. | lakini | kwa sababu | au | ili | "Lakini" huunganisha mawazo mawili yanayopingana.
F i | Kamilisha kwa kiunganishi: Hakuja shuleni kwa ____ alikuwa mgonjwa. | sababu ; maana | "Kwa sababu" hutoa chanzo cha jambo.
T i | Katika "Alifika jana jioni", maneno "jana jioni" ni kielezi cha wakati. | true | Hueleza ni lini tendo lilifanyika.
# Sarufi > Ngeli > Ngeli za nomino
- Kutumia upatanisho wa kisarufi katika ngeli
M e | Nomino "kikombe" iko katika ngeli gani? | KI-VI | A-WA | LI-YA | U-I | Kikombe kimevunjika; vikombe vimevunjika. Viambishi ni ki- na vi-.
M i | Chagua sentensi sahihi. | Embe limeiva. | Embe umeiva. | Embe kimeiva. | Embe ameiva. | Embe liko katika ngeli ya LI-YA: embe limeiva, maembe yameiva.
F i | Kamilisha: Miti mingi ____anguka. (hali timilifu) | ime ; imeanguka | Miti iko katika ngeli ya U-I. Wingi huchukua i-: imeanguka.
S a | Andika sentensi hii katika wingi: "Ukuta umeanguka." Taja pia ngeli ya "ukuta". | Kuta zimeanguka :: kuta zimeanguka ;; Ngeli ni U-ZI :: u-zi, u zi, uzi, u/zi, u na zi | Kuta zimeanguka. Ngeli ni U-ZI. | Nomino za U-ZI huchukua u- katika umoja na zi- katika wingi.
# Kuandika > Uandishi wa barua > Barua ya kirafiki
- Kutambua sehemu za barua ya kirafiki na kuiandika
M e | Maamkizi yapi yanafaa katika barua kwa rafiki yako Rehema? | Kwa mpendwa Rehema, | Kwa Bwana au Bibi, | Kwa Mwalimu Mkuu, | Kwa yeyote anayehusika, | Barua ya kirafiki humtaja rafiki kwa jina na kwa upendo.
T e | Barua ya kirafiki huwa na anwani mbili. | false | Barua ya kirafiki huwa na anwani moja, ya mwandishi. Barua rasmi ndiyo huwa na anwani mbili.
F i | Sehemu ya barua inayobeba ujumbe wenyewe huitwa ____ wa barua. | mwili | Mwili wa barua ndio wenye habari unayotaka kumweleza msomaji.
L a | Mwandikie rafiki yako barua fupi ukimwalika kwenye sherehe ya siku yako ya kuzaliwa. Taja maamkizi, siku, mahali, jambo moja litakalofanyika na hitimisho. | Maamkizi :: mpendwa, hujambo, habari, salamu, hali gani, shikamoo, mambo ;; Siku au tarehe :: jumamosi, jumapili, jumatatu, jumanne, jumatano, alhamisi, ijumaa, tarehe, kesho ;; Mahali :: nyumbani, kwetu, ukumbi*, shuleni, hoteli*, uwanja*, mkahawa*, kanisa* ;; Jambo litakalofanyika :: keki, *kula, *cheza, nyimbo, *imba, michezo, chakula, ngoma, muziki, densi ;; Hitimisho :: rafiki yako, wako, akupendaye, kwaheri | Kwa mpendwa Amani, hujambo? Ninakualika kwenye sherehe ya siku yangu ya kuzaliwa Jumamosi, tarehe tano, nyumbani kwetu. Tutakula keki na kuimba nyimbo. Tafadhali usikose. Ni mimi rafiki yako, Neema. | Mwaliko mzuri hutaja nini, lini na wapi, kwa lugha ya kirafiki.

@ Kiswahili | G7
# Sarufi > Vitenzi > Mnyambuliko wa vitenzi
- Kunyambua vitenzi katika kauli mbalimbali
M e | Kauli ya kutendwa ya "piga" ni ipi? | pigwa | pigia | pigana | pigisha | Kauli ya kutendwa huchukua -w-: piga, pigwa.
F i | Andika kauli ya kutendeana ya "andika": ____. | andikiana | Kutendeana huonyesha watu wakifanyiana tendo: andikia, andikiana.
M i | "Mama alimpikia mgeni chai." Kitenzi "alimpikia" kiko katika kauli gani? | Kutendea | Kutendwa | Kutendana | Kutendesha | Mama alipika kwa ajili ya mgeni. Kauli ya kutendea huonyesha tendo linalofanywa kwa niaba ya mtu.
S a | Tunga sentensi mbili, moja kwa "soma" katika kauli ya kutendwa na nyingine katika kauli ya kutendesha. | Hutumia soma katika kutendwa, -somwa :: *somwa, @kutendwa ;; Hutumia soma katika kutendesha, -somesha :: *somesha, @kutendesha, @* | Kitabu kilisomwa na wanafunzi. Mwalimu aliwasomesha wanafunzi. | Kutendwa huchukua -w-, na kutendesha huchukua -sh- kuonyesha kumfanya mtu atende.
# Fasihi > Fasihi simulizi > Nyimbo, methali na semi
- Kueleza tanzu za fasihi simulizi
M e | Fasihi simulizi huwasilishwa kwa njia gani hasa? | Kwa mdomo | Kwa maandishi | Kwa barua pepe | Kwa magazeti | Fasihi simulizi husimuliwa au kuimbwa. Fasihi andishi ndiyo huandikwa.
M i | Nyimbo za kumbembeleza mtoto alale huitwaje? | Bembelezi | Nyimbo za kazi | Nyimbo za harusi | Nyimbo za vita | Bembelezi huimbwa kwa sauti ya upole ili mtoto alale.
F i | Nahau "piga moyo konde" humaanisha kujipa ____. | moyo ; ujasiri | Nahau hii humaanisha kujipa moyo au ujasiri wakati wa shida.
T i | Methali huwa na maana ya nje na maana ya ndani. | true | Maana ya nje ni ya maneno yenyewe. Maana ya ndani ni funzo linalokusudiwa.
# Kusoma > Ufahamu > Ufahamu: Bustani ya shule
- Kujibu maswali kutokana na kifungu
M e | Soma: "Wanafunzi wa Shule ya Tumaini walipanda mboga nyuma ya madarasa. Kila asubuhi walizimwagilia maji. Baada ya miezi miwili waliuza sukuma wiki na kununua vitabu vya maktaba." Mboga zilipandwa wapi? | Nyuma ya madarasa | Sokoni | Kando ya mto | Ndani ya maktaba | Kifungu kinasema "walipanda mboga nyuma ya madarasa".
M i | Soma: "Wanafunzi wa Shule ya Tumaini walipanda mboga nyuma ya madarasa. Kila asubuhi walizimwagilia maji. Baada ya miezi miwili waliuza sukuma wiki na kununua vitabu vya maktaba." Pesa zilitumika kufanya nini? | Kununua vitabu | Kujenga madarasa | Kununua mbegu | Kulipa walimu | Kifungu kinasema waliuza mboga na "kununua vitabu vya maktaba".
F i | Soma: "Kila asubuhi walizimwagilia mboga maji. Baada ya miezi miwili waliuza sukuma wiki." Mboga zilikuwa tayari baada ya miezi ____. | miwili ; 2 ; mbili | Kifungu kinasema "baada ya miezi miwili".
S a | Soma: "Wanafunzi walipanda mboga. Kila asubuhi walizimwagilia maji. Baada ya miezi miwili waliuza sukuma wiki na kununua vitabu vya maktaba." Taja sifa moja ya wanafunzi hawa na utoe ushahidi. | Sifa kama bidii au ushirikiano :: bidii, *jituma, ushirikiano, *shirikiana, *kakamavu, wachapakazi, wachapa kazi, uwajibikaji, wawajibikaji, *wajibika, *penda, uvumilivu, wavumilivu, hodari, werevu, nidhamu, umoja, !hawana, !hawakuwa, !wavivu&!si&!sio&!siyo ;; Ushahidi kutoka kifunguni :: *mwagilia, *uza, *panda, *nunua, *fanya kazi, kila asubuhi, kila siku, !hawakufanya, !hawakupanda, !hawakumwagilia, !hawakuzimwagilia, !hawakuuza | Wanafunzi wana bidii, kwa sababu walizimwagilia mboga maji kila asubuhi. | Taja sifa, kisha uonyeshe walichofanya kinachothibitisha sifa hiyo.

@ Kiswahili | G8
# Sarufi > Sentensi > Aina za sentensi
- Kutofautisha sentensi sahili, ambatano na changamano
M e | Sentensi ipi ni sahili? | Mtoto analia. | Mtoto analia na mama anapika. | Mtoto aliyeanguka analia. | Mtoto analia lakini mama hayupo. | Sentensi sahili huwa na kitenzi kikuu kimoja na wazo moja.
M i | "Baba analima na mama anapanda." Hii ni sentensi ya aina gani? | Ambatano | Sahili | Changamano | Ya amri | Sentensi mbili sahili zimeunganishwa kwa kiunganishi "na".
F i | "Mwanafunzi aliyefaulu amefurahi" ni sentensi ____, kwa sababu ina kishazi tegemezi. | changamano | "Aliyefaulu" ni kishazi tegemezi kinachotegemea kishazi huru.
S a | Unganisha sentensi hizi kuwa changamano: "Mgeni alifika jana. Mgeni ni daktari." | Hutumia kirejeshi, mgeni aliyefika au ambaye :: aliyefika, aliyewasili, aliyekuja, ambaye ;; Huhifadhi wazo la daktari :: daktari | Mgeni aliyefika jana ni daktari. | Kirejeshi -ye- huunganisha mawazo mawili kuhusu nomino moja.
# Sarufi > Usemi > Usemi halisi na usemi wa taarifa
- Kubadilisha usemi halisi kuwa usemi wa taarifa
M e | Alama zipi hutumika katika usemi halisi? | Alama za kunukuu | Mabano | Nukta mkato pekee | Kistari kifupi | Maneno halisi ya msemaji huwekwa ndani ya alama za kunukuu.
M i | Badilisha: "Nitakuja kesho," Asha alisema. | Asha alisema kwamba angekuja siku iliyofuata. | Asha alisema kwamba nitakuja kesho. | Asha alisema kwamba alikuja jana. | Asha alisema njoo kesho. | "Nita-" hubadilika kuwa "ange-", na "kesho" huwa "siku iliyofuata".
F i | Katika usemi wa taarifa, neno "leo" hubadilika kuwa "siku ____". | hiyo ; ile | Maneno ya wakati hubadilika: leo huwa siku hiyo, na kesho huwa siku iliyofuata.
T i | Usemi wa taarifa huhitaji alama za kunukuu. | false | Usemi wa taarifa huripoti yaliyosemwa bila kunukuu maneno halisi.
# Fasihi > Ushairi > Ushairi
- Kutambua sehemu za shairi
M e | Mstari mmoja wa shairi huitwaje? | Mshororo | Ubeti | Vina | Kibwagizo | Mishororo kadhaa hufanya ubeti mmoja.
F e | Shairi lenye mishororo minne katika kila ubeti huitwa ____. | tarbia ; tarbiya ; unne | Tathlitha huwa na mishororo mitatu, tarbia minne, na takhmisa mitano.
M i | Silabi zinazofanana mwishoni mwa vipande vya mishororo huitwaje? | Vina | Mizani | Beti | Utao | Vina ni silabi za mwisho zinazofanana. Mizani ni idadi ya silabi katika mshororo. | Kuchanganya vina na mizani.
S a | Eleza tofauti kati ya mizani na vina. | Mizani ni idadi ya silabi :: idadi, hesabu, jumla, ngapi, *hesabiwa, @mizani ;; Vina ni silabi zinazofanana mwishoni :: *fanana, mfanano, *lingana, *landana, sawa, sauti moja, @vina | Mizani ni idadi ya silabi katika mshororo, na vina ni silabi zinazofanana mwishoni mwa vipande. | Mizani huhesabiwa, lakini vina husikika kwa kufanana kwa sauti.

@ Kiswahili | G9
# Sarufi > Vitenzi > Ukanushaji
- Kukanusha sentensi katika nyakati mbalimbali
M e | Kanusha: "Ninasoma kitabu." | Sisomi kitabu. | Sinasoma kitabu. | Hanisomi kitabu. | Sikusoma kitabu. | Katika wakati uliopo, kiambishi -na- huondolewa na kiishio huwa -i: sisomi.
F i | Kanusha: "Tulienda sokoni." ____ sokoni. | Hatukwenda ; Hatukuenda | Katika wakati uliopita, -li- hubadilika kuwa -ku-: hatukwenda.
M i | Kanusha: "Amefika." | Hajafika. | Hakufika. | Hafiki. | Hatafika. | Hali timilifu -me- hukanushwa kwa -ja-: hajafika. | Kutumia -ku-, ambayo hukanusha wakati uliopita.
F a | Kanusha: "Ukisoma utafaulu." ____ hutafaulu. | Usiposoma | Kiambishi -ki- cha masharti hukanushwa kwa -sipo-: usiposoma.
# Kuandika > Uandishi wa kiuamilifu > Barua rasmi na insha
- Kuandika barua rasmi na insha kwa mpangilio ufaao
M e | Barua rasmi huwa na anwani ngapi? | Mbili | Moja | Tatu | Hakuna | Huwa na anwani ya mwandishi na ya mwandikiwa.
M i | Sehemu ya "KUH:" katika barua rasmi huonyesha nini? | Mada ya barua | Jina la mwandishi | Tarehe | Anwani | KUH ni ufupisho wa "kuhusu", na hutaja kiini cha barua.
T i | Ni sahihi kutumia lugha ya mtaani katika barua rasmi. | false | Barua rasmi huhitaji lugha sanifu na ya heshima.
L a | Andika barua fupi kwa Mwalimu Mkuu ukiomba ruhusa ya kuanzisha chama cha mazingira. Taja maamkizi, kusudi, faida moja, wakati wa kukutana na hitimisho rasmi. | Maamkizi rasmi :: kwa mwalimu*, mwalimu mkuu, bwana, bibi, bi, bw, mheshimiwa ;; Kusudi la barua :: ruhusa, *omba, kuanzisha ;; Faida ya chama :: faida, miti, safi, usafi, *saidia, *tunza ;; Wakati wa kukutana :: jumatatu, jumanne, jumatano, alhamisi, ijumaa, jumamosi, kila wiki, kila siku, baada ya masomo, jioni, asubuhi, mchana, saa ;; Hitimisho rasmi :: wako mwaminifu, wako mtiifu, wako katika, wako mwema, asante, ahsante | Kwa Mwalimu Mkuu, KUH: KUANZISHA CHAMA CHA MAZINGIRA. Ninaomba ruhusa ya kuanzisha chama cha mazingira. Chama kitasaidia kupanda miti na kudumisha usafi. Tutakutana kila Ijumaa baada ya masomo. Wako mwaminifu, Kevin Maina. | Barua rasmi hutaja kusudi mapema, hutumia lugha ya heshima na humalizika kwa "Wako mwaminifu".
# Fasihi > Fasihi andishi > Hadithi fupi na tamathali za usemi
- Kutambua wahusika, maudhui na tamathali za usemi
M e | "Macho yake yalikuwa kama nyota." Hii ni tamathali gani? | Tashbihi | Sitiari | Tashihisi | Chuku | Tashbihi hulinganisha vitu viwili kwa kutumia "kama" au "mithili ya".
M i | "Jua lilitutabasamia asubuhi." Hii ni tamathali gani? | Tashihisi | Tashbihi | Sitiari | Takriri | Jua limepewa sifa ya binadamu ya kutabasamu. Hiyo ni tashihisi.
F i | Mawazo makuu yanayozungumziwa katika hadithi huitwa ____. | maudhui ; dhamira | Maudhui ni mambo yanayozungumziwa katika kazi ya fasihi.
S a | Eleza tofauti kati ya tashbihi na sitiari. | Tashbihi hutumia maneno ya kulinganisha kama "kama" :: kama, mithili, kulinganisha, @tashbihi, !sitiari&kama&!bila&!haitumii&!haina&!hakuna&!pasipo&!haihitaji&!tashbihi&!not ;; Sitiari hulinganisha moja kwa moja bila maneno hayo :: moja kwa moja, bila, haitumii, haina, hakuna, pasipo, haihitaji, @sitiari, !tashbihi&moja kwa moja&!sitiari, !tashbihi&haitumii&!sitiari, !tashbihi&bila&!sitiari, !tashbihi&haina&!sitiari | Tashbihi hulinganisha kwa kutumia "kama" au "mithili ya", lakini sitiari hulinganisha moja kwa moja bila maneno hayo. | Mfano wa tashbihi: Yeye ni kama simba. Mfano wa sitiari: Yeye ni simba.
`;
