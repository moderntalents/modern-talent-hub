// PP1 and PP2: Mathematical, Language and Environmental Activities. Topics follow the KICD designs (revised 2024); every
// question is our own. The phone reads the question out and each answer is a picture, so every answer here must be one
// that lib/revision/pictures.ts can draw. **cat** is a word to read; cat is a picture of one.
export const PRE_PRIMARY = String.raw`
@ Mathematical Activities | PP1
# Pre-Number Activities > Sorting, Grouping and Matching > Sorting and matching
- Put things that belong together in one group
- Match things that are the same
M e | Which one is a fruit? | banana | cup | chair | shoe | A banana is a fruit. We eat it.
M e | Which one do we wear on the foot? | shoe | hat | cup | ball | We wear a shoe on the foot.
M e | Look at the picture. Find the same one. | cup | plate | spoon | pot | Both pictures show a cup.
fig {"type":"row","items":["cup"]}
M i | Which one is not an animal? | chair | cow | goat | hen | A cow, a goat and a hen are animals. A chair is not.

# Numbers > Counting Concrete Objects > Counting things
- Count a small number of things
- Know the number for a small group
M e | How many mangoes can you see? | 2 | 1 | 3 | 4 | Count them: one, two. There are 2 mangoes.
fig {"type":"objects","item":"mango","groups":[2]}
M e | How many balls can you see? | 3 | 2 | 5 | 4 | Count them: one, two, three. There are 3 balls.
fig {"type":"objects","item":"ball","groups":[3]}
M i | Find the picture with four eggs. | 4 eggs | 2 eggs | 1 egg | 3 eggs | Count the eggs: one, two, three, four.
M i | How many stars can you see? | 5 | 4 | 3 | 6 | Count them: one, two, three, four, five. There are 5 stars.
fig {"type":"objects","item":"star","groups":[5]}

# Geometry > Shapes > Shapes around us
- Name a circle, a square, a triangle and a rectangle
- Find shapes in things we see
M e | Which one is a circle? | circle | square | triangle | rectangle | A circle is round.
M e | Which one is a triangle? | triangle | circle | rectangle | square | A triangle has three sides.
M i | Look at the plate. Which shape is it like? | circle | square | triangle | rectangle | The plate is round, like a circle.
fig {"type":"row","items":["plate"]}
M i | Which shape has four sides that are all the same? | square | rectangle | triangle | circle | A square has four equal sides.

@ Language Activities | PP1
# Greetings and Farewell > Listening and Speaking > Greetings
- Use the right greeting for the time of day
- Say goodbye politely
M e | It is morning. The sun is up. What do we say? | good morning | good night | goodbye | thank you | In the morning we say good morning.
M e | You are going to bed. What do you say? | good night | good morning | thank you | goodbye | When we go to sleep we say good night.
M e | You are going home from school. What do you say to your friends? | goodbye | good morning | good night | thank you | When we leave our friends we say goodbye.
M i | Which part of the body do we wave to say goodbye? | hand | foot | ear | nose | We wave a hand to say goodbye.

# My Home > Reading: Visual Discrimination > Same and different pictures
- Find two pictures that are the same
- Find the picture that is different
M e | Look at the picture. Find the same one. | cow | goat | dog | cat | Both pictures show a cow.
fig {"type":"row","items":["cow"]}
M e | Look at the picture. Find the same one. | key | spoon | pencil | knife | Both pictures show a key.
fig {"type":"row","items":["key"]}
M i | One picture in the row is different. Which one is it? | ball | star | egg | mango | There are three stars and one ball. The ball is different.
fig {"type":"row","items":["star","star","ball","star"]}
M i | One picture in the row is different. Which one is it? | cat | hen | fish | cow | There are three hens and one cat. The cat is different.
fig {"type":"row","items":["hen","hen","hen","cat"]}

# My Family > Reading: Phonic Awareness (a-e) > Letters a to e
- Know the letters a, b, c, d and e
- Hear the first sound in a word
M e | This is an apple. Which letter does apple start with? | a | b | c | d | Apple starts with a.
fig {"type":"row","items":["apple"]}
M e | This is a ball. Which letter does ball start with? | b | e | a | c | Ball starts with b.
fig {"type":"row","items":["ball"]}
M i | Listen: cup. Which picture starts with the same sound as cup? | cat | dog | ball | egg | Cup and cat both start with c.
M i | Listen: door. Which picture starts with the same sound as door? | dog | cat | egg | apple | Door and dog both start with d.

@ Environmental Activities | PP1
# Myself > External Body Parts > My body
- Name parts of the body we can see
- Say what the eyes, ears and nose do
M e | Which one is a foot? | foot | hand | eye | mouth | This is a foot. We stand on our feet.
M e | What do we see with? | eye | ear | nose | hand | We see with our eyes.
M e | What do we hear with? | ear | eye | foot | mouth | We hear with our ears.
M e | What do we smell with? | nose | ear | hand | eye | We smell with the nose.

# Myself > Handwashing and Brushing Teeth > Keeping clean
- Name things we use to keep clean
- Know how to use them
M e | What do we use to brush our teeth? | toothbrush | spoon | comb | cup | We brush our teeth with a toothbrush.
M e | What do we use with water to wash our hands? | soap | plate | shoe | pencil | We wash our hands with soap and water.
M i | Your hands are wet. What do you use to dry them? | towel | book | spoon | hat | We dry our hands with a clean towel.
M e | What do we use to make our hair neat? | comb | toothbrush | soap | key | We make our hair neat with a comb.

# My Home > Utensils and Furniture Used at Home > Things at home
- Name things we use at home
- Say what they are used for
M e | What do we cook food in? | pot | bed | chair | shoe | We cook food in a pot.
M e | What do we sit on? | chair | cup | spoon | plate | We sit on a chair.
M e | What do we sleep on at night? | bed | table | pot | umbrella | We sleep on a bed.
M e | What do we drink tea from? | cup | comb | table | key | We drink tea from a cup.

@ Mathematical Activities | PP2
# Pre-Number Activities > Ordering and Patterns > Patterns and order
- Say what comes next in a pattern
- Tell which group has more
M e | Look at the pattern. What comes next? | star | ball | egg | mango | The pattern is star, ball, star, ball. A star comes next.
fig {"type":"row","items":["star","ball","star","ball","?"]}
M i | Look at the colours. What comes next? | blue | red | green | yellow | The pattern is red, red, blue. After red, red comes blue.
fig {"type":"row","items":["red","red","blue","red","red","?"]}
M i | Look at the shapes. What comes next? | circle | triangle | square | rectangle | The pattern is circle, square, triangle. After triangle we start again with circle.
fig {"type":"row","items":["circle","square","triangle","circle","square","triangle","?"]}
M e | Which picture has the most stars? | 5 stars | 2 stars | 3 stars | 1 star | Five stars are more than three, two or one.

# Numbers > Number Recognition and Sequencing > Numbers and counting
- Count up to ten things
- Put numbers in order
M e | How many mangoes can you see? | 7 | 6 | 8 | 5 | Count them slowly. There are 7 mangoes.
fig {"type":"objects","item":"mango","groups":[7]}
M i | How many balls can you see? | 9 | 8 | 10 | 6 | Count them slowly. There are 9 balls.
fig {"type":"objects","item":"ball","groups":[9]}
M e | Which one is the number eight? | 8 | 3 | 6 | 9 | This is how we write eight.
M i | One number is missing. Which one is it? | 8 | 5 | 10 | 4 | We count six, seven, eight, nine. The missing number is 8.
fig {"type":"row","items":["6","7","?","9"]}

# Numbers > Putting Together and Taking Away > Putting together and taking away
- Put two small groups together and count
- Take some away and count what is left
M e | Put the mangoes together. How many are there? | 3 | 2 | 4 | 1 | Two mangoes and one more make 3.
fig {"type":"objects","item":"mango","groups":[2,1]}
M i | Put the eggs together. How many are there? | 5 | 4 | 3 | 6 | Three eggs and two eggs make 5.
fig {"type":"objects","item":"egg","groups":[3,2]}
M e | There were four balls. One is taken away. How many are left? | 3 | 4 | 1 | 5 | Four take away one leaves 3.
fig {"type":"objects","item":"ball","groups":[4],"crossed":1}
M i | There were six stars. Two are taken away. How many are left? | 4 | 2 | 6 | 5 | Six take away two leaves 4.
fig {"type":"objects","item":"star","groups":[6],"crossed":2}

@ Language Activities | PP2
# Our Neighbourhood > Reading: Letter Recognition > Letters and their sounds
- Know the letter a word starts with
- Match a big letter to its small letter
M e | This is the sun. Which letter does sun start with? | s | m | t | b | Sun starts with s.
fig {"type":"row","items":["sun"]}
M e | This is a fish. Which letter does fish start with? | f | h | t | p | Fish starts with f.
fig {"type":"row","items":["fish"]}
M i | Listen: moon. Which picture starts with the same sound as moon? | mango | fish | cup | sun | Moon and mango both start with m.
M i | Look at the big letter. Which small letter goes with it? | g | q | p | y | This is big G and small g.
fig {"type":"row","items":["G"]}

# Our School > Reading Syllables > Joining sounds
- Join two letters to read a sound
- Hear the first two letters of a word
M e | Look at the two letters. Join them. Which one do you get? | ba | da | bu | be | The letters b and a make ba.
fig {"type":"row","items":["b","+","a"]}
M e | Look at the two letters. Join them. Which one do you get? | de | be | da | du | The letters d and e make de.
fig {"type":"row","items":["d","+","e"]}
M i | This is a mango. Which two letters does mango start with? | ma | pa | mu | ta | Mango starts with ma.
fig {"type":"row","items":["mango"]}
M i | This is a banana. Which two letters does banana start with? | ba | fa | bu | na | Banana starts with ba.
fig {"type":"row","items":["banana"]}

# Time > Reading Three-Letter Words > Three-letter words
- Read short words with three letters
- Match a word to its picture
M e | Look at the picture. Which word goes with it? | **cat** | **bus** | **pen** | **sun** | The word is cat: c, a, t.
fig {"type":"row","items":["cat"]}
M i | Look at the picture. Which word goes with it? | **hen** | **pen** | **ten** | **men** | The word is hen: h, e, n.
fig {"type":"row","items":["hen"]}
M i | Look at the picture. Which word goes with it? | **cup** | **cap** | **cut** | **pup** | The word is cup: c, u, p.
fig {"type":"row","items":["cup"]}
M i | Read the word. Which picture goes with it? | bus | cup | hen | cat | The word is bus: b, u, s.
fig {"type":"row","items":["**bus**"]}

@ Environmental Activities | PP2
# Myself > Uses of Body Parts > Uses of body parts
- Say what parts of the body do
- Choose the right part for a job
M e | What do we use to taste food? | tongue | eye | ear | foot | We taste food with the tongue.
M e | What do we use to hold a pencil? | hand | foot | nose | ear | We hold a pencil with the hand.
M e | What do we use to chew food? | teeth | eye | hand | ear | We chew food with our teeth.
M e | What do we use to kick a ball? | foot | hand | ear | nose | We kick a ball with the foot.

# Our Home and Our Neighbourhood > Domestic Animals and Plants > Animals and plants
- Say what animals at home give us
- Name parts of a plant
M e | Which animal gives us milk? | cow | hen | dog | cat | A cow gives us milk to drink.
M e | Which one lays eggs? | hen | cow | dog | goat | A hen lays eggs.
M i | Which part of a plant grows under the ground? | roots | leaf | flower | stem | The roots grow under the ground and take in water.
M i | What does a plant need to grow? | water | shoe | chair | spoon | A plant needs water to grow.

# Our School > Weather Conditions and Safety > Weather and safety
- Name the weather we see
- Know things that can hurt us
M e | Which picture shows rain? | rain | sun | wind | cloud | Rain is water that falls from the clouds.
M e | It is raining. What keeps us dry? | umbrella | spoon | comb | book | An umbrella keeps the rain off us.
M e | Which one can burn you? | fire | ball | book | banana | Fire is very hot. Stay away from fire.
M i | Which one is sharp and can cut you? | knife | ball | shoe | banana | A knife is sharp. Leave it for grown-ups.
`;
