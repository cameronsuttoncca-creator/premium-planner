// Flashcards for the Air Force page (Step 225). A line is front | back; ids come from the front, so a card
// keeps its progress as long as its front stays the same.

const VOCAB = `
abode | a home or dwelling (home, residence, dwelling)
abundant | existing in large quantities (plentiful, ample, copious)
adage | a short traditional saying (proverb, saying, maxim)
adjacent | next to or near (neighboring, bordering, adjoining)
admonition | a firm warning or reprimand (warning, caution, rebuke)
agenda | a list of items to be discussed or done (schedule, plan, program)
alleviate | to make less severe (ease, relieve, lessen)
ambiguous | having more than one possible meaning (unclear, vague, uncertain)
amiable | friendly and pleasant (friendly, genial, agreeable)
appraise | to estimate the value or quality of (evaluate, assess, judge)
apprehensive | anxious or fearful about the future (nervous, uneasy, worried)
arduous | requiring great effort (difficult, strenuous, grueling)
assess | to evaluate or estimate (evaluate, judge, gauge)
audible | loud enough to be heard (hearable, clear)
belligerent | hostile and eager to fight (hostile, aggressive, combative)
benevolent | kind and generous (kind, charitable, generous)
blemish | a small mark or flaw (flaw, spot, defect)
brevity | shortness of time or expression (briefness, conciseness)
broach | to raise a subject for discussion (raise, introduce, bring up)
cajole | to persuade by flattery or coaxing (coax, wheedle, sweet-talk)
candid | honest and direct (frank, open, blunt)
cease | to stop (stop, end, halt)
coherent | logical and consistent (clear, logical, orderly)
commence | to begin (begin, start, initiate)
compel | to force someone to do something (force, require, oblige)
complexity | the state of having many connected parts (intricacy, complication)
conceit | excessive pride in oneself (arrogance, vanity, egotism)
concise | brief but complete (brief, short, succinct)
condemn | to express strong disapproval of (denounce, censure, criticize)
console | to comfort someone in distress (comfort, soothe, reassure)
conspicuous | easy to notice (obvious, noticeable, visible)
construe | to interpret in a certain way (interpret, read, understand)
contentious | likely to cause argument (controversial, disputed, quarrelsome)
contradiction | a statement or situation opposed to another (inconsistency, conflict, opposite)
cooperate | to work together toward a goal (collaborate, team up, assist)
copious | large in amount (abundant, plentiful)
cowardice | lack of courage (fear, timidity, spinelessness)
crass | lacking sensitivity or refinement (crude, vulgar, tactless)
curtail | to cut short or reduce (reduce, limit, shorten)
decry | to publicly criticize (condemn, denounce, criticize)
defeated | beaten in a contest or effort (beaten, conquered, overcome)
defective | having a fault or flaw (faulty, broken, flawed)
deter | to discourage from acting (discourage, prevent, hinder)
devout | deeply religious or committed (devoted, faithful, pious)
diligent | showing steady, careful effort (hardworking, careful, industrious)
discreet | careful to avoid attention or embarrassment (tactful, careful, prudent)
dormant | temporarily inactive (inactive, sleeping, latent)
durable | able to last a long time without wearing out (sturdy, tough, long-lasting)
elated | very happy and excited (overjoyed, thrilled, ecstatic)
embody | to represent in a clear, visible form (represent, personify, symbolize)
emphasize | to give special importance to (stress, highlight, underscore)
emulate | to copy someone admired (imitate, follow, match)
endeavor | a serious attempt (effort, attempt, undertaking)
eradicate | to destroy completely (eliminate, wipe out, abolish)
erratically | in an unpredictable, irregular way (irregularly, unpredictably)
external | on or from the outside (outer, outside, exterior)
feasible | possible to do (possible, practical, workable)
fervently | with great intensity of feeling (passionately, eagerly, ardently)
fortify | to strengthen (strengthen, reinforce, bolster)
frolic | to play in a lively, carefree way (romp, play, frisk)
frugal | careful with money (thrifty, economical, sparing)
ghastly | causing horror or great dislike (horrible, dreadful, gruesome)
grand | large and impressive (magnificent, splendid, majestic)
grope | to search blindly by feeling (fumble, feel, fish)
harbored | kept a thought or feeling in mind; gave shelter to (held, sheltered, nursed)
hazardous | dangerous (dangerous, risky, unsafe)
hinder | to make difficult; to hold back (obstruct, impede, hamper)
imminent | about to happen (impending, approaching, near)
impartial | fair and unbiased (neutral, fair, objective)
inaugurate | to begin formally; to induct into office (launch, initiate, install)
inept | lacking skill (clumsy, unskilled, incompetent)
inevitable | certain to happen (unavoidable, certain)
infuriate | to make extremely angry (enrage, anger, madden)
integrity | honesty and strong moral principles (honesty, honor, uprightness)
jeopardize | to put in danger (endanger, risk, threaten)
lambaste | to criticize harshly (berate, scold, blast)
lashed | tied tightly with rope or cord; also, struck hard (bound, tied, whipped)
lenient | not strict (permissive, tolerant, easygoing)
maximum | the greatest possible amount (most, peak, highest)
meager | small in quantity; lacking (scant, sparse, insufficient)
meticulous | very careful about details (precise, thorough, exacting)
mimic | to imitate (copy, imitate, mirror)
mitigate | to make less severe (lessen, reduce, ease)
moratorium | a temporary stop or suspension (suspension, halt, freeze)
negate | to cancel the effect of (cancel, nullify, undo)
nepotism | favoritism shown to relatives in hiring (favoritism, bias)
novice | a beginner (beginner, newcomer, rookie)
nurture | to care for and encourage growth (nourish, raise, foster)
obsolete | no longer in use (outdated, antiquated, outmoded)
ominous | suggesting something bad will happen (threatening, menacing, foreboding)
oppressive | unjustly harsh; also, uncomfortably heavy or hot (harsh, cruel, stifling)
pensive | deep in thought (thoughtful, reflective)
perilous | full of danger (dangerous, risky, hazardous)
persevere | to continue despite difficulty (persist, endure, keep going)
peruse | to read or examine carefully (study, examine, review)
pragmatic | practical rather than idealistic (practical, realistic, sensible)
prestige | respect and admiration from achievement (status, reputation, honor)
prognosis | a forecast of the likely outcome, especially of an illness (forecast, prediction, outlook)
projectile | an object thrown or fired forward (missile, bullet, shell)
prosper | to succeed or thrive, especially financially (thrive, flourish, succeed)
prudent | showing good judgment (wise, careful, sensible)
quarantine | isolation to prevent the spread of disease (isolation, separation)
rebuke | to express sharp disapproval (scold, reprimand, criticize)
reluctant | unwilling (hesitant, unwilling, resistant)
resignation | acceptance of something undesirable; formally quitting a job (acceptance, submission; departure)
resilient | able to recover quickly (tough, adaptable, hardy)
scrutinize | to examine closely (inspect, examine, study)
skepticism | a doubting attitude (doubt, disbelief, suspicion)
solitary | existing or done alone (lone, isolated, single)
sparse | thinly scattered (scarce, meager, scattered)
stern | serious and strict in manner (strict, severe, harsh)
surpass | to go beyond; to be greater than (exceed, outdo, top)
surplus | an amount beyond what is needed (excess, extra, overflow)
sustain | to keep going over time; to support (maintain, support, uphold)
tedious | long and boring (monotonous, dull, tiresome)
tenacious | holding firmly; persistent (persistent, determined, stubborn)
transparent | easy to see through or understand (clear, obvious, open)
trivial | of little importance (minor, insignificant, petty)
unpretentious | modest; not trying to impress (humble, modest, plain)
vigilant | watchful for danger (alert, watchful, attentive)
virulent | extremely harmful or hostile (deadly, toxic, venomous)
vivid | bright and intense; clear in the mind (bright, striking, clear)
void | completely empty; not legally valid (empty, null, invalid)
wary | cautious about possible danger (cautious, careful, alert)
zealous | full of eager enthusiasm (eager, passionate, fervent)
`

