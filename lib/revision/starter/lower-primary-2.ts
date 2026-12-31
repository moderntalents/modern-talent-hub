// Kiswahili, Christian and Islamic Religious Education and Creative Arts, Grades 1 to 3. The format is explained in parse.ts.
// Topics follow the 2024 lower primary curriculum designs; every question and story was written for MTH.
// Nothing is quoted from the Bible, the Qur'an or Hadith, and points on which people of one faith differ are left out.
// Creative Arts asks what learners know. Drawing, singing and moving have to be seen by a teacher.

export const LOWER_PRIMARY_2 = String.raw`
@ Kiswahili | G1
# Kusikiliza na kuzungumza > Darasani > Maamkuzi na maagano
- Kuamkua na kuitikia maamkuzi
- Kutumia maneno ya maagano
M e | Mwalimu anasema, "Hamjambo watoto?" Watoto wanajibu nini? | Hatujambo | Sijambo | Kwaheri | Hujambo | "Hamjambo" huulizwa watu wengi. Watu wengi hujibu "Hatujambo". | Kujibu "Sijambo". Hilo ni jibu la mtu mmoja.
M e | Unaondoka shuleni kwenda nyumbani. Unamwambia rafiki yako nini? | Kwaheri | Hujambo | Asante | Pole | "Kwaheri" ni neno la kuagana.
F i | "Hujambo Juma?" Juma anajibu, "____." | Sijambo ; si jambo | "Hujambo" huulizwa mtu mmoja. Mtu mmoja hujibu "Sijambo".
T i | Tunasema "kwaheri" tunapokutana asubuhi. | false | Tunapokutana tunasema "Hujambo" au "Habari". "Kwaheri" ni la kuagana.
# Msamiati > Siku za wiki > Siku za wiki na tarakimu
- Kutaja siku za wiki
- Kuhesabu vitu kwa Kiswahili
M e | Siku gani huja baada ya Jumatatu? | Jumanne | Jumapili | Jumatano | Ijumaa | Jumatatu, kisha Jumanne, kisha Jumatano.
F e | Hesabu mayai. Kuna mayai ____. | 6 ; sita | Hesabu moja moja: moja, mbili, tatu, nne, tano, sita. Kuna mayai sita.
fig {"type":"objects","item":"egg","groups":[6]}
F i | Jumatano, Alhamisi, ____, Jumamosi. | Ijumaa | Baada ya Alhamisi huja Ijumaa. Kisha huja Jumamosi.
T e | Wiki moja ina siku saba. | true | Siku za wiki ni Jumapili, Jumatatu, Jumanne, Jumatano, Alhamisi, Ijumaa na Jumamosi.
# Sarufi > Mwili wangu > Mwili wangu, umoja na wingi
- Kutaja sehemu za mwili
- Kutumia maneno katika umoja na wingi
M e | Tunatumia nini kusikia sauti? | Masikio | Macho | Pua | Miguu | Masikio husikia. Macho huona. Pua hunusa.
F i | Jicho moja, ____ mawili. | macho | Jicho likiwa moja ni "jicho". Yakiwa mawili ni "macho". | Kuandika "majicho".
F i | Kitabu kimoja, vitabu viwili. Kiti kimoja, ____ viwili. | viti | Kitabu huwa vitabu. Kiti huwa viti.
M a | Chagua neno sahihi. "____ ninasoma kitabu." | Mimi | Sisi | Wewe | Wao | Mtu mmoja anayejitaja husema "Mimi ninasoma". Watu wengi husema "Sisi tunasoma".

@ Kiswahili | G2
# Msamiati > Lishe bora > Chakula na lishe bora
- Kutaja vyakula mbalimbali
- Kueleza umuhimu wa kula chakula safi
M e | Lipi kati ya haya ni tunda? | Embe | Maharagwe | Ugali | Nyama | Embe ni tunda. Machungwa na ndizi pia ni matunda.
T e | Ni vizuri kunawa mikono kabla ya kula. | true | Kunawa mikono huondoa uchafu na viini vinavyoleta ugonjwa.
F i | Ng'ombe hutupa ____ ya kunywa. | maziwa | Tunapata maziwa kutoka kwa ng'ombe. Mbuzi pia hutupa maziwa.
M i | Mboga ipi ina majani ya kijani tunayokula? | Sukuma wiki | Karoti | Biringanya | Kitunguu | Tunakula majani ya sukuma wiki. Majani hayo yana rangi ya kijani.
# Msamiati > Usafiri > Vyombo vya usafiri
- Kutaja vyombo vya usafiri
- Kutumia vifungu vya maneno katika umoja na wingi
M e | Chombo kipi cha usafiri hupita angani? | Ndege | Gari | Meli | Treni | Ndege hupita angani. Gari hupita barabarani.
M e | Meli hupita wapi? | Baharini | Angani | Barabarani | Kwenye reli | Meli hubeba watu na mizigo baharini. Treni hupita kwenye reli.
T i | Rubani huendesha basi. | false | Rubani huendesha ndege. Dereva huendesha basi.
M a | Wingi wa "basi hili" ni upi? | mabasi haya | basi haya | mabasi hili | mabasi hizi | Basi huwa mabasi, na hili huwa haya. | Kubadilisha neno moja tu.
# Kusoma > Mnyama nimpendaye > Hadithi ya mbwa wa Juma
- Kusoma hadithi fupi na kujibu maswali
- Kutumia -ako na -enu
M e | Soma: "Juma ana mbwa mweusi. Mbwa huyo anaitwa Simba. Usiku Simba hulinda nyumba." Mbwa wa Juma anaitwa nani? | Simba | Juma | Paka | Usiku | Hadithi inasema mbwa huyo anaitwa Simba. | Kuchagua Juma. Juma ni mwenye mbwa.
F i | Soma: "Juma ana mbwa mweusi. Mbwa huyo anaitwa Simba. Usiku Simba hulinda nyumba." Simba hulinda ____ usiku. | nyumba ; nyumbani | Hadithi inasema usiku Simba hulinda nyumba.
T i | Soma: "Juma ana mbwa mweusi. Mbwa huyo anaitwa Simba. Usiku Simba hulinda nyumba." Mbwa wa Juma ni mweupe. | false | Hadithi inasema mbwa ni mweusi, si mweupe.
M a | Juma anasema, "Huyu ni mbwa wangu." Amina anamwambia Juma, "Mbwa ____ ni mzuri." | wako | wangu | wetu | wao | Amina anazungumza na Juma. Mbwa ni wa Juma, kwa hivyo Amina anasema "wako".

@ Kiswahili | G3
# Msamiati > Miezi ya mwaka > Miezi ya mwaka
- Kutaja miezi ya mwaka kwa mpangilio
M e | Mwezi wa kwanza wa mwaka ni upi? | Januari | Juni | Desemba | Machi | Mwaka huanza Januari na huisha Desemba.
F e | Machi, ____, Mei. | Aprili | Baada ya Machi huja Aprili. Kisha huja Mei.
T i | Mwaka mmoja una miezi kumi. | false | Mwaka mmoja una miezi kumi na miwili.
M a | Wakenya husherehekea Siku ya Jamhuri mwezi gani? | Desemba | Juni | Oktoba | Januari | Siku ya Jamhuri ni tarehe 12 Desemba. | Kuchagua Juni. Siku ya Madaraka ndiyo huwa Juni.
# Msamiati > Kazi mbalimbali > Kazi mbalimbali
- Kutaja kazi za watu
- Kuthamini kila kazi
M e | Nani hutibu wagonjwa hospitalini? | Daktari | Dereva | Mpishi | Mkulima | Daktari hutibu wagonjwa. Muuguzi humsaidia.
M e | Mtu anayelima shamba anaitwa nani? | Mkulima | Mvuvi | Mwashi | Rubani | Mkulima hulima shamba na kupanda mimea.
F i | Mtu anayefundisha wanafunzi shuleni ni ____. | mwalimu | Mwalimu hufundisha wanafunzi kusoma na kuandika.
T i | Mvuvi hushona nguo. | false | Mvuvi huvua samaki. Fundi wa nguo hushona nguo.
# Sarufi > Umoja na wingi > Umoja na wingi wa sentensi
- Kubadilisha sentensi kutoka umoja hadi wingi
- Kutumia yeye na wao, yule na wale
M e | Wingi wa "Mtoto anacheza" ni upi? | Watoto wanacheza | Watoto anacheza | Mtoto wanacheza | Matoto yanacheza | Mtoto huwa watoto, na anacheza huwa wanacheza.
F i | Andika kwa wingi. Kitabu kimeanguka. ____ vimeanguka. | Vitabu | Kitabu huwa vitabu. Kimeanguka huwa vimeanguka.
M i | Chagua neno sahihi. "____ wanasoma darasani." | Wao | Yeye | Mimi | Wewe | "Wanasoma" ni watu wengi, kwa hivyo tunasema "wao". Mtu mmoja ni "yeye anasoma".
M a | Umoja wa "wanafunzi wale" ni upi? | mwanafunzi yule | mwanafunzi wale | wanafunzi yule | mwanafunzi hawa | Wanafunzi huwa mwanafunzi, na wale huwa yule.

@ Christian Religious Education | G1
# Creation > Self-awareness and my family > God made me and my family
- Say that God made every person
- Help at home
M e | Who made all people? | God | A king | A doctor | A teacher | The Bible teaches that God made all people.
T e | God made every person special. | true | No two people are the same. God loves each one.
M e | What is a good way to help at home? | Washing the cups | Hiding the shoes | Throwing litter | Shouting at the baby | We show love to our family when we help.
M i | God made plants and animals. Which of these is an animal? | A goat | A mango tree | A bean plant | Grass | A goat is an animal. The others are plants.
# The Holy Bible > Bible stories > Joseph and the chariot of fire
- Tell the story of Joseph and his brothers
- Tell the story of Elijah and the chariot of fire
M e | What did Joseph get from his father? | A beautiful coat | A boat | A drum | A crown | Joseph's father loved him and gave him a beautiful coat.
T i | Joseph's brothers were happy about his new coat. | false | His brothers were jealous. We should be glad when good things happen to others.
F i | Joseph was sold by his brothers. He was taken to a country called ____. | Egypt ; Misri | Joseph was taken to Egypt. Later he forgave his brothers and gave them food.
M a | A chariot of fire came. Who went up to heaven? | Elijah | Joseph | Noah | Moses | Elijah was a prophet. Elisha saw him go up to heaven.
# The Early Life of Jesus Christ > Jesus as a baby and a man > The birth and baptism of Jesus
- Tell the story of the birth of Jesus
- Tell the stories of His baptism and the wedding at Cana
F e | The mother of Jesus was called ____. | Mary ; Maria ; Mariam ; Miriam ; Virgin Mary | Mary was the mother of Jesus. Joseph took care of them.
M e | Where did Mary lay the baby Jesus? | In a manger | In a boat | On a throne | Under a tree | There was no room in the inn. Mary laid Him in a manger, where animals eat.
M i | Who baptised Jesus in the River Jordan? | John the Baptist | Peter | Moses | King Herod | John the Baptist baptised Jesus in the River Jordan.
M a | Jesus was at a wedding in Cana. What did He change into wine? | Water | Milk | Oil | Soup | The wine was finished. Jesus changed water into wine. It was His first miracle.

@ Christian Religious Education | G2
# Creation > The sky > The sun, the moon and the stars
- Name things God made in the sky
- Thank God for creation
M e | Which light did God make for the day? | The sun | The moon | A lamp | A torch | The sun gives us light in the day. The moon gives light at night.
F e | At night we can see the moon and many small ____ in the sky. | stars ; star | God made the sun, the moon and the stars.
T e | People made the sun and the moon. | false | God made the sun and the moon. People make lamps and torches.
M i | How can we thank God for the things He made? | By taking care of them | By breaking them | By burning them | By wasting them | We thank God when we pray and when we care for what He made.
# The Holy Bible > Bible stories > Samuel, Daniel and the widow
- Tell Bible stories of people who trusted God
M e | Daniel was put in a den. Which animals were there? | Lions | Goats | Cows | Sheep | Daniel was put in a den of lions because he prayed to God.
T i | The lions did not hurt Daniel. | true | God sent an angel to shut the mouths of the lions.
M i | Samuel heard a voice at night. Who was calling him? | God | Daniel | A thief | His brother | Samuel thought it was Eli. Eli told him that God was calling.
F a | The widow of Zarephath shared her food with a prophet. His name was ____. | Elijah ; Eliya ; Elija | She had only a little flour and oil. God made sure they did not run out.
# The Early Life of Jesus Christ > Stories of Jesus > The wise men and the storm
- Tell how the wise men were kind to Jesus
- Tell the stories of the storm, the fish and Easter
M e | What did the wise men follow to find Jesus? | A star | A river | A bird | A drum | A bright star led the wise men to Jesus.
M i | Which of these did the wise men give to Jesus? | Gold | Shoes | Bread | A ball | They gave Him gold, frankincense and myrrh.
M i | Jesus was in a boat with His friends. What did He stop? | A storm | A fire | A car | A song | Jesus told the wind and the waves to be still, and they were still.
T a | At Easter, Christians remember that Jesus rose from the dead. | true | Jesus died on the cross. On the third day He rose from the dead.

@ Christian Religious Education | G3
# Creation > Adam and Eve > Adam and Eve
- Tell the story of Adam and Eve
- Say why it is good to obey God
M e | Who was the first man God made? | Adam | Noah | Abraham | Moses | God made Adam first. Then God made Eve.
F e | Adam and Eve lived in a beautiful garden. It was the Garden of ____. | Eden ; Edeni | God put them in the Garden of Eden to take care of it.
T i | God told Adam not to eat the fruit of one tree. | true | They could eat from the other trees, but not from that one.
M a | What do we learn from the story of Adam and Eve? | To obey God | To hide from God | To blame others | To tell lies | They did not obey, and they had to leave the garden. God wants us to obey Him.
# The Bible > Bible stories > Moses, Jonah and Naaman
- Tell Bible stories about listening to God
M e | Moses saw a bush on fire. What was strange about it? | The bush did not burn up | The bush was blue | The bush was cold | The bush walked | The fire did not finish the bush. God spoke to Moses from there.
F e | Jonah was swallowed by a big ____. | fish ; whale | Jonah tried to run away from God. He prayed inside the fish, and God saved him.
M i | Naaman was sick. He washed seven times in a river. Which river was it? | River Jordan | River Nile | River Tana | River Athi | Naaman obeyed Elisha and washed in the River Jordan. He was healed.
T i | The three Hebrew men were burnt in the hot fire. | false | They trusted God. The fire did not hurt them.
# The Life of Jesus Christ > Stories of Jesus > Love and miracles
- Tell the story of the Good Samaritan
- Tell the stories of some miracles of Jesus
M e | A man was hurt on the road. Two men passed by. Who stopped to help him? | The Good Samaritan | The robbers | King Herod | The wise men | The Samaritan cared for the hurt man. Jesus wants us to help everyone in need.
M i | A boy gave his food to Jesus. What did he have? | Five loaves and two fish | Two loaves and five fish | Ten eggs | One big cake | Jesus used five loaves and two fish to feed very many people. | Mixing up the loaves and the fish.
T i | Jesus walked on water. | true | His friends were in a boat at night. He came to them walking on the water.
M a | The daughter of Jairus had died. What did Jesus do? | He brought her back to life | He went away | He called a doctor | He built a house | Jesus took her by the hand and told her to get up. She got up and walked.

@ Islamic Religious Education | G1
# Qur'an > The Qur'an > The Qur'an and Arabic letters
- Name the holy book of Muslims
- Say the first letters of the Arabic alphabet
M e | What is the holy book of Muslims called? | The Qur'an | The masjid | The wudhu | The Eid | The Qur'an is the word of Allah.
M e | What is the first letter of the Arabic alphabet? | Alif | Ba | Ta | Jim | The letters begin with Alif, then Ba, then Ta.
T i | We read Arabic from the left side to the right side. | false | We read Arabic from the right side to the left side.
F i | Before we eat, we say ____. | Bismillah ; Bismillahi ; Bismilah ; Bismillahir Rahmanir Rahim ; Bismillahi Rahmani Rahim | We begin good things with the name of Allah. After eating we say Alhamdulillah. | Saying Alhamdulillah first. We say it after eating.
# Devotional Acts > Pillars of Islam > The pillars of Islam and wudhu
- Name the pillars of Islam
- Know what is used for wudhu
F e | There are ____ pillars of Islam. | 5 ; five ; tano | They are Shahadah, Swalah, Zakat, Swaum and Hajj.
M e | What do we use to make wudhu? | Clean water | Milk | Juice | Tea | We wash with clean water before we pray.
T e | We wash our faces when we make wudhu. | true | We also wash our hands, arms and feet, and we wipe our heads.
M a | What is the first pillar of Islam? | Shahadah | Swalah | Zakat | Hajj | Shahadah is saying that there is no god but Allah and Muhammad (s.a.w) is His messenger.
# Akhlaq > Good manners > Love, care and Eid
- Show love to parents
- Care for the environment
- Name the festivals of Eid
M e | How should we speak to our parents? | Kindly | Rudely | Angrily | By shouting | Islam teaches us to love, obey and respect our parents.
T i | Throwing litter on the ground is good. | false | Allah gave us a beautiful world. We keep it clean.
M i | Where was Prophet Muhammad (s.a.w) born? | Makkah | Madinah | Nairobi | Mombasa | The Prophet (s.a.w) was born in Makkah. Later he moved to Madinah.
M a | We fast in Ramadhan. Which festival comes after it? | Eid-ul-Fitr | Eid-ul-Adh-ha | Hajj | Jum'ah | Muslims are happy on Eid-ul-Fitr after a month of fasting. | Choosing Eid-ul-Adh-ha. That one comes in the time of Hajj.

@ Islamic Religious Education | G2
# Pillars of Iman > Belief in Allah's books and prophets > Books and prophets
- Name the books of Allah
- Name some prophets of Allah
M e | Which book did Allah give to Prophet Muhammad (s.a.w)? | The Qur'an | The Taurat | The Zabur | The Injil | The Qur'an is the last book of Allah.
T i | Prophet Muhammad (s.a.w) is the last prophet of Allah. | true | Allah sent many prophets. Prophet Muhammad (s.a.w) is the last one.
M i | Which book did Allah give to Prophet Musa (a.s)? | The Taurat | The Injil | The Zabur | The Qur'an | Musa (a.s) got the Taurat. Dawud (a.s) got the Zabur.
F a | Allah gave the Injil to Prophet ____ (a.s). | Isa ; Issa ; Iisa ; Eisa ; Nabii Isa ; Jesus | The Injil was given to Prophet Isa (a.s).
# Devotional Acts > Swalah > The five daily prayers
- Name the five daily prayers
- Know the number of rakaat
F e | Muslims must pray ____ times every day. | 5 ; five ; tano | The prayers are Fajr, Dhuhr, Asr, Maghrib and Isha.
M e | Which prayer do we pray just after sunset? | Maghrib | Fajr | Dhuhr | Asr | Fajr is before sunrise. Maghrib is just after sunset.
M i | How many fardh rakaat does Fajr have? | 2 | 3 | 4 | 5 | Fajr has 2 fardh rakaat. It is the shortest of the five prayers.
T a | Maghrib has four fardh rakaat. | false | Maghrib has three. Dhuhr, Asr and Isha have four.
# Akhlaq > Relationships > Neighbours and Jum'ah
- Show love and care to neighbours
- Know the day of Jum'ah
M e | Your neighbour is sick. What should you do? | Visit and help | Laugh | Make noise | Run away | Islam teaches us to be kind to our neighbours.
T e | It is good to share food with our neighbours. | true | Sharing makes neighbours love one another.
M i | On which day do Muslims pray Jum'ah? | Friday | Sunday | Monday | Tuesday | Jum'ah is prayed on Friday at the masjid.
M a | The Prophet's grandfather died. Which uncle took care of him? | Abu Talib | Abu Bakr | Bilal | Umar | His grandfather Abdul Muttalib cared for him first. Then his uncle Abu Talib did.

@ Islamic Religious Education | G3
# Devotional Acts > Swalah > Movements and words of swalah
- Name the movements of swalah
- Say the words that start and end swalah
M e | Which words start swalah? | Allahu Akbar | Alhamdulillah | Assalamu alaikum | Inshallah | We raise our hands and say Allahu Akbar. This is called takbir.
M i | We bow and put our hands on our knees. What is this called? | Rukuu | Sujud | Qiyam | Salaam | Rukuu is bowing. Qiyam is standing. Sujud is putting the forehead on the ground.
F i | In swalah we put the forehead on the ground. This is called ____. | sujud ; sujuud ; sujood ; sajda ; sajdah ; sijda ; sijdah | In sujud the forehead, nose, hands, knees and toes touch the ground.
T e | We end swalah with salaam. | true | We turn to the right and then to the left, and say salaam.
# Akhlaq > Islamic manners > Manners in the masjid and honesty
- Show good manners in the masjid
- Be honest and thank Allah
M e | What do we take off before we step on the prayer mats? | Our shoes | Our caps | Our shirts | Our watches | The masjid must be clean, so we leave our shoes outside or on a shelf.
M i | Which foot goes first when we enter the masjid? | The right foot | The left foot | Both feet | Any foot | We enter with the right foot. We go out with the left foot.
T i | We may tell a lie when nobody can see us. | false | Allah sees us all the time. A Muslim always tells the truth.
F e | We thank Allah by saying ____. | Alhamdulillah ; Al-hamdulillah ; Alhamdulilah ; Alhamdu lillah ; Alhamdulillahi | Alhamdulillah means all praise is for Allah.
# Siirah > The early life of the Prophet > The Prophet as a child
- Name people in the early life of the Prophet (s.a.w)
- Learn from his honesty
M e | What was the name of the mother of the Prophet (s.a.w)? | Amina | Khadija | Fatima | Aisha | Amina was his mother. She died when he was about six years old.
F i | The father of the Prophet (s.a.w) was called ____. | Abdullah ; Abdallah ; Abdullahi ; Abdalla | Abdullah died before the Prophet (s.a.w) was born.
M i | Who took care of the Prophet (s.a.w) in the desert when he was a baby? | Halima | Khadija | Fatima | Aisha | Halima fed him and cared for him in the desert.
T a | People called the Prophet (s.a.w) Al-Amin because he was honest. | true | Al-Amin means the one people can trust.

@ Creative Arts | G1
# Creating and Executing > Drawing, painting and patterns > Colours and patterns
- Use colours in pictures
- Continue a pattern
M e | What can we use to colour a picture? | Crayons | A spoon | A rope | A comb | Crayons have many colours. We can also use paint.
T e | We wash the brushes after painting. | true | Clean brushes last long and do not mix up the colours.
M i | Wanjiru draws two circles and one triangle, again and again. What does she draw next? | Triangle | Circle | Rectangle | Oval | The pattern is circle, circle, triangle. After two circles comes a triangle.
fig {"type":"shapes","shapes":["circle","circle","triangle","circle","circle"]}
F i | You want to paint fresh grass. The best colour is ____. | green | Fresh grass is green.
# Performing and Displaying > Songs and percussion instruments > Sounds and drums
- Tell loud sounds from soft sounds
- Play drums and shakers
M e | Which one do we hit to make a sound? | A drum | A flute | A whistle | A horn | We hit a drum with our hands or with sticks. We blow the others.
M e | Which sound is loud? | The horn of a lorry | A whisper | A falling leaf | A cat walking | A lorry horn is loud. The others are soft sounds.
T i | We blow into a drum to play it. | false | We hit a drum. We blow a flute or a whistle.
F a | A kayamba has seeds inside. To play it, we ____ it. | shake ; shake it | The seeds move and make a sound when we shake the kayamba.
# Appreciation > Movement and water safety > Moving and keeping safe
- Jump, throw and catch safely
- Keep safe near water
M e | Which parts of the body push you up when you jump? | Legs | Ears | Eyes | Lips | We bend our knees and push the ground with our legs and feet.
M e | Who should be with you at the swimming pool? | A grown-up you know | Nobody | A baby | A stranger | A grown-up you know and trust can help you and keep you safe.
T i | It is safe to run near the edge of a swimming pool. | false | The ground is wet. You can slip and fall into the water. Walk slowly.
M i | A friend throws a ball to you. What helps you to catch it? | Looking at the ball | Closing your eyes | Turning away | Sitting on your hands | Watch the ball and open your hands to meet it.

@ Creative Arts | G2
# Creating and Executing > Painting and mosaic > Mixing colours and mosaic
- Mix two colours to make a new one
- Make a mosaic
M e | You mix red paint and yellow paint. Which colour do you get? | Orange | Green | Purple | Blue | Red and yellow make orange.
F i | You mix red paint and blue paint. You get the colour ____. | purple ; violet | Red and blue make purple.
T i | We make a mosaic by sticking many small pieces close together. | true | The small pieces can be paper, seeds or stones. Together they make a picture.
M i | Kamau is making a pattern for a card. Which shape comes next? | Square | Triangle | Circle | Oval | The pattern is triangle, square, triangle, square, triangle. After a triangle comes a square.
fig {"type":"shapes","shapes":["triangle","square","triangle","square","triangle"]}
# Performing and Displaying > Songs and wind instruments > Blowing and singing
- Name wind instruments
- Tell high sounds from low sounds
M e | How do we play a wind instrument? | By blowing | By hitting | By shaking | By pulling strings | We blow air into a wind instrument to make a sound.
M i | Which of these is a wind instrument? | A flute | A drum | A kayamba | A guitar | We blow a flute. We hit a drum, shake a kayamba and pluck a guitar.
T e | A whistle makes a sound when we hit it. | false | A whistle makes a sound when we blow it.
M a | Which one makes a high sound? | A small bird | A big drum | A cow | Thunder | Small birds sing high notes. A big drum makes a low sound.
# Appreciation > Movement and water safety > Hopping, kicking and water
- Hop and kick a ball
- Keep safe near water
M e | How many feet touch the ground when you hop? | One | Two | Three | Four | We hop on one foot. When we jump, we can use two feet.
F e | In football we kick the ball with the ____. | foot ; feet ; leg ; legs ; boot | We kick with the foot. The inside of the foot helps the ball to go straight.
M i | Why do we warm up before games? | To get the body ready | To make clothes dirty | To feel sleepy | To get hungry | Warming up gets our muscles ready, so that we do not get hurt.
T i | You cannot swim. It is safe to go into deep water alone. | false | Never go into deep water alone. Stay with a grown-up you trust.

@ Creative Arts | G3
# Creating and Executing > Weaving, collage and modelling > Making things by hand
- Weave with local materials
- Make a collage and model with clay
M e | Which of these is made by weaving? | A basket | A clay pot | A glass cup | A spoon | We weave sisal, reeds or paper to make baskets and mats.
T i | When we weave, the strips go over and under each other. | true | Over, under, over, under. This holds the strips together.
M i | How do we make a collage? | By sticking different things on paper | By boiling water | By blowing a pipe | By digging a hole | We can stick paper, cloth, leaves and seeds to make one picture.
F i | We make a pot by shaping wet ____. | clay ; mud ; soil | Wet clay is soft. It becomes hard when it dries.
# Performing and Displaying > String instruments and the anthem > Strings and our National Anthem
- Name string instruments
- Show respect for the National Anthem
M e | Which of these has strings? | A guitar | A drum | A whistle | A kayamba | We pluck the strings of a guitar to make a sound.
M a | Which of these is a Kenyan string instrument? | Nyatiti | Kayamba | Chivoti | Ngoma | The nyatiti has strings. It is played by the Luo people. The chivoti is a flute.
M e | What should you do when the National Anthem is sung? | Stand up straight | Run around | Sit down | Eat food | We stand up straight and still. This shows respect for our country.
T i | We may laugh and play during the National Anthem. | false | We show respect for Kenya. We stand still until the anthem ends.
# Appreciation > Movement and water safety > Skipping, pushing and pulling
- Skip, push and pull safely
- Know what to do when someone is in danger in water
M e | What do you need for rope skipping? | A rope | A ball | A bat | A net | Two friends can swing a long rope while you jump over it.
F i | You move a box away from you. You ____ the box. | push | We push a thing away from us. We pull a thing towards us. | Mixing up push and pull.
M i | In which game do two teams pull a rope? | Tug of war | Football | Netball | Hide and seek | In tug of war each team pulls the rope to its own side.
T a | Someone falls into deep water. You should shout for a grown-up to help. | true | Do not jump in. Shout for help and throw something that floats.
`;
