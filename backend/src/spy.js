import { randomBytes, randomInt } from 'node:crypto';

// Questions a Santa can pick. The rest are mixed into the poll as decoys.
export const IDEAS = [
  'What do you always run out of?',
  'What would you never buy for yourself?',
  'Tea, coffee or hot chocolate?',
  'Which snack would you fight someone for?',
  'What colour do you wear most?',
  'What have you been obsessed with lately?',
  "What's missing from your room?",
  'What small thing makes your day?',
  'Which smell do you love?',
  'What did you love as a kid?',
  'Cosy socks, a nice pen or chocolate?',
  'Which gift do you secretly hate getting?',
];
const DECOYS = 3;

const newId = () => randomBytes(6).toString('base64url');

function shuffle(list) {
  const result = [...list];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// Shuffles until nobody has themselves. Two people may draw each other: ruling
// that out would tell everyone one person who can't be their Santa.
export function drawNames(people) {
  let receivers;
  do receivers = shuffle(people);
  while (receivers.some((id, i) => id === people[i]));
  return {
    round: newId(),
    people,
    targets: Object.fromEntries(people.map((id, i) => [id, receivers[i]])),
    asked: {}, // Santa's id -> question text
    poll: null, // [{ id, text }] once it opens
    answers: {}, // person's id -> { question id: answer }
  };
}

export function ask(spy, santaId, text) {
  const next = { ...spy, asked: { ...spy.asked, [santaId]: text } };
  return next.people.every((id) => next.asked[id]) ? openPoll(next) : next;
}

// Anyone who hasn't asked yet gets a random question, so one person can't hold it up.
// If two Santas ask the same thing it appears once, and both get their answer.
export function openPoll(spy) {
  const taken = Object.values(spy.asked);
  const spare = shuffle(IDEAS.filter((text) => !taken.includes(text)));
  const asked = Object.fromEntries(spy.people.map((id) => [id, spy.asked[id] ?? spare.pop()]));
  const real = [...new Set(Object.values(asked))];
  const decoys = spare.slice(0, DECOYS);
  return { ...spy, asked, poll: shuffle([...real, ...decoys]).map((text) => ({ id: newId(), text })) };
}

export const answer = (spy, personId, answers) => ({
  ...spy,
  answers: { ...spy.answers, [personId]: answers },
});

// Everything one person may know. Never includes who asked, which questions are
// decoys, or anyone's answers except their own person's reply to their question.
export function spyView(spy, me, nameOf) {
  const included = spy.people.includes(me);
  const view = {
    round: spy.round,
    included,
    open: Boolean(spy.poll),
    people: spy.people.map((id) => ({
      id,
      name: nameOf(id),
      ready: Boolean(spy.poll ? spy.answers[id] : spy.asked[id]),
    })),
  };
  if (!included) return view;
  const target = spy.targets[me];
  const question = spy.asked[me] ?? null;
  const questionId = spy.poll?.find((q) => q.text === question)?.id;
  return {
    ...view,
    target: nameOf(target),
    question,
    ...(spy.poll ? { poll: spy.poll } : { ideas: IDEAS }),
    answered: Boolean(spy.answers[me]),
    reply: spy.answers[target]?.[questionId] ?? null,
  };
}