const WORDS = `
a-, an- | not, without (atypical)
ab-, abs- | away from (absent)
anti- | against
bi- | two
circum- | around
com-, con- | with, together
contra-, counter- | against
de- | away from, down; also undo (decode)
deca- | ten
extra- | outside, beyond
fore- | before, in front of
geo- | earth
hyper- | over, too much
il-, im-, in-, ir- | not
mal-, male- | bad
multi- | many
ob- | against, blocking
omni- | all
poly- | many
post- | after
pre- | before
retro- | backward
semi- | half
sub- | under
sym-, syn- | together, same
trans- | across
uni- | one
-able, -ible | able to be (adjective)
-ful | full of (adjective)
-less | without (adjective)
-ness | state of being (noun)
-ous | full of, having (adjective)
-ism | belief or practice (noun)
-ist | a person who does or believes (noun)
-ment | act or result (noun)
-ize | to make (verb)
anthro, anthrop | human
bibl | book
brev | short
cede, ceed | go, yield
chrom | color
cogn | know
corp | body
dict | speak
flu, fluc | flow
fract, frag | break
graph | write
junct | join
liber | free
lum | light
path | feeling, suffering
phil | love
phon | sound
port | carry
press | squeeze, press
scrib, script | write
sens, sent | feel
tract | drag, pull
voc, vok | call
although, but, despite, however | Signal words: the meaning turns the other way
indeed, like, also, moreover | Signal words: the meaning keeps going the same way
`

