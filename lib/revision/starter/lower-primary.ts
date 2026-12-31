// Mathematics, English and Environmental Activities, Grades 1 to 3. The format is explained in parse.ts.
// Topics follow the 2024 lower primary curriculum designs; every question and story was written for MTH.
// Written for children who are learning to read: short sentences, no long answers, and at most one word or number to type.

export const LOWER_PRIMARY = String.raw`
@ Mathematics | G1
# Numbers > Whole numbers > Counting up to 50
- Count forward up to 50 and backward from 30
- Find missing numbers in a pattern
M e | How many mangoes are there? | 7 | 6 | 8 | 5 | Count them one by one: 1, 2, 3, 4, 5, 6, 7. There are 7 mangoes. | Counting one mango two times, or missing one. Touch each one as you count.
fig {"type":"objects","item":"mango","groups":[7]}
F e | What number comes next? 11, 12, 13, ____ | 14 ; fourteen | We count forward by one each time. After 13 comes 14.
M i | Which number is the biggest? | 42 | 24 | 14 | 40 | 42 has 4 tens and 2 ones. That is more than 40, 24 and 14. | Mixing up 42 and 24. Look at the tens first.
F i | Count backward. 20, 19, ____, 17 | 18 ; eighteen | When we count backward we take away one each time. 19 take away 1 is 18.
# Numbers > Addition and subtraction > Adding and taking away
- Add two small numbers by putting things together
- Take away by crossing out
F e | How many balls are there altogether? 3 + 2 = ____ | 5 ; five | Put the two groups together and count: 1, 2, 3, 4, 5.
fig {"type":"objects","item":"ball","groups":[3,2]}
M e | There were 6 eggs. 2 eggs are crossed out. How many eggs are left? | 4 | 8 | 2 | 5 | Count only the eggs that are not crossed out. 6 − 2 = 4. | Adding 6 and 2. "Left" tells us to take away.
fig {"type":"objects","item":"egg","groups":[6],"crossed":2}
T i | 14 + 3 = 17 | true | Start at 14 and count on 3 more: 15, 16, 17.
F a | Achieng has 9 pencils. She gives 4 pencils to Otieno. Achieng now has ____ pencils. | 5 ; five | Giving away means taking away. 9 − 4 = 5. | Adding 9 and 4.
# Geometry > Shapes > Shapes and patterns
- Name circles, triangles, rectangles and ovals
- Continue a pattern of shapes
M e | What is the name of this shape? | Triangle | Circle | Rectangle | Oval | A triangle has 3 straight sides and 3 corners.
fig {"type":"shapes","shapes":["triangle"]}
M e | Which shape has no corners? | Circle | Triangle | Rectangle | Square | A circle is round all the way, so it has no corners.
T i | This shape is a rectangle. | false | This shape is an oval. It is curved. A rectangle has 4 straight sides and 4 corners.
fig {"type":"shapes","shapes":["oval"]}
M i | Look at the pattern. Which shape comes next? | Triangle | Circle | Rectangle | Oval | The pattern is circle, triangle, circle, triangle, circle. After a circle comes a triangle.
fig {"type":"shapes","shapes":["circle","triangle","circle","triangle","circle"]}

@ Mathematics | G2
# Numbers > Whole numbers > Numbers up to 100
- Say the place value of tens and ones
- Read and write numbers, and find missing numbers up to 100
M e | What is the place value of 4 in 47? | Tens | Ones | Hundreds | Sevens | 47 is 4 tens and 7 ones. The 4 is in the tens place.
F e | Write this number using digits: eighteen. The number is ____. | 18 | Eighteen is 1 ten and 8 ones, so we write 18. | Writing 81. The ten comes first.
F i | Fill in the missing number. 35, 40, 45, ____, 55 | 50 ; fifty | The numbers go up by 5 each time. 45 and 5 more is 50.
T i | 68 is greater than 86. | false | 68 has 6 tens and 86 has 8 tens. So 86 is greater. | Looking at the ones first. Always look at the tens first.
# Numbers > Addition and subtraction > Adding and taking away up to 100
- Add and take away numbers up to 100
- Use adding and taking away in daily life
F e | 30 + 40 = ____ | 70 ; seventy | 3 tens and 4 tens make 7 tens. 7 tens is 70.
M e | What is 26 + 7? | 33 | 32 | 23 | 96 | 6 ones and 7 ones make 13 ones. That is 1 ten and 3 ones. 2 tens and 1 more ten is 3 tens, so the answer is 33. | Forgetting to add the new ten.
F i | 58 − 23 = ____ | 35 | Take away the ones: 8 − 3 = 5. Take away the tens: 5 − 2 = 3. The answer is 35.
M a | Mwangi had 45 oranges. He sold 18 oranges. How many oranges are left? | 27 | 33 | 37 | 63 | 45 − 18 = 27. We cannot take 8 ones from 5 ones, so we open one ten first. | Taking 5 from 8 because it is easier. That gives 33, which is wrong.
# Measurement > Time and money > The clock, the calendar and money
- Read the time by the hour
- Know the days in a month
- Add money up to 100 shillings
M e | What time does the clock show? | 3 o'clock | 12 o'clock | 4 o'clock | 9 o'clock | The long hand is at 12, so it is an exact hour. The short hand is at 3. It is 3 o'clock. | Reading the long hand first. The short hand tells the hour.
fig {"type":"clock","hour":3,"minute":0}
M i | How many days are there in June? | 30 | 31 | 28 | 29 | June has 30 days. April, September and November also have 30 days.
F i | Count the money. There are ____ shillings altogether. | 50 ; fifty | 20 + 20 + 10 = 50. There are 50 shillings. | Counting the coins. There are 3 coins, but each coin has its own value.
fig {"type":"money","amounts":[20,20,10]}
T a | A pencil costs 20 shillings. A book costs 50 shillings. You need 70 shillings to buy both. | true | 20 + 50 = 70. You need 70 shillings.

@ Mathematics | G3
# Numbers > Whole numbers > Numbers up to 1,000
- Say the place value of hundreds, tens and ones
- Read, write and order numbers up to 1,000
M e | What is the place value of 6 in 638? | Hundreds | Tens | Ones | Thousands | 638 is 6 hundreds, 3 tens and 8 ones. The 6 is in the hundreds place.
F e | Count in hundreds. 400, 500, 600, ____ | 700 ; seven hundred | Each number is 100 more. 600 and 100 more is 700.
M i | Which number is two hundred and five? | 205 | 250 | 2,005 | 25 | 205 has 2 hundreds, no tens and 5 ones. We write 0 to show there are no tens. | Leaving out the 0, or putting it at the end.
M a | Which numbers go from the smallest to the biggest? | 309, 390, 903 | 390, 309, 903 | 903, 390, 309 | 309, 903, 390 | 309 and 390 both have 3 hundreds, but 309 has no tens. 903 has 9 hundreds, so it is the biggest.
# Numbers > Multiplication and division > Groups and sharing
- See multiplication as adding equal groups
- Divide numbers without a remainder
F e | There are 4 groups. Each group has 5 balls. 4 × 5 = ____ | 20 ; twenty | 5 + 5 + 5 + 5 = 20, so 4 × 5 = 20. | Adding 4 and 5.
fig {"type":"objects","item":"ball","groups":[5,5,5,5]}
M e | What is 7 × 10? | 70 | 17 | 710 | 7 | 7 groups of ten make 70. | Adding 7 and 10.
F i | 45 ÷ 5 = ____ | 9 ; nine | How many fives make 45? 9 × 5 = 45, so 45 ÷ 5 = 9.
T i | 3 × 4 gives the same answer as 4 + 4 + 4. | true | 3 × 4 means 3 groups of 4. That is 4 + 4 + 4 = 12.
# Measurement > Time and money > Telling the time and using money
- Tell the time using past and to
- Add and take away money up to 1,000 shillings
M e | What time does the clock show? | Half past 4 | Half past 6 | Half past 5 | 6 o'clock | The long hand is at 6, so it is half past. The short hand has gone past 4 but is not yet at 5. It is half past 4. | Reading the long hand as the hour.
fig {"type":"clock","hour":4,"minute":30}
M i | What time does the clock show? | Quarter past 9 | Quarter to 9 | Quarter past 3 | 3 o'clock | The long hand is at 3, so it is quarter past. The short hand has just gone past 9. It is quarter past 9.
fig {"type":"clock","hour":9,"minute":15}
F i | Bread costs 65 shillings. Wanjiru pays with a 100 shilling note. Her change is ____ shillings. | 35 ; thirty-five ; thirty five | Change is what is left. 100 − 65 = 35 shillings. | Writing 45. Check by adding: 65 + 35 = 100.
T a | This money is 600 shillings altogether. | false | 200 + 200 + 100 = 500. It is 500 shillings, not 600.
fig {"type":"money","amounts":[200,200,100]}

@ English | G1
# Language use > Verb to be > Am, is and are
- Use am, is and are in short sentences
M e | Choose the right word. I ____ a girl. | am | is | are | be | We always say "I am".
M e | Choose the right word. The cat ____ on the mat. | is | am | are | be | We use "is" for one animal, one person or one thing.
F i | Fill in am, is or are. They ____ happy. | are | "They" means more than one, so we use "are".
T i | This sentence is correct: "We is at school." | false | We say "We are at school." "We" means more than one, so we use "are".
# Language use > Nouns > One and many
- Add -s or -es to show more than one
F e | Fill in the missing word. One ball, two ____. | balls | We add -s to show more than one: ball, balls.
M e | Choose the right word. One box, two ____. | boxes | boxs | box | boxies | "Box" ends in x, so we add -es: boxes. | Adding only -s.
M i | Which word means more than one? | cups | cup | pen | dog | "Cups" ends in -s. It means more than one cup.
T e | It is right to say "three dogs". | true | Three is more than one, so we add -s: dogs.
# Reading > Comprehension > The red ball
- Read a short story and answer questions
M e | Read: "Juma has a red ball. He kicks the ball. The ball goes under the bed." What colour is the ball? | Red | Blue | Green | Yellow | The story says "Juma has a red ball".
M e | Read: "Juma has a red ball. He kicks the ball. The ball goes under the bed." Where does the ball go? | Under the bed | On the bed | Behind the door | Into a box | The last sentence says the ball goes under the bed.
F i | Read: "Juma has a red ball. He kicks the ball. The ball goes under the bed." Fill in one word. Juma ____ the ball. | kicks ; kicked ; has | The story says "He kicks the ball". "Has" is also right, because Juma has the ball.
T i | Read: "Juma has a red ball. He kicks the ball. The ball goes under the bed." Juma has two balls. | false | The story says "a red ball". That is one ball.

@ English | G2
# Language use > Verb to be > Was and were
- Use was and were to talk about the past
M e | Choose the right word. Yesterday I ____ at home. | was | were | am | are | "Yesterday" is in the past. We say "I was".
M e | Choose the right word. The children ____ in class yesterday. | were | was | is | am | "Children" means more than one child, so we use "were".
F i | Fill in was or were. You ____ late yesterday. | were | We always use "were" with "you".
T i | This sentence is correct: "The dogs was hungry." | false | "Dogs" means more than one, so we say "The dogs were hungry."
# Language use > Word sets > Opposites and word pairs
- Give the opposite of a word
- Use words for male and female people
M e | What is the opposite of "big"? | small | tall | long | fat | A small thing is not big. "Big" and "small" are opposites.
F e | The opposite of "hot" is ____. | cold | "Hot" and "cold" are opposites. Fire is hot and ice is cold.
M i | A boy grows up to be a man. A girl grows up to be a ____. | woman | king | boy | uncle | "Boy" and "girl" are a pair. "Man" and "woman" are a pair too.
T e | "Day" is the opposite of "night". | true | It is light in the day and dark at night. They are opposites.
# Reading > Comprehension > Amina at the market
- Read a short story and answer questions
M e | Read: "Amina went to the market with her mother. They bought six bananas and one pineapple. Then it rained, so they waited inside a shop." Who went to the market with Amina? | Her mother | Her father | Her teacher | Her brother | The first sentence says Amina went with her mother.
F e | Read: "Amina went to the market with her mother. They bought six bananas and one pineapple. Then it rained, so they waited inside a shop." They bought ____ bananas. | six ; 6 | The story says they bought six bananas.
M i | Read: "Amina went to the market with her mother. They bought six bananas and one pineapple. Then it rained, so they waited inside a shop." Why did they wait inside a shop? | It was raining | They were hungry | They were lost | They wanted shoes | The story says "it rained, so they waited". The word "so" tells us why.
T i | Read: "Amina went to the market with her mother. They bought six bananas and one pineapple. Then it rained, so they waited inside a shop." They bought two kinds of fruit. | true | Bananas and pineapples are both fruit. That makes two kinds.

@ English | G3
# Language use > Nouns > Plurals that change
- Use plurals that do not end in -s
M e | Choose the right word. One child, many ____. | children | childs | childrens | childes | "Child" does not take -s. It changes to "children".
F e | Fill in the missing word. One tooth, two ____. | teeth | "Tooth" changes to "teeth". | Writing "tooths".
F i | Use the word in brackets correctly. Three ____ are planting trees. (man) | men | Three is more than one. "Man" changes to "men".
T i | The plural of "mouse" is "mouses". | false | "Mouse" changes to "mice": one mouse, two mice.
# Language use > Conjunctions > But and because
- Join two ideas using but and because
M e | Choose the right word. I wore a sweater ____ it was cold. | because | but | or | to | The cold is the reason for the sweater. "Because" gives a reason.
M e | Choose the right word. I ran fast, ____ I missed the bus. | but | because | or | to | We expect a fast runner to catch the bus. "But" shows that something different happened.
F i | Fill in but or because. Otieno is crying ____ he fell down. | because | Falling down is the reason he is crying, so we use "because".
T a | This sentence makes good sense: "I drank water because I was thirsty." | true | Being thirsty is a good reason to drink water, so "because" is right.
# Reading > Comprehension > The hen and the hawk
- Read a story, answer questions and say what it teaches
M e | Read: "A hen had five chicks. One day a dark shadow moved over the grass. The hen looked up and saw a hawk. She called loudly, and the chicks ran under her wings. The hawk flew away with nothing." How many chicks did the hen have? | Five | Four | Six | One | The first sentence says "A hen had five chicks".
M i | Read: "A hen had five chicks. One day a dark shadow moved over the grass. The hen looked up and saw a hawk. She called loudly, and the chicks ran under her wings. The hawk flew away with nothing." What made the dark shadow? | The hawk | A cloud | A tree | The hen | The hen saw the shadow, looked up and saw a hawk. The shadow came from the hawk.
F i | Read: "A hen had five chicks. One day a dark shadow moved over the grass. The hen looked up and saw a hawk. She called loudly, and the chicks ran under her wings. The hawk flew away with nothing." The chicks hid under the hen's ____. | wings ; wing | The story says the chicks ran under her wings.
M a | Read: "A hen had five chicks. One day a dark shadow moved over the grass. The hen looked up and saw a hawk. She called loudly, and the chicks ran under her wings. The hawk flew away with nothing." What does this story teach us? | Listen quickly when you are warned of danger | Never walk on the grass | Hawks are friends of chicks | It is good to hide from your mother | The chicks were safe because they ran as soon as their mother called.

@ Environmental Activities | G1
# Social environment > Cleaning my body > Keeping my body clean
- Name things we use to clean the body
- Say when to wash hands
M e | What do we use to clean our teeth? | A toothbrush and toothpaste | A comb | A shoe brush | A towel | A toothbrush and toothpaste remove food and germs from our teeth.
M e | When should you wash your hands? | Before eating | Only on Sunday | Only when it rains | Only at night | We wash our hands before eating so that germs do not get into our food. We also wash them after using the toilet.
T e | Everyone at home should share one toothbrush. | false | Each person needs their own toothbrush. Sharing can pass germs from one person to another.
F i | Fill in one word. We wash our hands with clean water and ____. | soap | Soap helps to remove dirt and germs.
# Natural environment > Weather and the sky > The sky and the weather
- Name things we see in the sky
- Name kinds of weather
M e | What gives us light and heat in the day? | The sun | The moon | The stars | The clouds | The sun gives us light and heat in the day. Never look straight at the sun. It can hurt your eyes.
M e | It is raining. What should you carry? | An umbrella | A pillow | A broom | A plate | An umbrella keeps us dry in the rain.
F i | The wind is blowing hard. The weather is ____. | windy | When the wind blows hard, we say it is windy.
T i | We can see stars in the sky on a clear night. | true | On a clear night there are few clouds, so we can see the stars.
# Resources in our environment > Animals > Animals we keep at home
- Name animals kept at home
- Say how to care for small animals
M e | Which animal gives us milk? | Cow | Cat | Hen | Dog | People keep cows for milk. Goats and camels give us milk too.
M e | Which animal do people keep at home? | Goat | Lion | Elephant | Zebra | A goat is kept at home. Lions, elephants and zebras are wild animals.
F i | Fill in one word. A hen lays ____. | eggs ; egg ; an egg | Hens lay eggs. We can eat eggs, and chicks can come out of them.
T e | Animals at home need clean water every day. | true | Animals need clean water and food every day to stay healthy.

@ Environmental Activities | G2
# Social environment > Our national flag > The flag of Kenya
- Name the colours of the flag and what they mean
- Show respect for the flag
M e | How many colours are on the flag of Kenya? | 4 | 3 | 2 | 6 | The colours are black, red, green and white. That is 4 colours. | Forgetting the white lines.
M i | What does the green colour on the flag of Kenya stand for? | Our land | Our people | Peace | The sky | Green stands for our land and the plants that grow on it.
F i | On the flag of Kenya, white stands for ____. | peace ; peace and unity ; peace and honesty | White stands for peace.
T e | We should stand still when the flag is being raised. | true | Standing still and straight shows respect for our flag and our country.
# Natural environment > Light > Light and shadows
- Name things that give light
- Say how shadows are made and how to save light
M e | Which of these gives us light? | A torch that is on | A spoon | A stone | A book | A torch gives light when it is on. The other things do not make light.
F e | Fill in one word. In the day, most of our light comes from the ____. | sun | The sun is our biggest source of light.
M i | How is a shadow made? | Something blocks the light | The wind blows | The ground gets wet | Someone makes a noise | Light cannot pass through your body. The dark shape behind you is your shadow.
T i | We should leave the lights on when nobody is in the room. | false | We switch lights off when nobody needs them. This saves electricity and money.
# Social environment > Family needs and wants > Needs and wants
- Tell the difference between a need and a want
- Choose needs before wants
M e | Which one is a need? | Food | A toy car | Sweets | A television | We cannot live without food, so it is a need. The others are nice to have, so they are wants.
M e | Which one is a want? | A toy | Water | Food | Clothes | We can live without a toy, so it is a want. Water, food and clothes are needs.
T i | A safe place to live is a need. | true | Everyone needs a safe place to live and sleep.
M a | A family has money for only one thing today. What should they buy first? | Food | A radio | A ball | Sweets | Food is a need. We buy the things we need before the things we want.

@ Environmental Activities | G3
# Natural environment > Weather > Staying safe in bad weather
- Say what bad weather can do
- Choose what to do to stay safe
M e | There is thunder and lightning. What should you do? | Go inside a building | Stand under a tall tree | Swim in the river | Play in an open field | A building is much safer. Lightning often strikes tall trees, open fields and water. | Hiding under a tree. It is dangerous when there is lightning.
M i | The river is full and moving fast after heavy rain. What should you do? | Stay away and tell an adult | Walk across it | Swim in it | Play next to it | Fast water can carry a person away, even if it does not look deep.
F i | Choose flood or drought. When there is no rain for a very long time, we have a ____. | drought | A drought is a long time with little or no rain. A flood is too much water on the land.
T i | Crops can dry up when there is no rain for a long time. | true | Plants need water to grow. Without rain they can dry up and die.
# Natural environment > Heat > Heat around us
- Name things that give heat
- Say how we use heat and keep things hot
M e | Which of these gives us heat? | A burning fire | A block of ice | A wet cloth | A wooden chair | A burning fire gives out heat. The sun gives us heat too.
M e | Which job needs heat? | Cooking ugali | Sweeping the floor | Folding clothes | Drawing a picture | We need heat to cook ugali.
F a | Fill in one word. To keep tea hot for a long time, we pour it into a ____. | flask ; thermos ; thermos flask ; vacuum flask ; thermos-flask | A flask stops the heat from leaving the tea quickly.
T e | It is safe for children to play with fire. | false | Fire can burn people and houses. Children should stay away from fire and tell an adult if they see danger.
# Resources in our environment > Animals > Caring for farm animals
- Say why farm animals are important
- Say how to care for farm animals
M e | Which animal gives us wool? | Sheep | Hen | Dog | Donkey | Wool comes from the thick hair of sheep. We use it to make sweaters and blankets.
M i | A farmer's cow is sick. Who should the farmer call? | An animal doctor | A driver | A tailor | A carpenter | An animal doctor is also called a vet. A vet treats sick animals.
F i | Fill in one word. We get honey from ____. | bees ; bee ; a bee | Bees make honey. Some farmers keep bees in beehives.
T i | It is good for animals to sleep in a dirty, wet place. | false | A dirty, wet place can make animals sick. Their shelter should be clean and dry.
`;
