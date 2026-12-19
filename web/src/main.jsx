import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createGroup, getInvite, getToken, getView, joinGroup, saveToken, sendAnswer } from './api.js';
import './style.css';

const REFRESH_MS = 2500;
const readGroupId = () => location.hash.match(/^#\/g\/([\w-]+)$/)?.[1];

function App() {
  const [groupId, setGroupId] = useState(readGroupId);
  useEffect(() => {
    const update = () => setGroupId(readGroupId());
    addEventListener('hashchange', update);
    return () => removeEventListener('hashchange', update);
  }, []);
  return groupId ? <Group key={groupId} groupId={groupId} /> : <Start />;
}

// One bulb lights up for each person in the group.
function Lights({ lit = 8 }) {
  return (
    <div className="lights" aria-hidden="true">
      {Array.from({ length: 8 }, (_, i) => (
        <i key={i} className={i < lit ? 'bulb on' : 'bulb'} />
      ))}
    </div>
  );
}

function Page({ lit, children }) {
  return (
    <>
      <Lights lit={lit} />
      <main>{children}</main>
    </>
  );
}

function Field({ label, hint, ...input }) {
  return (
    <label>
      {label}
      <input required maxLength={30} autoComplete="off" {...input} />
      {hint && <small>{hint}</small>}
    </label>
  );
}

function NameForm({ button, busyText, onSubmit, children }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      await onSubmit(values);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit}>
      {children}
      <Field label="Your name" name="name" hint="What your friends call you" />
      {error && <p className="error" role="alert">{error}</p>}
      <button disabled={busy}>{busy ? busyText : button}</button>
    </form>
  );
}

function Start() {
  return (
    <Page>
      <h1>My First Christmas</h1>
      <p className="lead">You didn't grow up with it. You still want in on the fun. Get your friends and we'll plan the evening.</p>
      <NameForm
        button="Start a group"
        busyText="Starting…"
        onSubmit={async (values) => {
          const { groupId, token } = await createGroup(values);
          saveToken(groupId, token);
          location.hash = `#/g/${groupId}`;
        }}
      >
        <Field label="Group name" name="groupName" placeholder="Room 204" />
      </NameForm>
    </Page>
  );
}

function Group({ groupId }) {
  const [token, setToken] = useState(() => getToken(groupId));
  return token ? (
    <Lobby groupId={groupId} token={token} onSignedOut={() => setToken(null)} />
  ) : (
    <Join
      groupId={groupId}
      onJoined={(newToken) => {
        saveToken(groupId, newToken);
        setToken(newToken);
      }}
    />
  );
}

function Problem({ message }) {
  return (
    <Page lit={0}>
      <h1>Hmm.</h1>
      <p className="lead">{message}</p>
      <a href="#/">Start a new group</a>
    </Page>
  );
}

function Join({ groupId, onJoined }) {
  const [invite, setInvite] = useState();
  const [error, setError] = useState('');
  useEffect(() => {
    getInvite(groupId).then(setInvite, (e) => setError(e.message));
  }, [groupId]);

  if (error) return <Problem message={error} />;
  if (!invite) return <Page lit={0}><p className="lead">Opening your invite…</p></Page>;
  if (invite.full) return <Problem message={`${invite.name} is already full.`} />;
  return (
    <Page lit={1}>
      <h1>{invite.name}</h1>
      <p className="lead">Your friends are thinking about doing Christmas together, and they'd like you there.</p>
      <NameForm
        button="Join the group"
        busyText="Joining…"
        onSubmit={async (values) => onJoined((await joinGroup(groupId, values)).token)}
      />
    </Page>
  );
}

function Lobby({ groupId, token, onSignedOut }) {
  const [view, setView] = useState();
  const [error, setError] = useState();

  useEffect(() => {
    let stopped = false;
    let timer;
    async function refresh() {
      try {
        const next = await getView(groupId, token);
        if (stopped) return;
        setView(next);
        setError(undefined);
      } catch (e) {
        if (stopped) return;
        if (e.status === 401) return onSignedOut();
        setError(e);
        if (e.status === 404) return;
      }
      timer = setTimeout(refresh, REFRESH_MS);
    }
    refresh();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [groupId, token]);

  if (!view) {
    return error ? <Problem message={error.message} /> : <Page lit={0}><p className="lead">Opening your group…</p></Page>;
  }
  const answer = async (value) => setView(await sendAnswer(groupId, token, value));
  const offline = error && <p className="error" role="status">{error.message} Trying again…</p>;
  if (view.unlocked) return <Unlocked view={view} onAnswer={answer}>{offline}</Unlocked>;
  return (
    <Page lit={view.members.length}>
      <h1>{view.name}</h1>
      {offline}
      <Question answer={view.me.answer} yesNeeded={view.yesNeeded} onAnswer={answer} />
      <Invite alone={view.members.length === 1} />
      <h2>Who's here</h2>
      <ul className="people" aria-live="polite">
        {view.members.map((m) => (
          <li key={m.id}>{m.name}{m.id === view.me.id && <span> (you)</span>}</li>
        ))}
      </ul>
    </Page>
  );
}

// Sends an answer, and shows a problem if it doesn't go through.
function useAnswer(onAnswer) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function send(value) {
    setBusy(true);
    setError('');
    try {
      await onAnswer(value);
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  }
  return { busy, send, problem: error && <p className="error" role="alert">{error}</p> };
}

function Question({ answer, yesNeeded, onAnswer }) {
  const { busy, send, problem } = useAnswer(onAnswer);
  const choice = (value, label) => (
    <button className="choice" aria-pressed={answer === value} disabled={busy} onClick={() => send(value)}>
      {label}
    </button>
  );
  return (
    <section className="question">
      <h2>Want to do Christmas together this year?</h2>
      <div className="choices">
        {choice('yes', "I'm in")}
        {choice('no', 'Not this year')}
      </div>
      {problem}
      <p aria-live="polite">
        {answer
          ? 'Saved. Only you can see this, and you can still change it.'
          : `Answer honestly. Nobody sees a no, and a yes stays secret until ${yesNeeded} people say it.`}
      </p>
    </section>
  );
}

const listNames = (names) => new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(names);

function Unlocked({ view, onAnswer, children }) {
  const { busy, send, problem } = useAnswer(onAnswer);
  const inNow = view.members.filter((m) => m.in);
  const imIn = view.me.answer === 'yes';
  const names = inNow.map((m) => (m.id === view.me.id ? 'you' : m.name)).sort((a, b) => (b === 'you') - (a === 'you'));
  const sentence = listNames(names);
  return (
    <Page>
      <h1>Christmas is on!</h1>
      <p className="lead">{sentence[0].toUpperCase() + sentence.slice(1)} said yes.</p>
      {children}
      {!imIn && (
        <section className="question">
          <h2>There's room for you too</h2>
          <button disabled={busy} onClick={() => send('yes')}>Count me in</button>
          {problem}
        </section>
      )}
      <Invite />
    </Page>
  );
}

function Invite({ alone }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }
  return (
    <section className="invite">
      <p>{alone ? 'Only you so far. Send this link to your friends.' : 'Still missing someone? Send them this link.'}</p>
      <input readOnly aria-label="Invite link" value={location.href} onFocus={(e) => e.target.select()} />
      <button className="choice" onClick={copy}>{copied ? 'Copied' : 'Copy link'}</button>
    </section>
  );
}

createRoot(document.getElementById('root')).render(<App />);