const MATH = `
AFQT score | Two times Verbal (Word Knowledge + Paragraph Comprehension), plus Arithmetic Reasoning, plus Mathematics Knowledge
Order of operations | Parentheses, exponents and roots, × and ÷ left to right, + and − left to right
Prime number | Exactly two factors: 1 and itself. 1 is not prime; 2 is the only even one
First ten primes | 2, 3, 5, 7, 11, 13, 17, 19, 23, 29
Mean, median, mode | Average; middle value once sorted; most frequent value
Add or subtract fractions | Make the bottoms the same, then add or subtract only the tops
Divide by a fraction | Flip the second fraction and multiply
Mixed number to fraction | (whole × bottom + top) over the bottom
1/8 as a decimal and percent | 0.125 = 12.5%
3/8 as a decimal and percent | 0.375 = 37.5%
5/8 as a decimal and percent | 0.625 = 62.5%
7/8 as a decimal and percent | 0.875 = 87.5%
1/3 and 2/3 as percents | 33⅓% and 66⅔%
Price after p% off | (100 − p)% of the price
Percent change | (new − old) ÷ old × 100
Solve a proportion a/b = c/d | Cross-multiply: ad = bc
Simple interest | I = Prt (rate as a decimal, time in years)
Distance | d = rt, so r = d ÷ t and t = d ÷ r
Two people working together | 1/time together = 1/first time + 1/second time
11², 12², 13², 14², 15² | 121, 144, 169, 196, 225
2³, 3³, 4³, 5³ | 8, 27, 64, 125
Multiply powers of the same base | Add the exponents: xᵃ · xᵇ = xᵃ⁺ᵇ
Divide powers of the same base | Subtract the exponents
A power of a power | Multiply the exponents
x⁰ and x⁻ⁿ | 1, and 1/xⁿ
FOIL | First, outer, inner, last: (x + a)(x + b) = x² + (a + b)x + ab
Factor x² + bx + c | Two numbers that multiply to c and add to b
Difference of squares | a² − b² = (a + b)(a − b)
Solve a quadratic by factoring | Get 0 on one side, factor, set each factor to 0
Flip an inequality sign | When you multiply or divide both sides by a negative
Slope | rise ÷ run = (y₂ − y₁) ÷ (x₂ − x₁)
Equation of a line | y = mx + b: m is the slope, b is where it crosses the y-axis
Complementary, supplementary | Add to 90°; add to 180°
Angles in a triangle, in a quadrilateral | 180°; 360°
Area of a triangle | ½ × base × height
Pythagorean theorem | a² + b² = c², c is the longest side. Know 3-4-5 and 5-12-13
Area of a trapezoid | ½ × (base 1 + base 2) × height
Area of a parallelogram | base × height (straight up, not the slanted side)
Circumference and area of a circle | 2πr (or πd); πr²
Volume of a box | length × width × height
Volume of a cylinder | πr²h
Volume of a sphere | 4/3 πr³
Volume of a cone | ⅓ πr²h
Surface area of a box | 2lw + 2lh + 2wh
Surface area of a cube | 6s²
Square feet in a square yard | 9
Word problem: "of", "per", "less than" | Multiply; divide; subtract, and turn the order around
`

