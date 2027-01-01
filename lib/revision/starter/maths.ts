// Mathematics, Grades 4 to 9. The format is explained in parse.ts.

export const MATHS = String.raw`
@ Mathematics | G4
# Numbers > Whole numbers > Place value
- Read and write numbers up to 10,000
- Identify the place value and total value of digits
M e | What is the place value of 6 in 4,638? | Hundreds | Tens | Thousands | Ones | From the right the places are ones, tens, hundreds, thousands. 6 is the third digit from the right, so it is in the hundreds place.
F e | The total value of 7 in 7,215 is ____. | 7000 | 7 is in the thousands place, so its total value is 7 × 1,000 = 7,000. | Writing only 7. Total value is the digit multiplied by its place.
M i | Which number is three thousand and forty-five? | 3,045 | 3,450 | 345 | 30,045 | Three thousand has a 3 in the thousands place. There are no hundreds, so we write 0, then 45. | Forgetting the 0 that holds the hundreds place.
S a | Use the digits 5, 0, 8 and 2 once each to write the largest and the smallest four-digit numbers. | Largest is 8,520 :: 8520, @largest, @biggest, @greatest, @highest ;; Smallest is 2,058 :: 2058, @smallest, @least, @lowest | The largest is 8,520 and the smallest is 2,058. | For the largest, put the biggest digits first. For the smallest, start with the smallest digit that is not 0, then put 0 next. | Starting the smallest number with 0. That gives a three-digit number.
# Numbers > Fractions > Understanding fractions
- Identify a fraction as part of a whole
- Compare fractions with the same denominator
M e | What fraction of the bar is shaded? | $\frac{3}{8}$ | $\frac{5}{8}$ | $\frac{3}{5}$ | $\frac{8}{3}$ | The bar has 8 equal parts and 3 are shaded. The number of parts goes at the bottom and the shaded parts go on top. | Comparing shaded parts with unshaded parts instead of with all the parts.
fig {"type":"fraction","parts":8,"shaded":3}
T e | $\frac{5}{9}$ is greater than $\frac{4}{9}$. | true | Both fractions have ninths. 5 ninths is more than 4 ninths.
M i | Which fraction is equal to $\frac{1}{2}$? | $\frac{4}{8}$ | $\frac{2}{6}$ | $\frac{3}{5}$ | $\frac{1}{4}$ | Multiply the top and bottom of $\frac{1}{2}$ by 4 to get $\frac{4}{8}$.
F a | Akinyi ate $\frac{2}{7}$ of a chapati and her brother ate $\frac{3}{7}$. The fraction they ate altogether is ____. Write it like 1/2. | 5/7 | The denominators are the same, so add the tops: 2 + 3 = 5. The answer is 5/7. | Adding the bottoms as well and writing 5/14.
# Measurement > Area and time > Area and time in daily life
- Work out the area of rectangles by counting or multiplying
- Convert hours to minutes
M e | How many minutes are there in 2 hours? | 120 | 60 | 200 | 100 | One hour has 60 minutes, so 2 hours have 2 × 60 = 120 minutes. | Using 100 minutes for one hour.
F i | The area of the rectangle is ____ square centimetres. | 24 ; 24 cm2 ; 24 square centimetres | Area = length × width = 6 × 4 = 24 square centimetres. | Adding the sides. That gives the distance around, not the area.
fig {"type":"rectangle","width":"6 cm","height":"4 cm"}
M i | A lesson starts at 8:20 a.m. and lasts 35 minutes. When does it end? | 8:55 a.m. | 8:45 a.m. | 9:05 a.m. | 8:35 a.m. | Add 35 minutes to 20 minutes: 20 + 35 = 55. The lesson ends at 8:55 a.m.
S a | A square kitchen garden has sides of 9 m. Work out its area and the distance around it. | Area is 81 square metres :: 81*, @area ;; Distance around is 36 m :: 36*, @distance, @perimeter, @around, @* | Area = 9 × 9 = 81 square metres. Distance around = 4 × 9 = 36 m. | A square has four equal sides. Multiply side by side for the area, and add the four sides for the distance around.

@ Mathematics | G5
# Numbers > Whole numbers > Operations on whole numbers
- Add, subtract, multiply and divide whole numbers
- Use the correct order of operations
F e | 4,506 + 2,738 = ____ | 7244 | Line up the places and add: 6 + 8 = 14, 0 + 3 + 1 = 4, 5 + 7 = 12, 4 + 2 + 1 = 7. The answer is 7,244. | Forgetting to carry.
M e | What is 36 × 25? | 900 | 252 | 800 | 925 | 36 × 25 = 36 × 100 ÷ 4 = 3,600 ÷ 4 = 900.
M i | A farmer packs 384 oranges equally into 12 bags. How many oranges are in each bag? | 32 | 30 | 34 | 42 | Divide: 384 ÷ 12 = 32. Check: 32 × 12 = 384.
S a | Work out 40 − 6 × 5 + 8 and say which operation you did first. | Answer is 18 :: 18 ;; Multiplication is done first :: multipl*, times, 6 x 5, 6x5, 30, !subtract*&first&!multipl*&!times&!not, !subtracted before, !subtraction before, !minus before, !add*&first&!multipl*&!times&!not, !not multipl*, !not do multiplication, !not do times | Multiply first: 6 × 5 = 30. Then 40 − 30 + 8 = 18. | Multiplication comes before addition and subtraction. After that, work from left to right. | Doing 40 − 6 first and getting 178.
# Numbers > Decimals > Decimals up to hundredths
- Identify the place value of decimals
- Order, add and subtract decimals
M e | What is the place value of 7 in 3.47? | Hundredths | Tenths | Ones | Hundreds | The first digit after the point is tenths and the second is hundredths. 7 is the second one.
M i | Which of these numbers is the largest? | 0.6 | 0.45 | 0.09 | 0.52 | Compare the tenths first. 0.6 has 6 tenths, which is more than 4, 0 or 5 tenths. | Thinking 0.45 is larger than 0.6 because 45 is larger than 6.
F i | 5.3 + 2.48 = ____ | 7.78 | Write 5.3 as 5.30 and line up the points: 5.30 + 2.48 = 7.78. | Lining up the last digits instead of the decimal points.
F a | Wafula had a rope 6 m long. He cut off 2.75 m. The length left is ____ m. | 3.25 ; 3.25m | Write 6 as 6.00. Then 6.00 − 2.75 = 3.25 m.
# Data handling > Data representation > Bar graphs
- Read and interpret bar graphs
M e | On which day were the most trees planted? | Thursday | Monday | Tuesday | Wednesday | The tallest bar is Thursday, with 12 trees.
fig {"type":"bars","labels":["Mon","Tue","Wed","Thu"],"values":[8,5,10,12],"unit":"trees","caption":"Trees planted by the environment club"}
F e | The graph shows trees planted by a club. The number planted altogether is ____. | 35 | Add all the bars: 8 + 5 + 10 + 12 = 35.
fig {"type":"bars","labels":["Mon","Tue","Wed","Thu"],"values":[8,5,10,12],"unit":"trees","caption":"Trees planted by the environment club"}
M i | How many more pupils walk to school than come by bus? | 11 | 7 | 18 | 25 | 18 pupils walk and 7 come by bus. 18 − 7 = 11. | Adding the two numbers. "How many more" means subtract.
fig {"type":"bars","labels":["Walk","Bus","Bicycle"],"values":[18,7,5],"unit":"pupils","caption":"How Grade 5 pupils come to school"}
T i | In a bar graph, all the bars should have the same width. | true | Equal widths make the comparison fair, because only the height should show the amount.

@ Mathematics | G6
# Numbers > Fractions > Adding and subtracting fractions
- Add and subtract fractions using the LCM
- Work with mixed numbers
M e | What is $\frac{1}{2} + \frac{1}{4}$? | $\frac{3}{4}$ | $\frac{2}{6}$ | $\frac{1}{3}$ | $\frac{2}{4}$ | Change $\frac{1}{2}$ to $\frac{2}{4}$. Then $\frac{2}{4} + \frac{1}{4} = \frac{3}{4}$. | Adding tops and bottoms to get $\frac{2}{6}$.
F i | $\frac{5}{6} - \frac{1}{3}$ = ____. Write the answer in its simplest form, like 3/4. | 1/2 | The LCM of 6 and 3 is 6. $\frac{5}{6} - \frac{2}{6} = \frac{3}{6} = \frac{1}{2}$. | Leaving the answer as 3/6 instead of simplifying.
M i | Write $\frac{11}{4}$ as a mixed number. | $2\frac{3}{4}$ | $3\frac{2}{4}$ | $2\frac{1}{4}$ | $1\frac{7}{4}$ | 11 ÷ 4 = 2 remainder 3, so it is 2 wholes and 3 quarters.
S a | Njeri used $1\frac{1}{2}$ kg of flour on Monday and $2\frac{2}{3}$ kg on Tuesday. How much flour did she use altogether? Show the common denominator. | Uses 6 as the common denominator :: 6, 3/6, 4/6, sixths ;; Total is 4 1/6 kg :: 4 1/6*, 4 and 1/6*, 25/6* | 1 3/6 + 2 4/6 = 3 7/6 = 4 1/6 kg. | The LCM of 2 and 3 is 6. Add the wholes, add the fractions, then change $\frac{7}{6}$ to $1\frac{1}{6}$.
# Numbers > Percentages > Percentages
- Change fractions to percentages
- Find the percentage of a quantity
M e | What is $\frac{1}{4}$ as a percentage? | 25% | 14% | 40% | 4% | $\frac{1}{4} \times 100 = 25$, so it is 25%.
F e | 10% of 450 is ____. | 45 | 10% means 10 out of 100, which is the same as dividing by 10. 450 ÷ 10 = 45.
M i | Barasa scored 18 out of 24 in a quiz. What percentage is that? | 75% | 18% | 72% | 80% | $\frac{18}{24} = \frac{3}{4}$ and $\frac{3}{4}$ of 100 is 75, so he scored 75%.
F a | A shirt costs KSh 800. The price is reduced by 15%. The new price is KSh ____. | 680 | 15% of 800 = 120. New price = 800 − 120 = 680. | Stopping at 120, which is the reduction and not the new price.
# Geometry > Angles and shapes > Angles and triangles
- Identify types of angles
- Work out missing angles
M e | What type of angle is shown? | Obtuse angle | Acute angle | Right angle | Reflex angle | It is larger than 90° but smaller than 180°, so it is obtuse.
fig {"type":"angle","degrees":125,"label":"125°"}
F i | Two angles of a triangle are 65° and 45°. The third angle is ____ degrees. | 70 ; 70° ; 70 degrees | The angles of a triangle add up to 180°. 180 − 65 − 45 = 70.
M i | What is the area of this right-angled triangle? | 24 square centimetres | 48 square centimetres | 14 square centimetres | 28 square centimetres | Area = $\frac{1}{2}$ × base × height = $\frac{1}{2}$ × 8 × 6 = 24. | Forgetting to halve. 8 × 6 = 48 is the area of the whole rectangle.
fig {"type":"triangle","base":"8 cm","height":"6 cm","right":true}
T a | A triangle can have two obtuse angles. | false | Two obtuse angles would already add up to more than 180°, but all three angles together make exactly 180°.

@ Mathematics | G7
# Numbers > Factors > Factors, LCM and GCD
- Express numbers as products of prime factors
- Find the GCD and LCM
M e | Which of these is a prime number? | 29 | 27 | 21 | 39 | 29 can be divided exactly only by 1 and 29. The others can all be divided by 3.
F i | The GCD of 24 and 36 is ____. | 12 | 24 = 2 × 2 × 2 × 3 and 36 = 2 × 2 × 3 × 3. They share 2 × 2 × 3 = 12.
M i | Which is 60 written as a product of prime factors? | $2^{2} \times 3 \times 5$ | $4 \times 15$ | $2 \times 3 \times 10$ | $2 \times 3^{2} \times 5$ | 60 = 2 × 2 × 3 × 5. All of these are prime, and 2 appears twice. | Stopping while there are still numbers such as 4, 10 or 15 that are not prime.
S a | Two bells ring together at 8:00 a.m. One rings every 12 minutes and the other every 18 minutes. When will they next ring together? | Finds the LCM of 12 and 18 as 36 :: 36*, !11:36, !216 ;; Time is 8:36 a.m. :: 8:36*, 8.36* | The LCM of 12 and 18 is 36, so they ring together after 36 minutes, at 8:36 a.m. | They ring together after a number of minutes that both 12 and 18 divide. The smallest is the LCM, 36.
# Algebra > Algebraic expressions and equations > Linear equations
- Simplify algebraic expressions
- Form and solve linear equations in one unknown
M e | Simplify $5x + 3x - 2x$. | $6x$ | $10x$ | $6$ | $8x - 2$ | These are like terms, so work with the numbers in front: 5 + 3 − 2 = 6. The answer is $6x$.
F e | If $x + 9 = 21$, then $x$ = ____. | 12 ; x=12 | Subtract 9 from both sides: $x = 21 - 9 = 12$.
F i | If $3y - 4 = 17$, then $y$ = ____. | 7 ; y=7 | Add 4 to both sides: $3y = 21$. Divide by 3: $y = 7$. | Subtracting 4 instead of adding it.
S a | Chebet is 5 years older than Kiprop. The sum of their ages is 27. Form an equation and find Kiprop's age. | Forms a correct equation such as x + x + 5 = 27 :: 5=27, x+5+x=27, x+(x+5)=27, 2x=22 ;; Kiprop is 11 years old :: 11, !chebet is 11, !chebet 11, !chebet's age is 11, !kiprop is 16, !kiprop 16, !kiprop's age is 16 | Let Kiprop's age be x. Then x + (x + 5) = 27, so 2x = 22 and x = 11. Kiprop is 11 years old. | Use a letter for the unknown age, write the other age using the same letter, then solve. | Giving 16, which is Chebet's age.
# Measurement > Pythagorean relationship and length > Pythagorean relationship
- Identify the hypotenuse
- Use the Pythagorean relationship to find missing sides
T e | The hypotenuse is the longest side of a right-angled triangle. | true | The hypotenuse is opposite the right angle, which is the largest angle, so it is always the longest side.
F i | A right-angled triangle has shorter sides of 6 cm and 8 cm. Its hypotenuse is ____ cm. | 10 ; 10cm | $6^{2} + 8^{2} = 36 + 64 = 100$ and $\sqrt{100} = 10$. | Adding 6 and 8 to get 14.
M i | Find the height of the triangle. | 12 cm | 8 cm | 18 cm | 14 cm | $13^{2} - 5^{2} = 169 - 25 = 144$ and $\sqrt{144} = 12$. | Adding the squares when the longest side is already known.
fig {"type":"triangle","base":"5 cm","height":"?","side":"13 cm","right":true}
S a | A ladder 5 m long leans on a wall. Its foot is 3 m from the wall. How high up the wall does it reach? Show your working. | Uses the squares, 25 − 9 = 16 :: 25-9*, 16, pythag* ;; Height is 4 m :: 4, 4m, 4 metres | Height squared = 5² − 3² = 25 − 9 = 16, so the height is 4 m. | The ladder is the hypotenuse, so subtract the square of the shorter side and find the square root.

@ Mathematics | G8
# Numbers > Integers and indices > Integers
- Perform operations on integers
M e | What is $-7 + 4$? | −3 | 3 | −11 | 11 | Start at −7 on the number line and move 4 steps to the right. You reach −3.
F e | $-6 \times -5$ = ____ | 30 ; +30 | A negative number multiplied by a negative number gives a positive number. 6 × 5 = 30.
M i | The temperature was 4 °C and fell by 9 °C at night. What was the night temperature? | −5 °C | 5 °C | 13 °C | −13 °C | 4 − 9 = −5, so it was −5 °C.
F a | $(-12) \div 3 - (-5)$ = ____ | 1 ; +1 | Divide first: −12 ÷ 3 = −4. Then −4 − (−5) = −4 + 5 = 1. | Treating −(−5) as −5 and getting −9.
# Numbers > Rates and ratio > Rates, ratio and proportion
- Divide quantities in given ratios
- Solve problems on direct and indirect proportion
M e | Write 12 : 18 in its simplest form. | 2 : 3 | 6 : 9 | 3 : 2 | 4 : 6 | Divide both numbers by their GCD, which is 6. 12 ÷ 6 = 2 and 18 ÷ 6 = 3.
M i | KSh 1,200 is shared between Amina and Otieno in the ratio 3 : 5. How much does Otieno get? | KSh 750 | KSh 450 | KSh 720 | KSh 400 | There are 3 + 5 = 8 parts. One part is 1,200 ÷ 8 = 150. Otieno gets 5 × 150 = 750.
F i | A car travels 240 km in 3 hours. Its average speed is ____ km/h. | 80 ; 80km/h | Speed = distance ÷ time = 240 ÷ 3 = 80 km/h.
S a | Six workers dig a trench in 10 days. How many days would 4 workers take at the same rate? Explain why the answer is bigger or smaller. | Answer is 15 days :: 15 ;; Fewer workers take longer :: fewer, few, longer, long, more days, many days, more time, less workers, less people, reduc*, slow*, !fewer&fast*&!not&!more, !fewer&quick*&!not&!more, !few&fast*&!not&!more, !few&quick*&!not&!more, !fewer&less time&!not, !fewer&less days&!not, !less workers&fast*&!not&!more, !days reduc*, !time reduc*, !it is smaller, !is smaller because, !answer is smaller, !not take longer, !not take long, !not take more | 6 × 10 = 60 worker-days, and 60 ÷ 4 = 15 days. It is bigger because fewer workers take longer. | This is indirect proportion: when the number of workers goes down, the days go up. | Working it as direct proportion and getting fewer days.
# Measurement > Circles > Circles
- Work out the circumference and area of circles
T e | The radius of a circle is twice its diameter. | false | It is the other way round. The diameter goes right across through the centre, so it is twice the radius.
M i | Find the circumference of the circle. Use $\pi = \frac{22}{7}$. | 44 cm | 22 cm | 154 cm | 88 cm | Circumference = $2 \pi r = 2 \times \frac{22}{7} \times 7 = 44$ cm. | Using the area formula $\pi r^{2}$, which gives 154.
fig {"type":"circle","radius":"7 cm"}
F i | The area of a circle with radius 10 cm is ____ square centimetres. Use $\pi = 3.14$. | 314 ; 314 cm2 | Area = $\pi r^{2} = 3.14 \times 10 \times 10 = 314$ square centimetres.
S a | A bicycle wheel has a diameter of 70 cm. How far does it travel in 10 full turns? Use $\pi = \frac{22}{7}$ and give the answer in metres. | Circumference is 220 cm :: 220*, 2.2*, 2200*, !circumference&22&!220&!2.2 ;; Distance is 22 m :: 22, 22m, 22 metres, !distance&220&!10&!ten&!22&!2200 | Circumference = 22/7 × 70 = 220 cm. Ten turns = 2,200 cm = 22 m. | One full turn covers one circumference. Multiply by 10 and divide by 100 to change to metres.

@ Mathematics | G9
# Numbers > Indices > Indices
- Apply the laws of indices
M e | Simplify $2^{3} \times 2^{4}$. | $2^{7}$ | $2^{12}$ | $4^{7}$ | $4^{12}$ | When multiplying powers of the same base, add the indices: 3 + 4 = 7. | Multiplying the indices or multiplying the bases.
F e | The value of $5^{0}$ is ____. | 1 ; one | Any number except 0, raised to the power 0, is 1. | Writing 0 or 5.
M i | Simplify $\frac{x^{9}}{x^{3}}$. | $x^{6}$ | $x^{3}$ | $x^{12}$ | $1$ | When dividing powers of the same base, subtract the indices: 9 − 3 = 6.
F a | If $3^{x} = 81$, then $x$ = ____. | 4 ; x=4 | 3 × 3 × 3 × 3 = 81, so $81 = 3^{4}$ and $x = 4$.
# Algebra > Matrices and equations > Simultaneous equations
- Solve linear equations in two unknowns
M e | Which pair satisfies $x + y = 7$ and $x - y = 3$? | $x = 5, y = 2$ | $x = 4, y = 3$ | $x = 2, y = 5$ | $x = 6, y = 1$ | 5 + 2 = 7 and 5 − 2 = 3, so both equations are true.
F i | Given $2x + y = 11$ and $y = 3$, then $x$ = ____. | 4 ; x=4 | Put 3 in place of y: $2x + 3 = 11$, so $2x = 8$ and $x = 4$.
M i | Two pens and a book cost KSh 90. One pen and a book cost KSh 70. What does a pen cost? | KSh 20 | KSh 50 | KSh 30 | KSh 40 | Subtract the second from the first: one pen costs 90 − 70 = KSh 20.
S a | Solve $3x + 2y = 16$ and $x + 2y = 8$. Show how you removed one unknown. | Subtracts the equations to get 2x = 8 :: subtract*, 2x=8, eliminat*, minus, took away, take away, taking away, remov*, cancel*, substitut* ;; x = 4 :: x=4, x is 4 ;; y = 2 :: y=2, y is 2 | Subtract: (3x + 2y) − (x + 2y) = 16 − 8, so 2x = 8 and x = 4. Then 4 + 2y = 8, so y = 2. | Both equations have 2y, so subtracting removes y. Then put x back into either equation.
# Data handling and probability > Probability > Probability
- Work out the probability of simple events
M e | A fair coin is tossed once. What is the probability of getting a head? | $\frac{1}{2}$ | $1$ | $\frac{1}{4}$ | $\frac{2}{1}$ | There are 2 equally likely results and 1 of them is a head.
M i | A bag has 3 red, 5 blue and 2 green beads. One is picked at random. What is the probability that it is blue? | $\frac{1}{2}$ | $\frac{5}{5}$ | $\frac{1}{3}$ | $\frac{1}{5}$ | There are 10 beads and 5 are blue: $\frac{5}{10} = \frac{1}{2}$.
F i | The probability that it rains tomorrow is 0.3. The probability that it does not rain is ____. | 0.7 ; 7/10 ; 70% | Something either happens or does not, so the two probabilities add up to 1. 1 − 0.3 = 0.7.
T a | A fair die has shown six three times in a row, so a six is less likely on the next throw. | false | Each throw is separate. The probability of a six is still $\frac{1}{6}$ every time. | Thinking that the die "remembers" earlier throws.
`;
