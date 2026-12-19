// Handwritten on purpose: the app never invents shops, prices or customs.
// minutes and cost (rupees per person) are estimates. An evening takes at most
// one mission from each phase, in this order.
export const PHASES = ['warmup', 'make', 'food', 'out', 'finale'];

// Things a person can rule out. Missions carry these as tags.
export const LIMITS = ['egg', 'alcohol', 'kitchen', 'outdoors', 'church', 'singing'];

const mission = (id, phase, title, minutes, cost, tags, how, roles) => ({
  id, phase, title, minutes, cost, tags, how, roles,
});

export const MISSIONS = [
  mission('karaoke', 'warmup', 'Carol karaoke', 25, 0, ['singing'],
    'Put the lyrics of two carols on a screen and sing them badly. Jingle Bells counts.',
    ['Lead singer', 'DJ', 'Very harsh judge']),
  mission('runway', 'warmup', 'Dress like Christmas', 20, 0, [],
    'Everyone finds something red, green or white in their own cupboard. Then walk the runway.',
    ['Stylist', 'Announcer', 'Photographer']),
  mission('charades', 'warmup', 'Christmas charades', 25, 0, [],
    'Act out a reindeer, a stuck Santa, a tangled string of lights. No talking.',
    ['First actor', 'Timekeeper', 'Scorekeeper']),
  mission('memories', 'warmup', 'Two truths and a Santa', 20, 0, [],
    'Tell two true winter memories and one made-up one. Everyone guesses the fake.',
    ['First storyteller', 'Detective', 'Scorekeeper']),

  mission('junk-tree', 'make', 'A tree made of junk', 40, 0, [],
    'Build a Christmas tree from books, bottles or laundry. It must stand up by itself.',
    ['Architect', 'Junk collector', 'Decorator']),
  mission('paper-star', 'make', 'A paper star for the door', 35, 20, [],
    'Fold and hang a big paper star. Look up a pattern first, and put a light behind it.',
    ['Folder', 'Pattern reader', 'Light engineer']),
  mission('guard-cards', 'make', 'Cards for people on duty', 30, 10, [],
    "Make a card for a guard, cook or cleaner who's working tonight, and hand it over.",
    ['Artist', 'Writer', 'Delivery person']),
  mission('light-corner', 'make', 'One glowing corner', 25, 40, [],
    'Pick the dullest corner you have. Make it glow with any lights, bottles and foil.',
    ['Electrician', 'Set designer', 'Photographer']),

  mission('plum-cake', 'food', 'The plum cake run', 40, 120, ['egg', 'alcohol', 'outdoors'],
    "Buy one plum cake from a nearby bakery and share it. Call first to check they have one.",
    ['Cake scout', 'Treasurer', 'Cake cutter']),
  mission('mug-cake', 'food', 'Eggless mug cakes', 35, 40, ['kitchen'],
    'Make eggless cakes in mugs from any recipe you trust. Decorate them, then swap.',
    ['Baker', 'Topping chief', 'Taster']),
  mission('hot-chocolate', 'food', 'Hot chocolate counter', 25, 50, ['kitchen'],
    'Make hot chocolate and set out toppings. Everyone invents one drink and names it.',
    ['Stirrer', 'Topping chief', 'Menu writer']),
  mission('biscuit-house', 'food', 'A biscuit house', 35, 50, [],
    "Build a little house from packet biscuits and jam. Check the packets suit everyone, then eat it.",
    ['Builder', 'Jam engineer', 'Demolition']),
  mission('festival-plate', 'food', 'One plate, many festivals', 40, 60, [],
    'Each person brings a snack from a festival they grew up with, and tells its story.',
    ['Host', 'Plate designer', 'Storyteller']),

  mission('lights-walk', 'out', 'Walk to see the lights', 45, 0, ['outdoors'],
    "Walk somewhere decorated and well lit. Stay together and pick the best star you see.",
    ['Navigator', 'Photographer', 'Star judge']),
  mission('church-visit', 'out', 'Visit a church', 50, 0, ['church', 'outdoors'],
    'Check the visiting times first. Sit near the back, keep phones silent and stay seated during communion.',
    ['Planner', 'Navigator', 'Question asker']),
  mission('chai-drop', 'out', 'Chai for the night guard', 25, 20, ['outdoors'],
    "Take hot chai to someone working in the cold. Ask about their night.",
    ['Chai carrier', 'Conversation starter', 'Cup collector']),
  mission('photo-hunt', 'out', 'Christmas photo hunt', 35, 0, ['outdoors'],
    'Find a star, a Santa, something red and the silliest decoration around.',
    ['Photographer', 'Spotter', 'List keeper']),
  mission('door-carols', 'out', 'Carols at three doors', 25, 0, ['singing'],
    'Knock on three doors of people you know and sing one verse. Run if needed.',
    ['Lead singer', 'Door knocker', 'Percussion']),

  mission('wishes', 'finale', 'One-line wishes', 20, 0, [],
    'Write one honest line for each person here. Mix them up and read them out.',
    ['Reader', 'Paper cutter', 'Shuffler']),
  mission('call-friend', 'finale', 'Call someone who celebrates', 20, 0, [],
    'Ring a friend who grew up with Christmas. Ask what it was like at home.',
    ['Caller', 'Question asker', 'Note keeper']),
  mission('gift-swap', 'finale', 'Tiny gift swap', 30, 100, [],
    'Open the small gifts you got each other. Guess who gave what before they tell you.',
    ['Master of ceremonies', 'Gift passer', 'Photographer']),
  mission('movie', 'finale', 'One Christmas film', 100, 0, [],
    'Squeeze onto one bed, share the blankets and watch a Christmas film.',
    ['Film picker', 'Blanket manager', 'Snack guard']),
];
