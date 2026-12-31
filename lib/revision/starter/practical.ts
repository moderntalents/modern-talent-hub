// Agriculture (Grades 4 to 6), Agriculture and Nutrition and Pre-Technical Studies (Grades 7 to 9).
// The format is explained in parse.ts.

export const PRACTICAL = String.raw`
@ Agriculture | G4
# Conserving resources > Soil > Soil and its care
- Identify types of soil
- Conserve soil
M e | Which type of soil holds the most water? | Clay soil | Sandy soil | Loam soil | Gravel | Clay has very tiny particles packed closely together, so water passes through slowly.
M i | Which type of soil is best for growing most crops? | Loam soil | Sandy soil | Clay soil | Gravel | Loam holds enough water and air, and is rich in humus.
F i | The carrying away of the top soil by water or wind is called soil ____. | erosion | Top soil is the most fertile layer, so losing it harms crops.
S i | Give two ways of preventing soil erosion on a farm. | Two ways, such as planting trees or grass, covering the soil, making terraces, contour farming, gabions or avoiding overgrazing :: tree*&!cut*&!remov*&!clear*|cut*&not|cut*&avoid*|cut*&stop*|afforest*, grass|strip*, mulch*|cover*, terrace*, contour*|across, gabion*|stone*|trench*|ditch*|drain*, graz*&not|overgraz*&not|avoid*&graz*|avoid*&overgraz*|stop*&overgraz*|prevent*&overgraz*|reduc*&graz*|reduc*&overgraz*|control*&graz*|rotat*|zero graz*|fewer animals|less animals :: 2 | Plant grass or trees to cover the soil, and make terraces on slopes. | Cover protects soil from raindrops, and terraces slow down running water.
# Growing crops > Vegetables > Growing vegetables
- Prepare a nursery and care for vegetables
M e | What is a nursery bed? | A place where seedlings are raised | A place where goats sleep | A store for tools | A type of manure | Small seeds such as sukuma wiki are first grown in a nursery, then moved to the garden.
F i | Moving seedlings from the nursery to the main garden is called ____. | transplanting ; transplantation | It is best done in the evening or on a cloudy day so that seedlings do not dry up.
M i | Why do farmers remove weeds? | Weeds take water and food from crops | Weeds feed the crops | Weeds make rain | Weeds kill pests | Weeds compete with crops for water, nutrients, light and space.
T e | Seedlings should be watered after transplanting. | true | Water helps the roots to settle into the soil and keeps the plant from drying up.
# Keeping animals > Domestic animals > Animals and their products
- Identify domestic animals and their uses
M e | Which animal gives us wool? | Sheep | Cow | Goat kept for milk | Donkey | Wool comes from the coat of a sheep and is used to make warm clothes.
M e | What is the home of a bee called? | Hive | Kennel | Coop | Sty | Farmers keep bees in hives and harvest honey. A kennel is for dogs and a coop is for hens.
F e | A young cow is called a ____. | calf | A young goat is a kid and a young sheep is a lamb.
S a | Give two reasons why a farmer should keep an animal's house clean. | Two reasons, such as preventing diseases, keeping away pests, clean milk or eggs, comfort, or no bad smell :: disease*|sick*|germ*|infect*|ill|illness*|healthy, pest*|parasite*|flies|ticks|fleas, milk|egg*|produc*, comfort*|happy, smell* :: 2 | A clean house prevents diseases, and keeps the milk and eggs clean. | Dirt and wetness help germs and pests to grow.

@ Agriculture | G5
# Conserving resources > Water > Saving and using water
- Harvest and conserve water for farming
M e | Which of these is a way of harvesting rainwater? | Collecting water from the roof into a tank | Leaving the tap open | Cutting down trees | Burning grass | Gutters lead rain from the roof to a tank, so it can be used in the dry season.
F i | Covering the soil with dry grass or leaves to keep it moist is called ____. | mulching ; mulch | Mulch reduces the water lost by evaporation and also stops weeds from growing.
M i | Which is the best time of day to water a garden? | Early morning or evening | Midday | When it is raining | Any time it is hottest | When it is cooler, less water is lost to the air.
T e | Water used for washing vegetables can be reused to water a garden. | true | Reusing clean waste water saves water.
# Growing crops > Manure and pests > Compost manure and pests
- Prepare compost manure
- Control pests safely
M e | Which of these should NOT be put in a compost heap? | Plastic bags | Vegetable peelings | Dry leaves | Animal droppings | Plastic does not rot, so it spoils the compost.
F i | A living thing that damages crops, such as a weevil or an aphid, is called a ____. | pest ; crop pest | Pests eat or suck crops and lower the harvest.
M i | Why is compost manure turned from time to time? | To let in air so that it rots well | To make it heavier | To keep it cold | To dry it completely | The tiny living things that rot the materials need air.
S a | Name two ways of controlling pests without using chemicals. | Two ways, such as hand picking, traps, ash, a scarecrow, crop rotation, helpful animals, weeding or planting early :: hand*|pick*, trap*, ash|ashes, scarecrow*, rotat*, ladybird*|ladybug*|chicken*|cat|cats|bird*|predator*, weed*|clean*, neem|pepper|garlic, early|right time|on time, uproot*|resistant :: 2 | A farmer can pick insects by hand, and practise crop rotation. | These ways are cheap and safe for people, bees and soil.
# Keeping animals > Small animals > Keeping poultry and rabbits
- Care for small domestic animals
M e | How many days do chicken eggs normally take to hatch? | 21 | 7 | 40 | 60 | Under a broody hen or in an incubator, chicks hatch after about 21 days.
F e | The house of a rabbit is called a ____. | hutch ; rabbit hutch | A hutch is raised above the ground to keep the rabbits dry and safe.
M i | Why is grit given to chickens that are kept indoors? | It helps them to grind their food | It makes them sleep | It cleans their feathers | It cures all diseases | Chickens have no teeth. Small stones in the gizzard grind their food.
S i | Give two things a farmer must provide for healthy rabbits. | Two things, such as food, water, a dry house or hutch, space or treatment :: food|feed*|leaves|grass|hay|vegetable*|pellet*|carrot*, water, hutch*|house*|shelter|home|cage*, space|exercise, medicine*|vaccin*|treat* :: 2 | Rabbits need fresh green food, and clean water with a dry hutch. | Food, water, space and cleanliness keep every farm animal healthy.

@ Agriculture | G6
# Conserving resources > Soil and trees > Soil fertility and agroforestry
- Explain ways of improving soil fertility
M e | Growing trees together with crops or animals is called | agroforestry | poultry farming | fishing | mining | The trees give shade, fuel, fodder and fertile soil while the crops grow.
F i | Growing different types of crops on the same piece of land in different seasons is called crop ____. | rotation | Crop rotation helps to control pests and keeps the soil fertile.
M i | Which crop adds nitrogen to the soil? | Beans | Maize | Cassava | Sugar cane | Beans are legumes. Their roots have nodules with bacteria that trap nitrogen from the air.
T i | Growing maize on the same land every season keeps the soil fertile. | false | Maize keeps using the same nutrients, so the soil becomes poor and pests build up.
# Growing crops > Harvesting > Harvesting and storage
- Harvest and store crops safely
M e | Why is maize dried before it is stored? | To prevent it from rotting | To make it heavier | To change its colour | To help it germinate | Wet grain grows mould. Some moulds make poisons called aflatoxins.
M i | Which insect commonly damages stored maize? | Weevil | Bee | Butterfly | Dragonfly | Weevils make holes in the grains and eat the inside.
F i | A raised store with good air flow for keeping maize is called a ____. | granary ; crib ; maize crib | It is raised above the ground to keep away dampness and rats.
S a | Explain two things a farmer should do to a grain store before putting in the new harvest. | Two things, such as cleaning it, repairing leaks or holes, keeping out rats, treating it against insects or keeping it dry :: clean*|sweep*|swept|remov*|wash*, repair*|leak*|seal*|holes|fix*|roof, rat|rats|rodent*, dusting|treat*|spray*|fumigat*|pesticide*|insect*|chemical*|weevil*, dry|drying|ventilat* :: 2 | Clean the store and remove old grain, and repair any leaks or holes. | Old grain hides weevils, and leaks let in water that causes mould.
# Farming as a business > Marketing > Records and marketing
- Keep simple farm records
- Work out profit
M e | Why does a farmer keep records? | To know what was spent and earned | To please the neighbours | To make crops grow | To stop the rain | Records show whether the farm is making a profit and help the farmer to plan.
F i | A farmer spent KSh 1,500 on tomatoes and sold them for KSh 2,300. The profit was KSh ____. | 800 | Profit = sales − costs = 2,300 − 1,500 = 800.
M i | Tomatoes are cheap at harvest time because | there are very many in the market | nobody eats tomatoes | they do not rot | they are not ripe | When supply is high, prices go down.
S i | Suggest two ways in which a farmer can get a better price for tomatoes. | Two ways, such as sorting and cleaning, packing, finding a better market, processing, selling as a group, advertising or storing :: sort*|grad*|clean*|quality|wash*, pack*, market*|hotel*|school*|buyer*|customer*, process*|sauce|paste|juice|dried, group*|cooperative*, advert*|online|social media, store|storing|wait*|cold :: 2 | Sort and pack them neatly, and look for buyers such as hotels. | Good quality, good timing and a good market all raise the price.

@ Agriculture and Nutrition | G7
# Conservation of agricultural environment > Soil > Soil pollution and water conservation
- Identify causes and control of soil pollution
M e | Which of these pollutes the soil? | Used batteries | Compost manure | Mulch | Earthworms | Batteries contain harmful metals that poison the soil.
F i | Growing crops along the slope's level lines, instead of up and down, is called ____ farming. | contour | Each row acts as a small barrier that slows down running water.
M i | How can a farmer reduce soil pollution from chemicals? | Use the right amount and follow the label | Pour the rest in a river | Double the amount | Bury the containers near a well | Using only what is needed and disposing of containers safely protects soil, water and people.
T i | Chemical fertiliser can never harm the soil, however much is used. | false | Too much can make the soil acidic and be washed into rivers.
# Crop production > Crop establishment > Preparing land and planting
- Prepare land suitably for different crops
M e | Which planting material is used to grow Irish potatoes? | Tubers | Leaves | Flowers | Suckers | Potato tubers have buds, called eyes, which grow into new plants.
M i | Small seeds such as carrot need a soil that is | broken into fine particles | full of large lumps | full of stones | covered with water | A fine tilth lets small seeds touch the soil and take in water easily.
F i | Removing extra seedlings so that the remaining ones have enough space is called ____. | thinning | Thinning reduces competition for light, water and nutrients.
S a | Give two reasons for preparing land early, before the rains. | Two reasons, such as killing weeds, planting on time, water soaking in, looser soil, or old plants rotting :: weed*, early|on time|first rain*|when it rains|start of the rain*|ready, soak*|infiltrat*|absorb*|water, loose*|soft*, rot|rots|rotting|decompos*|fertil*|manure, pest* :: 2 | Early preparation kills weeds, and lets the farmer plant on time to use the first rains. | Early planting usually gives a better harvest because the crop uses the whole rainy season.
# Food and nutrition > Nutrients > Nutrients and balanced diet
- Classify foods by their main nutrients
- Plan a balanced meal
M e | Which food is richest in protein? | Beans | Rice | Oranges | Cooking fat | Proteins build and repair the body. Beans, eggs, fish, milk and meat are good sources.
M i | Lack of iron in the diet can cause | anaemia | scurvy | rickets | goitre | Iron helps to make red blood cells. Green vegetables, liver and beans contain iron.
F i | Vitamin C is found in fruits such as oranges and guavas. Lack of it causes ____. | scurvy | Scurvy causes bleeding gums and wounds that heal slowly.
S a | Plan a balanced lunch using foods found in Kenya. Name the food for energy, the food for body building and the food for protection. | Energy food such as ugali, rice, chapati or potatoes :: ugali, rice, chapati, potato*, maize, cassava, githeri, bread, mukimo, matoke, banana*, spaghetti, pasta, noodles, porridge, uji, yam*, arrowroot*, nduma, millet, sorghum, @energy ;; Body-building food such as beans, fish, meat or eggs :: bean*, fish, omena, meat, beef, egg*, chicken, green grams, ndengu, milk, lentil*, peas, mutton, pork, liver, goat, njahi, soya, @body, @build* ;; Protective food such as vegetables or fruit :: sukuma*, spinach, cabbage, vegetable*, fruit*, orange*, mango*, kale*, managu, terere, avocado, carrot*, pawpaw, tomato*, greens, guava*, pineapple*, watermelon*, skuma*, kachumbari, @protect*, @* | Ugali for energy, beans for body building, and sukuma wiki with an orange for protection. | A balanced meal has all three groups, in the right amounts, with enough water.

@ Agriculture and Nutrition | G8
# Conservation of agricultural environment > Soil conservation > Soil conservation measures
- Choose suitable soil conservation measures
M e | What is the main purpose of terraces? | To slow down running water on slopes | To make the farm beautiful | To keep cows | To store grain | Terraces cut a long slope into steps, so water moves slowly and carries less soil.
F i | Wire boxes filled with stones and placed across gullies are called ____. | gabions ; gabion | Gabions slow the water and trap soil in the gully.
M i | Which practice makes soil erosion worse? | Overgrazing | Mulching | Planting grass strips | Cover cropping | When animals eat all the grass, the soil is left bare.
T i | Cover crops such as sweet potatoes protect the soil from raindrops. | true | Their leaves spread over the ground and break the force of the rain.
# Animal production > Animal handling > Caring for farm animals
- Handle and feed animals humanely
M e | Which sign shows that a cow may be sick? | It refuses to eat | It chews cud | It drinks water | It walks with the herd | Loss of appetite, dullness and standing alone are common signs of illness.
M i | Cutting grass and carrying it to animals kept in a unit is called | zero grazing | free range | tethering | nomadic herding | In zero grazing the animals stay in a unit, so little land is needed and manure is easy to collect.
F i | Small animals that suck blood from cattle and spread diseases such as East Coast fever are called ____. | ticks ; tick | Farmers control ticks by dipping or spraying their animals.
S a | Give two reasons for treating farm animals kindly. | Two reasons, such as preventing pain and stress, better production, safer handling or healthier animals :: pain*|stress*|injur*|suffer*|hurt*|fear*|feel*, produc*|milk|egg*|grow*, safe*|calm*|easy|easier|attack*|kick*|bite*, healthy|sick*|disease* :: 2 | Kind handling prevents pain and stress, and calm animals produce more milk. | Animal welfare is right in itself, and it also makes farming safer and more profitable.
# Food and nutrition > Cooking > Cooking methods and food hygiene
- Use suitable methods of cooking
- Prevent food poisoning
M e | Which cooking method uses hot water vapour? | Steaming | Frying | Roasting | Baking | Steaming cooks food in the vapour of boiling water and keeps most of the nutrients.
M i | Why should vegetables be cooked for a short time? | To keep their vitamins | To make them bitter | To use more fuel | To remove all the fibre | Long cooking destroys vitamin C and other nutrients.
F i | Raw meat and cooked food should be kept apart to prevent cross-____. | contamination | Germs from raw meat can move to food that is ready to eat.
T e | Hands should be washed with soap before handling food. | true | Soap and water remove germs that cause diarrhoea and other illnesses.

@ Agriculture and Nutrition | G9
# Conservation of agricultural environment > Integrated farming > Organic and integrated farming
- Explain the principles of integrated and organic farming
M e | Which of these is used in organic farming? | Compost manure | Chemical fertiliser | Chemical weedkiller | Chemical pesticide | Organic farming uses natural materials instead of manufactured chemicals.
M i | In integrated farming, how can the waste from cows be used? | As manure for crops or to make biogas | As feed for people | As a pesticide container | As drinking water | One part of the farm feeds another: cows give manure, crops give fodder.
F i | The gas made from animal waste and used for cooking is called ____. | biogas ; bio-gas | A biogas unit gives clean fuel, and the slurry left behind is good manure.
S a | Explain two advantages of integrated farming to a small-scale farmer. | Two advantages, such as reusing waste and lowering costs, several sources of income, less risk, or more food :: waste*|reus*|recycl*|manure|fertili*|cost*&!more&!increas*&!high*|cheap*|save*, income|more money|gets money|earn*|source*|products|variety, risk*&!more&!increas*&!high*|fail*&!more, food :: 2 | Waste from one part is reused in another, which lowers costs. The farmer also has several sources of income, so the risk is lower. | If one crop fails, the animals or fish can still earn money.
# Crop production > Crop improvement > Grafting and crop management
- Describe grafting and its benefits
M e | In grafting, the part that provides the roots is called the | rootstock | scion | bud only | fruit | The rootstock has the roots. The scion is the upper part joined to it.
M i | Which is an advantage of a grafted mango tree? | It bears fruit earlier | It never needs water | It has no leaves | It cannot get diseases | The scion comes from a mature tree, so the grafted tree fruits earlier.
F i | The upper part of the plant that is joined to the rootstock is called the ____. | scion | The scion is chosen for good fruit.
T i | A mango branch can be grafted onto a maize plant. | false | Both parts used in grafting should be from closely related plants. A mango and a maize plant are not closely related, so they cannot join.
# Food and nutrition > Meal planning > Planning meals for different people
- Plan meals for people with different needs
M e | Who needs extra calcium for growing bones? | A growing child | A stone | A person who never moves | Nobody | Calcium builds strong bones and teeth. Milk and small fish such as omena are good sources.
M i | Which advice is best for a person with high blood pressure? | Eat less salt | Eat more salt | Stop eating vegetables | Drink no water | Too much salt can raise blood pressure.
F i | Rough plant material in food that helps to prevent constipation is called dietary ____. | fibre ; fiber | Whole grains, fruits and vegetables are rich in fibre.
L a | Explain four things to think about when planning family meals. | Four things, such as the family's needs, the money available, foods in season, time, cooking skills or equipment, variety, and culture or likes :: age*|health*|activit*|pregnan*|child*|sick*|need*|nutritional, number of*|size|how many, money|cost*|budget*|afford*|cheap*|income|price*, season*|local*|in the market, time, skill*|fuel|equipment, variety|colour*|tast*|boring, cultur*|religio*|like*|dislike*|tradition*|prefer* :: 4 | Think about the age and health of each person, the money available, foods that are in season, the time and fuel for cooking, and variety, so that meals are not boring. | A good plan gives each person the nutrients they need at a cost the family can afford.

@ Pre-Technical Studies | G7
# Foundations of pre-technical studies > Safety > Safety in the workplace
- Identify safety signs and rules
M e | What should you wear to protect your eyes when grinding metal? | Goggles | Gloves only | Sandals | A scarf | Goggles stop hot sparks and small pieces from entering the eyes.
M i | What should be done first when someone gets an electric shock and is still touching the wire? | Switch off the power | Pull them with bare hands | Pour water on them | Run away | Touching the person can pass the current to you. Switch off the power first, then call for help.
T e | Tools should be returned to their proper place after use. | true | This prevents accidents and loss, and makes tools easy to find.
S i | Give two causes of accidents in a workshop. | Two causes, such as playing, not wearing protective clothing, breaking rules, wet floors, poor light, damaged tools or an untidy place :: play*|careless*|attention|running|run, protective&not|protective&no|protective&lack*|protective&fail*|protective&forget*|goggles&not|goggles&no|goggles&lack*|goggles&fail*|goggles&forget*|gloves&not|gloves&no|gloves&lack*|gloves&fail*|gloves&forget*|overall*&not|overall*&no|overall*&lack*|overall*&fail*|overall*&forget*|apron*&not|apron*&no|apron*&lack*|apron*&fail*|apron*&forget*, not follow*|ignor*|rules&not|rules&fail*|rules&break*|rules&broke*|rules&disobey*|wrongly|misus*|untrained|training, wet|slippery|spill*, light*|dark, damaged|broken|faulty|blunt|wires|wiring, untidy|scattered|dirty|left on|on the floor :: 2 | Playing with tools, and working on a wet floor. | Accidents come from unsafe actions and unsafe places. Both can be prevented.
# Communication > Drawing > Technical drawing
- Identify drawing instruments and types of lines
M e | Which instrument is used to draw circles? | A pair of compasses | A set square | A T-square | A protractor | The compass point stays at the centre while the pencil goes round it.
F i | An instrument used to measure angles is called a ____. | protractor | A protractor is marked in degrees, usually from 0° to 180°.
M i | In technical drawing, what does a line of short dashes usually show? | A hidden edge | A visible edge | The centre of a circle | A dimension | Hidden edges are drawn as short dashes. Visible edges are drawn as thick continuous lines.
F a | A drawing is made to a scale of 1:10. A table 120 cm long will be drawn ____ cm long. | 12 ; 12cm | 1:10 means the drawing is 10 times smaller. 120 ÷ 10 = 12 cm. | Multiplying by 10 instead of dividing.
# Entrepreneurship and materials > Materials > Metals and non-metals
- Classify materials by their properties
M e | Which of these is a non-metal? | Rubber | Copper | Iron | Aluminium | Rubber is flexible and does not conduct electricity. The other three are metals.
M i | Why are electric wires made of copper covered with plastic? | Copper conducts and plastic insulates | Plastic conducts and copper insulates | Both are insulators | Plastic is heavier | The current flows in the copper, and the plastic keeps people safe.
F i | The brown coating that forms on iron left in wet air is called ____. | rust | Iron rusts when it meets both water and oxygen. Paint or oil keeps them away.
T i | All metals are attracted by a magnet. | false | Iron, steel, nickel and cobalt are attracted. Copper and aluminium are not.

@ Pre-Technical Studies | G8
# Foundations of pre-technical studies > Computers > Computer systems and safety
- Identify parts of a computer system
- Use computers and the internet safely
M e | Which of these is an input device? | Keyboard | Monitor | Printer | Speaker | An input device sends information into the computer. The others give information out.
M i | Which is the strongest password? | T7#mango!Rain42 | 123456 | password | brian | A strong password is long and mixes letters, numbers and signs. Never use a password shown as an example.
F i | The part of the computer that carries out instructions and is called its "brain" is the ____. | CPU ; central processing unit ; processor | The central processing unit processes the data and controls the other parts.
S a | Give two ways of staying safe online. | Two ways, such as keeping passwords and personal details private, not talking to strangers, not opening unknown links, telling an adult, or logging out :: password*&!shar*&!tell*&!giv*|password*&not|password*&avoid*|password*&stop*|personal&!shar*&!tell*&!giv*|personal&not|personal&avoid*|personal&stop*|details&!shar*&!tell*&!giv*|details&not|details&avoid*|details&stop*|address&!shar*&!tell*&!giv*|address&not|address&avoid*|address&stop*|phone number&!shar*&!tell*&!giv*|phone number&not|phone number&avoid*|phone number&stop*|photo*&!shar*&!tell*&!giv*|photo*&not|photo*&avoid*|photo*&stop*|private|secret, stranger*, link*|website*|download*, adult|parent*|teacher|report*, block*|antivirus, log out|logging out|sign out :: 2 | Do not share your password or personal details, and tell a trusted adult if a stranger contacts you. | Information shared online is hard to take back, so think before you share.
# Communication > Drawing > Orthographic and oblique drawing
- Interpret drawings of simple solids
M e | How many main views are usually shown in an orthographic drawing? | Three | One | Six | Ten | They are the front elevation, the end elevation and the plan.
F i | The view of an object seen from directly above is called the ____. | plan ; plan view ; top view | The front view is the front elevation, and the view from the side is the end elevation.
M i | In a cabinet oblique drawing, the slanting lines are drawn | at half their real length | at double their real length | at full length | as curves | Halving the slanting lines makes the drawing look more real. In cavalier drawing they are drawn at full length.
T i | In an oblique drawing, the front face is drawn in its true shape. | true | The front is drawn flat, and the depth is drawn slanting, often at 45°.
# Entrepreneurship and materials > Business > Business and money
- Work out profit and prepare a simple budget
M e | A person who starts a business and takes risks to make a profit is called | an entrepreneur | a customer | a cashier | a passenger | Entrepreneurs see a need, bring resources together and take the risk.
F i | Rehema buys 20 pencils at KSh 8 each and sells them all at KSh 12 each. Her profit is KSh ____. | 80 | Profit on one pencil is 12 − 8 = 4. For 20 pencils, 20 × 4 = 80.
M i | What is a budget? | A plan of income and spending | A list of customers | A type of loan | A receipt | A budget helps us to spend wisely and save for our goals.
S i | Give two qualities of a good entrepreneur. | Two qualities, such as creative, takes risks, hardworking, honest, patient, confident, determined, organised, respectful or a good leader :: creativ*|innovat*|imaginat*, risk*, vision*|goal*, hard*, honest*|integrity|trustworth*, patien*, confiden*, persist*|determin*|persever*, disciplin*, organis*|organiz*|time management|plan*, polite|respect*|kind*|friendly, leader*, communicat* :: 2 | A good entrepreneur is creative and hardworking. | Creative people see opportunities, and hard work turns them into a business.

@ Pre-Technical Studies | G9
# Foundations of pre-technical studies > Safety > Fire safety and first aid
- Classify fires and choose the right way to put them out
M e | Which three things does a fire need to burn? | Heat, fuel and oxygen | Water, fuel and sand | Heat, water and smoke | Oxygen, sand and wood | This is called the fire triangle. Remove one of them and the fire goes out.
M i | Why should water not be used on a burning pan of oil? | It spreads the burning oil | It makes the oil cold too slowly | It is too expensive | It turns into oil | Water sinks below the oil, boils suddenly and throws burning oil around. Cover the pan instead.
F i | Covering a small fire with a fire blanket works by cutting off the supply of ____. | oxygen ; air | Without oxygen from the air, the fire cannot burn.
S a | Describe three things to do when a fire breaks out in a school workshop. | Raise the alarm or shout for help :: alarm, shout*, alert*, scream*, bell ;; Leave calmly by the nearest safe exit and gather at the assembly point :: exit*, leave, evacuat*, assembly, move out, get out, go out, run out, run outside, go outside, walk out ;; Call the fire service or teacher, or switch off the power if it is safe :: call*, teacher*, fire brigade, fire service, switch off, power, electricity, extinguish*, 999, 112 | Raise the alarm, leave calmly by the nearest exit and go to the assembly point, and call the fire service. | People come first. Never go back into a burning building to collect things.
# Communication > Computer applications > Spreadsheets and coding
- Use simple formulas in a spreadsheet
- Follow simple programs
M e | In a spreadsheet, the box where a row and a column meet is called a | cell | page | slide | folder | Each cell has a name, such as B3 for column B and row 3.
F i | In a spreadsheet, every formula begins with the sign ____. Write the sign or its name. | = ; equals ; equal ; equals sign ; equal sign | The equals sign tells the program to work out an answer instead of showing the text.
M i | Cells A1, A2 and A3 contain 4, 6 and 5. What does the formula SUM(A1:A3) give? | 15 | 9 | 465 | 10 | SUM adds all the cells from A1 to A3: 4 + 6 + 5 = 15.
M a | A program sets n to 2, then repeats "multiply n by 3" two times. What is n at the end? | 18 | 12 | 6 | 8 | Start with 2. After the first time n is 6, and after the second time n is 18. | Multiplying 2 × 3 × 2 and getting 12.
# Entrepreneurship and materials > Business > Financial services and business plans
- Identify financial services
- Explain the parts of a business plan
M e | Which of these is a safe place to save money? | A bank or registered SACCO | Under a mattress | In an open drawer | With a stranger | Banks and registered SACCOs keep money safe and may pay interest.
F i | KSh 5,000 is saved for one year at 6% simple interest a year. The interest is KSh ____. | 300 | Interest = 5,000 × 6 ÷ 100 × 1 = 300.
M i | Extra money paid back for using a loan is called | interest | profit | capital | change | The lender charges interest as the price of borrowing.
S a | Give two reasons why a business needs a plan. | Two reasons, such as setting goals, guiding the owner, getting a loan, planning costs and risks, or knowing the customers :: goal*|direction|target*|guid*|focus*|objective*|know what|success*|succeed*, loan*|bank*|investor*|capital|fund*, cost*|risk*|budget*|how much money|spend*|profit*, customer*|market*|competit* :: 2 | A plan gives the business clear goals, and helps the owner to get a loan from a bank. | Writing a plan makes the owner think about customers, costs and risks before spending money.
`;