const SCIENCE = `
Classification, biggest to smallest | Domain, kingdom, phylum, class, order, family, genus, species
Mitosis and meiosis | Two identical cells (growth); four cells with half the chromosomes (egg and sperm)
Human chromosomes | 46, in 23 pairs. The father’s X or Y decides the sex
Mitochondria | Make the cell’s energy
Ribosomes | Make proteins
Red cells, white cells, platelets | Carry oxygen; fight infection; clot blood
Path of blood through the heart | Body → right side → lungs → left side → body
Arteries and veins | Carry blood away from the heart; carry it back
Photosynthesis | Carbon dioxide + water + sunlight → sugar + oxygen
Xylem and phloem | Move water up; move sugar around
Osmosis | Water crossing a membrane toward the side with more dissolved in it
Cerebrum, cerebellum, brain stem | Thinking; balance and movement; breathing and heartbeat
Kilo-, centi-, milli- | 1,000; 1/100; 1/1,000
Proton, neutron, electron | Positive, in the nucleus; no charge, in the nucleus; negative, around it
Atomic number | The number of protons
Ionic and covalent bonds | Electrons handed over; electrons shared
Sublimation, deposition | Solid straight to gas; gas straight to solid
Physical and chemical change | Same substance (melting, dissolving); new substance (rusting, burning)
pH scale | 0–14: under 7 acid, 7 neutral, over 7 base. Each step is ten times
Newton’s first law | Things keep doing what they’re doing until a force acts (inertia)
Newton’s second law | F = ma
Newton’s third law | Every action has an equal and opposite reaction
Work and power | W = force × distance (joules); P = work ÷ time (watts)
Units: newton, joule, watt, pascal, hertz | Force, energy, power, pressure, frequency
Light spectrum, longest wave to shortest | Radio, microwave, infrared, visible, ultraviolet, X-ray, gamma
Conduction, convection, radiation | Heat by touch; by moving liquid or gas; by waves
Reflection and refraction | Bouncing off; bending as it enters something new
Convex and concave lenses | Bring light together; spread it out
Earth’s layers, outside in | Crust, mantle, outer core (liquid), inner core (solid)
Igneous, sedimentary, metamorphic | Cooled magma; pressed layers, often with fossils; changed by heat and pressure
Atmosphere, bottom to top | Troposphere (weather), stratosphere (ozone), mesosphere (meteors burn), thermosphere, exosphere
Air is mostly | Nitrogen, about 78%; oxygen, about 21%
Cumulus, stratus, cirrus, nimbus | Puffy; flat layer; high and wispy; rain
Fahrenheit and Celsius | F = 9/5 C + 32; C = 5/9 (F − 32)
Planets from the sun | Mercury, Venus, Earth, Mars, Jupiter, Saturn, Uranus, Neptune
Why there are seasons | Earth’s 23.5° tilt, not its distance from the sun
Solar and lunar eclipse | Moon between sun and Earth (new moon); Earth between sun and moon (full moon)
Spring and neap tides | Sun and moon in line: biggest; at right angles: smallest
`

const AUTO = `
Four strokes in order | Intake, compression, combustion (power), exhaust
Both valves are closed during | Compression and combustion
Crankshaft | Turns the pistons’ up-and-down motion into rotation
Camshaft | Opens and closes the valves
Piston rings | Keep gases in the cylinder and oil out
Carburetor and fuel injection | Mixes fuel and air by suction; computer-controlled injectors spray it
Diesel engine | Lights its fuel by compression, no spark plugs. Glow plugs warm the air
Octane rating | How well gasoline resists knocking
Alternator and starter | Charges the battery while the engine runs; cranks the engine
Ignition coil and distributor | Raises the voltage; sends it to each spark plug
Spark plug gap too wide | Misfires
Catalytic converter | Turns carbon monoxide and unburned fuel into carbon dioxide and water
EGR valve and PCV valve | Cuts nitrogen oxides; sends crankcase vapor back to be burned
Differential | Lets the drive wheels turn at different speeds in a corner
Clutch and torque converter | Disconnects the engine in a manual; does that job in an automatic
Disc and drum brakes | Caliper squeezes pads on a rotor; shoes push outward on a drum
ABS | Keeps the wheels from locking so you can still steer
Crosscut saw and ripsaw | Cuts across the grain; cuts along it
Coping saw and hacksaw | Curves in wood; metal
Ball-peen hammer | Shapes metal; rounded on one side
Allen wrench | Six-sided; fits a hex socket screw
Outside and inside calipers | Measure outer size; measure inner size
T-bevel and try square | Copies any angle; checks 90°
Countersink | Lets a screw head sit flush
Pilot hole | Keeps wood from splitting
Lag screw, machine screw, carriage bolt | Heavy wood jobs; metal parts; smooth round head
Double-headed nail | Temporary work: easy to pull out
Flat washer and lock washer | Spreads the load; keeps a nut from loosening
Soldering and welding | Melts a filler to join; melts the metal pieces themselves
`

