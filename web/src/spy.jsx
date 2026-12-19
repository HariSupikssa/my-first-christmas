import { useState } from 'react';
import { Page, useSend } from './ui.jsx';

const listNames = (names) => new Intl.ListFormat('en-GB').format(names);

export function Spy({ view, top, onSpy }) {
  const { spy } = view;
  const props = { view, spy, top, onSpy };
  if (!spy) return <Draw {...props} />;
  if (!spy.included) {
    return (
      <Page top={top}>
        <h1>Santa's Spy</h1>
        <p className="lead">The names were drawn before you joined. Ask someone in the game to draw again.</p>
      </Page>
    );
  }
  if (!spy.open) return <Ask {...props} />;
  return spy.answered ? <Report {...props} /> : <Poll {...props} />;
}

function Draw({ view, top, onSpy }) {
  const { busy, send, problem } = useSend(onSpy);
  const going = view.members.filter((m) => m.in);
  return (
    <Page top={top}>
      <h1>Santa's Spy</h1>
      <p className="lead">Find out what your person wants without them knowing it's you.</p>
      <ol className="steps">
        <li>Everyone secretly draws one person to get a small gift for.</li>
        <li>You pick one question you'd love them to answer.</li>
        <li>All the questions go into one poll, with a few fakes. Everyone answers all of it.</li>
        <li>Only you see your person's answer.</li>
      </ol>
      <section className="question">
        {going.length === 3 && <p>With three people, you can work out who has you. A fourth keeps it secret.</p>}
        <button disabled={busy} onClick={() => send({ action: 'draw' })}>Draw names</button>
        <p>{listNames(going.map((m) => (m.id === view.me.id ? 'You' : m.name)))} will be in the draw.</p>
        {problem}
      </section>
    </Page>
  );
}

function Ask({ view, spy, top, onSpy }) {
  const { busy, send, problem } = useSend(onSpy);
  const [choice, setChoice] = useState(spy.question && !spy.ideas.includes(spy.question) ? 'own' : spy.question);
  const [editing, setEditing] = useState(false);
  const waiting = spy.people.filter((p) => !p.ready && p.id !== view.me.id).map((p) => p.name);

  if (spy.question && !editing) {
    return (
      <Page top={top}>
        <h1>You have {spy.target}</h1>
        <p className="lead">You're asking: {spy.question}</p>
        <section className="question">
          <p aria-live="polite">The poll opens when everyone has picked a question. Waiting for {listNames(waiting)}.</p>
          <button className="choice" disabled={busy} onClick={() => send({ action: 'open' })}>Open it without them</button>
          <p>Anyone who hasn't picked gets a random question.</p>
          {problem}
          <button className="link" onClick={() => setEditing(true)}>Change my question</button>
        </section>
        <StartOver send={send} busy={busy} />
      </Page>
    );
  }
  async function submit(event) {
    event.preventDefault();
    const own = new FormData(event.currentTarget).get('own');
    await send({ action: 'ask', question: choice === 'own' ? own : choice });
    setEditing(false);
  }
  return (
    <Page top={top}>
      <h1>You have {spy.target}</h1>
      <p className="lead">Keep it to yourself. What would help you pick a gift?</p>
      <form onSubmit={submit}>
        <fieldset>
          <legend>Pick one question</legend>
          <div className="options">
            {[...spy.ideas, 'own'].map((idea) => (
              <label key={idea} className="chip">
                <input type="radio" name="idea" required checked={choice === idea} onChange={() => setChoice(idea)} />
                <span>{idea === 'own' ? 'Write my own' : idea}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {choice === 'own' && (
          <label>
            Your question
            <input name="own" required maxLength={80} autoComplete="off" autoFocus defaultValue={spy.question ?? ''} />
            <small>Everyone will be asked this, so don't make it obvious.</small>
          </label>
        )}
        {problem}
        <button disabled={busy}>{busy ? 'Saving…' : 'Slip it into the poll'}</button>
      </form>
    </Page>
  );
}

function Poll({ spy, top, onSpy }) {
  const { busy, send, problem } = useSend(onSpy);
  function submit(event) {
    event.preventDefault();
    send({ action: 'answer', answers: Object.fromEntries(new FormData(event.currentTarget)) });
  }
  return (
    <Page top={top}>
      <h1>The poll</h1>
      <p className="lead">One of these might be your Santa, spying. Each answer goes to a Santa only if they asked for it.</p>
      <form onSubmit={submit}>
        {spy.poll.map((q) => (
          <label key={q.id}>
            {q.text}
            <input name={q.id} required maxLength={120} autoComplete="off" />
          </label>
        ))}
        {problem}
        <button disabled={busy}>{busy ? 'Sending…' : 'Send my answers'}</button>
      </form>
    </Page>
  );
}

function Report({ view, spy, top, onSpy }) {
  const { busy, send, problem } = useSend(onSpy);
  const waiting = spy.people.filter((p) => !p.ready && p.id !== view.me.id).map((p) => p.name);
  return (
    <Page top={top}>
      <h1>Your spy report</h1>
      <p className="lead">You have {spy.target}. Nobody else can see this page.</p>
      <section className="report" aria-live="polite">
        <p>{spy.question}</p>
        {spy.reply ? <blockquote>{spy.reply}</blockquote> : <p>{spy.target} hasn't answered yet.</p>}
      </section>
      <p className="aside">
        {waiting.length ? `Still answering: ${listNames(waiting)}.` : 'Everyone has answered. Time to go gift hunting.'}
      </p>
      {problem}
      <StartOver send={send} busy={busy} />
    </Page>
  );
}

function StartOver({ send, busy }) {
  return (
    <button
      className="link over"
      disabled={busy}
      onClick={() => confirm('Draw new names for everyone? This clears all questions and answers.') && send({ action: 'reset' })}
    >
      Draw again
    </button>
  );
}
