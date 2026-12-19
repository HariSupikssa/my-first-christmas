import { useState } from 'react';
import { Invite, Page, useSend } from './ui.jsx';

const BUDGETS = [0, 50, 100, 200, 500];
const LIMITS = {
  egg: 'No egg',
  alcohol: 'No alcohol',
  kitchen: 'No kitchen to use',
  outdoors: 'Stay indoors',
  church: 'No church',
  singing: 'No singing',
};
const HALF_HOURS = Array.from({ length: 17 }, (_, i) => 960 + i * 30);

const listNames = (names) => new Intl.ListFormat('en-GB').format(names);

function clock(minutes) {
  if (minutes === 1440) return 'Midnight';
  const hour = Math.floor(minutes / 60);
  return `${hour % 12 || 12}:${String(minutes % 60).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
}

export function Evening({ view, offline, onAnswer, onPrefs, onPlan }) {
  const [editing, setEditing] = useState(false);
  if (view.me.answer !== 'yes') return <LateYes view={view} offline={offline} onAnswer={onAnswer} />;
  if (view.plan) return <Plan view={view} offline={offline} onPlan={onPlan} />;
  if (!view.prefs || editing) {
    return (
      <Prefs
        view={view}
        offline={offline}
        onPrefs={async (prefs) => {
          await onPrefs(prefs);
          setEditing(false);
        }}
      />
    );
  }
  return <Waiting view={view} offline={offline} onPlan={onPlan} onEdit={() => setEditing(true)} />;
}

function WhoSaidYes({ view }) {
  const names = view.members.filter((m) => m.in).map((m) => (m.id === view.me.id ? 'you' : m.name));
  const sentence = listNames(names.sort((a, b) => (b === 'you') - (a === 'you')));
  return <p className="lead">{sentence[0].toUpperCase() + sentence.slice(1)} said yes.</p>;
}

function LateYes({ view, offline, onAnswer }) {
  const { busy, send, problem } = useSend(onAnswer);
  return (
    <Page>
      <h1>Christmas is on!</h1>
      <WhoSaidYes view={view} />
      {offline}
      <section className="question">
        <h2>There's room for you too</h2>
        <button disabled={busy} onClick={() => send('yes')}>Count me in</button>
        {problem}
      </section>
    </Page>
  );
}

function Prefs({ view, offline, onPrefs }) {
  const { busy, send, problem } = useSend(onPrefs);
  const saved = view.prefs ?? { budget: 100, from: 1080, to: 1380, limits: [] };
  function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    send({
      budget: Number(form.get('budget')),
      from: Number(form.get('from')),
      to: Number(form.get('to')),
      limits: form.getAll('limits'),
    });
  }
  const time = (name, label, options) => (
    <label>
      {label}
      <select name={name} defaultValue={saved[name]}>
        {options.map((t) => <option key={t} value={t}>{clock(t)}</option>)}
      </select>
    </label>
  );
  return (
    <Page>
      <h1>Christmas is on!</h1>
      <WhoSaidYes view={view} />
      {offline}
      <form onSubmit={submit}>
        <p className="aside">Your friends won't see these answers. The plan just has to suit everyone.</p>
        <fieldset>
          <legend>What can you spend?</legend>
          <div className="chips">
            {BUDGETS.map((b) => (
              <label key={b} className="chip">
                <input type="radio" name="budget" value={b} defaultChecked={b === saved.budget} />
                <span>{b ? `Up to ₹${b}` : 'Nothing'}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>When are you free?</legend>
          <div className="choices">
            {time('from', 'From', HALF_HOURS.slice(0, -1))}
            {time('to', 'Until', HALF_HOURS.slice(1))}
          </div>
        </fieldset>
        <fieldset>
          <legend>Anything to avoid?</legend>
          <div className="chips">
            {Object.entries(LIMITS).map(([id, label]) => (
              <label key={id} className="chip">
                <input type="checkbox" name="limits" value={id} defaultChecked={saved.limits.includes(id)} />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {problem}
        <button disabled={busy}>{busy ? 'Saving…' : 'Save my answers'}</button>
      </form>
    </Page>
  );
}

function Waiting({ view, offline, onPlan, onEdit }) {
  const { busy, send, problem } = useSend(onPlan);
  const going = view.members.filter((m) => m.in);
  const missing = going.filter((m) => !m.ready);
  const enough = going.length - missing.length >= view.yesNeeded;
  return (
    <Page>
      <h1>{missing.length ? 'Almost there' : 'Everyone is ready'}</h1>
      <p className="lead" aria-live="polite">
        {missing.length ? `Still waiting for ${listNames(missing.map((m) => m.name))}.` : "Let's see what your evening looks like."}
      </p>
      {offline}
      <section className="question">
        <button disabled={busy || !enough} onClick={() => send({ action: 'start' })}>
          {missing.length && enough ? 'Plan it without them' : 'Plan our evening'}
        </button>
        {!enough && <p>At least {view.yesNeeded} people need to fill this in.</p>}
        {problem}
        <button className="link" onClick={onEdit}>Change my answers</button>
      </section>
      <Invite />
    </Page>
  );
}

function Plan({ view, offline, onPlan }) {
  const { plan, me } = view;
  const { busy, send, problem } = useSend(onPlan);
  const [failing, setFailing] = useState(null);
  const next = plan.items.find((i) => !i.done);
  const total = plan.items.reduce((sum, i) => sum + i.cost, 0);
  const change = async (body) => {
    await send(body);
    setFailing(null);
  };
  return (
    <Page>
      <h1>{next ? 'Your evening' : "That's a wrap"}</h1>
      <p className="lead">
        {next
          ? `Finishes at ${clock(plan.items.at(-1).end)}. ${total ? `About ₹${total} each.` : "It won't cost you anything."}`
          : 'You did Christmas. Same time next year?'}
      </p>
      {offline}
      <div aria-live="polite">{plan.note && <p className="note" key={plan.version}>{plan.note}</p>}</div>
      {problem}
      <ol className="plan">
        {plan.items.map((item) => (
          <li key={item.id} className={item.done ? 'done' : item === next ? 'now' : ''}>
            <time>{clock(item.start)}</time>
            <div>
              <h2>{item.title}</h2>
              {item.done ? <p>Done</p> : <Mission item={item} me={me} />}
              {!item.done && failing !== item.id && (
                <div className="actions">
                  {item === next && <button disabled={busy} onClick={() => change({ action: 'done', missionId: item.id })}>We did it</button>}
                  <button
                    className="choice"
                    disabled={busy}
                    onClick={() => (item === next ? setFailing(item.id) : change({ action: 'failed', missionId: item.id }))}
                  >
                    This fell through
                  </button>
                </div>
              )}
              {failing === item.id && (
                <div className="lost">
                  <p>How much time did you lose?</p>
                  <div className="actions">
                    {[[0, 'None'], [15, '15 min'], [30, '30 min'], [60, '1 hour']].map(([lost, label]) => (
                      <button key={lost} className="choice" disabled={busy} onClick={() => change({ action: 'failed', missionId: item.id, lost })}>
                        {label}
                      </button>
                    ))}
                  </div>
                  <button className="link" onClick={() => setFailing(null)}>Never mind</button>
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
      <div className="question">
        {next && <button className="choice" disabled={busy} onClick={() => change({ action: 'late', lost: 30 })}>We're running 30 minutes late</button>}
        <button className="link" disabled={busy} onClick={() => confirm('Throw away this plan for everyone?') && change({ action: 'reset' })}>
          Start the plan over
        </button>
      </div>
    </Page>
  );
}

function Mission({ item, me }) {
  return (
    <>
      <p>{item.how}</p>
      <p className="meta">{item.end - item.start} minutes, {item.cost ? `about ₹${item.cost} each` : 'free'}</p>
      <ul className="roles">
        {item.roles.map(({ role, people }) => (
          <li key={role} className={people.some((p) => p.id === me.id) ? 'mine' : ''}>
            <b>{role}</b> {listNames(people.map((p) => (p.id === me.id ? 'You' : p.name)))}
          </li>
        ))}
      </ul>
    </>
  );
}