const MECH = `
Pressure | Force ÷ area. A smaller area means more pressure
Weight | mass × gravity. On the moon it’s about 1/6
Mechanical advantage | Output force ÷ input force. You gain force and lose distance
Three classes of lever: what’s in the middle | 1st: fulcrum (seesaw); 2nd: load (wheelbarrow); 3rd: effort (tweezers)
Balance a lever | force × distance is the same on both sides of the fulcrum
Ramp’s mechanical advantage | Length ÷ height
Single fixed pulley | Changes direction only; advantage 1
Block and tackle’s advantage | The number of ropes holding up the moving block
Two gears that touch | Turn opposite ways. A third gear in between brings back the first direction
Gear speeds | teeth × speed is the same for both: the smaller gear turns faster
Belt between two pulleys | Same direction; crossed belt, opposite. The bigger pulley turns slower
Wheel and axle’s advantage | Wheel radius ÷ axle radius
Torque | force × distance from the pivot
Hydraulic lift’s advantage | Big piston’s area ÷ small piston’s area. Twice as wide is 4 times the force
Spring | F = kx: twice the stretch takes twice the force
Centripetal force | The real force, toward the center
Rolling and sliding friction | Rolling is less. Friction always works against the motion
Potential and kinetic energy | mgh, stored by height; ½mv², from moving
One horsepower | 550 foot-pounds a second
No movement means | No work was done, however hard you push
`

const ELEC = `
Ohm’s law | V = I × R, so I = V ÷ R and R = V ÷ I
Power | P = I × V, also I²R and V²/R
Volts, amps, ohms, watts | Pressure (potential difference), current, resistance, power
Series circuit | Same current everywhere; voltage is divided; resistances add up
Parallel circuit | Same voltage on every branch; currents add up; total resistance is less than the smallest branch
Two resistors in parallel | (R₁ × R₂) ÷ (R₁ + R₂)
One bulb burns out: series and parallel | Series: everything stops. Parallel: the rest stay on
Conductors, insulators, semiconductors | Copper, silver, gold; rubber, glass, dry wood; silicon, germanium
AC and DC | Changes direction (wall outlet); one direction (battery)
60 hertz | 60 full cycles a second
Capacitor | Stores charge; farads
Inductor (coil) | Uses a magnetic field and resists changes in current; henrys
Diode | Lets current through one way only
Rectifier | Turns AC into DC
Transistor | Amplifies or switches: emitter, base, collector
Transformer | Raises or lowers AC voltage with two coils
Fuse and circuit breaker | Melts once; can be reset
Ammeter and voltmeter: how to connect | In series; across the part, in parallel
Rheostat | A resistor you can adjust
Resistor colors 0 to 9 | Black, brown, red, orange, yellow, green, blue, violet, gray, white
Gold and silver bands | Tolerance: 5% and 10%
Wire colors at 120 V | Black or red hot, white neutral, green or bare ground
Kilowatt-hours | kilowatts × hours: energy, not power
More resistance in a wire | Longer, thinner, hotter
`

const lines = (deck, text) =>
  text.trim().split('\n').map((l) => {
    const i = l.indexOf(' | ')
    const front = l.slice(0, i)
    return { id: `${deck}-${front.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)}`, deck, front, back: l.slice(i + 3) }
  })

/** Each deck opens with its first chapter; vocabulary is there from the start. */
export const DECKS = [
  { id: 'vocab', name: 'Vocabulary', subject: 'wk', opens: null, cards: lines('vocab', VOCAB) },
  { id: 'parts', name: 'Word parts', subject: 'wk', opens: 'c04-01', cards: lines('parts', WORDS) },
  { id: 'math', name: 'Math rules', subject: 'mk', opens: 'c06-01', cards: lines('math', MATH) },
  { id: 'mech', name: 'Mechanical', subject: 'mc', opens: 'c15-01', cards: lines('mech', MECH) },
  { id: 'auto', name: 'Auto and shop', subject: 'as', opens: 'c13-01', cards: lines('auto', AUTO) },
  { id: 'elec', name: 'Electronics', subject: 'ei', opens: 'c16-01', cards: lines('elec', ELEC) },
  { id: 'science', name: 'Science', subject: 'gs', opens: 'c10-01', cards: lines('science', SCIENCE) },
]
