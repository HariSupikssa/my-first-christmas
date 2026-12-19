import { useState } from 'react';

// One bulb lights up for each person in the group.
export function Lights({ lit = 8 }) {
  return (
    <div className="lights" aria-hidden="true">
      {Array.from({ length: 8 }, (_, i) => (
        <i key={i} className={i < lit ? 'bulb on' : 'bulb'} />
      ))}
    </div>
  );
}

export function Page({ lit, top, children }) {
  return (
    <>
      <Lights lit={lit} />
      <main>
        {top}
        {children}
      </main>
    </>
  );
}

// Runs a request, and shows a problem if it doesn't go through.
export function useSend(request) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function send(value) {
    setBusy(true);
    setError('');
    try {
      await request(value);
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  }
  return { busy, send, problem: error && <p className="error" role="alert">{error}</p> };
}

export function Invite({ alone }) {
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
