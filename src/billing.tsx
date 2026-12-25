import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Check,
  CircleAlert,
  FlaskConical,
  KeyRound,
  LockKeyhole,
  LogOut,
  Mail,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { type Account, api, checkout, SignInRequired } from './billingApi';
import './billing.css';

if (window.self !== window.top) throw new Error('Open billing directly on lenex.dev.');
const code = location.hash.slice(1);
const failedLogin = new URLSearchParams(location.search).has('signin');
history.replaceState(null, '', '/billing/');
const support = 'mailto:lenexdev@gmail.com?subject=Code%20Insights%20billing';
const date = (value: number) =>
  new Date(value * 1000).toLocaleDateString('en-GB', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function Usage({ account }: { account: Account }) {
  const now = new Date();
  const reset = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1) / 1000;
  return (
    <section className="panel">
      <div className="row">
        <div className="identity">
          <span className="avatar" aria-hidden="true">
            {account.email[0].toUpperCase()}
          </span>
          <div>
            <span className="caption">Google account</span>
            <strong>{account.email}</strong>
          </div>
        </div>
        <span className="tag">{account.paid ? 'Plus' : 'Free'}</span>
      </div>
      <div className="meter">
        <h2>Hosted answers</h2>
        <p className="number">
          {account.remaining}
          <span> of {account.quota} left</span>
        </p>
        <progress aria-label="Hosted answers remaining" value={account.remaining} max={account.quota} />
        <div className="row small">
          <span>{account.quota - account.remaining} used</span>
          <span>Resets {date(reset)} UTC</span>
        </div>
      </div>
      <div className="note">
        <KeyRound size={19} />
        <div>
          <strong>Prefer your own API key?</strong>
          <p>
            Choose a provider in Ask AI. Your provider bills you directly, and your hosted allowance stays
            intact.
          </p>
        </div>
      </div>
    </section>
  );
}

function Billing() {
  const [availability, setAvailability] = useState<'checking' | 'preview' | 'ready'>('checking');
  const [account, setAccount] = useState<Account>();
  const [busy, setBusy] = useState('Checking your account…');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const offer = account?.offer;
  const amount =
    offer &&
    new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: offer.currency,
      minimumFractionDigits: 0,
    }).format(offer.amount / 100);
  const pilot = account?.test === false && offer?.cycles === 1;
  const active = account?.paid;
  const stopped = account?.renewalStopped;
  const end = account?.end && date(account.end);
  const processing = pending || (!active && ['active', 'authenticated'].includes(account?.status ?? ''));
  const issue = ['pending', 'halted', 'paused'].includes(account?.status ?? '');

  async function run(label: string, action: () => Promise<void>) {
    setBusy(label);
    setNotice('');
    setError('');
    try {
      await action();
    } catch (e) {
      if (e instanceof SignInRequired) {
        setAccount(undefined);
        setPending(false);
      }
      setError(e instanceof Error ? e.message : 'Something went wrong. Refresh to try again.');
    } finally {
      setBusy('');
    }
  }

  async function refresh(previous?: Account) {
    const next = await api<Account>('account');
    if (previous && next.session !== previous.session) {
      throw new SignInRequired('The account changed in another tab. Reload this page to continue.');
    }
    setAccount(next);
    if (next.paid) setPending(false);
    return next;
  }

  useEffect(() => {
    void run('Checking your account…', async () => {
      const probe = await fetch('/billing/api/status.json', {
        cache: 'no-store',
        mode: 'same-origin',
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      });
      if (!probe.ok) throw new Error('We could not check billing availability. Please try again.');
      if (!probe.headers.get('Content-Type')?.includes('application/json') || !(await probe.json()).ready) {
        setAvailability('preview');
        return;
      }
      setAvailability('ready');
      if (failedLogin) throw new Error('Google sign-in was cancelled or expired. Please try again.');
      if (code) await api('exchange', '', { code });
      try {
        await refresh();
      } catch (e) {
        if (code || !(e instanceof SignInRequired)) throw e;
      }
    });
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload();
    };
    window.addEventListener('pageshow', restore);
    return () => window.removeEventListener('pageshow', restore);
  }, []);

  function pay() {
    if (!account || busy) return;
    void run('Opening secure checkout…', async () => {
      const result = await checkout(account);
      if (!result) {
        await refresh(account);
        setNotice('Checkout closed. You can review your plan here at any time.');
        return;
      }
      setBusy('Verifying payment…');
      setPending(true);
      const receipt = await api<{ payment: string }>('verify', account.session, result);
      for (const delay of [0, 1500, 3000, 6000]) {
        if (delay) await pause(delay);
        if ((await refresh(account)).paid) {
          setNotice(
            'Plus is active. Return to VS Code to use your new allowance. Payment reference ' +
              receipt.payment,
          );
          return;
        }
      }
      setNotice('We received your payment confirmation. Reference ' + receipt.payment + '.');
    });
  }

  function cancel() {
    dialog.current?.close();
    if (!account || busy) return;
    void run('Updating renewal…', async () => {
      const result = await api<{ message: string }>('cancel', account.session, {
        subscription: account.subscription,
      });
      setAccount({ ...account, canCancel: false, renewalStopped: true });
      setNotice(result.message);
      await refresh(account);
    });
  }

  function signOut() {
    if (!account || busy) return;
    void run('Signing out…', async () => {
      await api('logout', account.session);
      setAccount(undefined);
      setPending(false);
    });
  }

  return (
    <>
      <header>
        <div className="wrap row">
          <a href="/" className="brand">
            <img src="/images/lenex-logo-without-name-transparent.png" alt="" />
            <div>
              <span>Lenex</span>Code Insights
            </div>
          </a>
          {account ? (
            <button className="link" onClick={signOut} disabled={!!busy}>
              <LogOut /> Sign out
            </button>
          ) : (
            <a href="/" className="link">
              <ArrowLeft /> Back to Lenex
            </a>
          )}
        </div>
      </header>
      <main className="wrap">
        <div className="row title">
          <h1>Plan &amp; billing</h1>
          {account?.test && (
            <span className="test">
              <FlaskConical /> Test mode
            </span>
          )}
        </div>
        <div role="status" aria-live="polite">
          {(busy || notice) && (
            <div className="message">
              {busy ? <RefreshCw className="spin" /> : <BadgeCheck />}
              {busy || notice}
            </div>
          )}
        </div>
        {error && (
          <div role="alert" className="message error">
            <CircleAlert />
            {error}
            <button className="link" onClick={() => location.reload()}>
              Reload
            </button>
          </div>
        )}

        {availability === 'preview' && (
          <section className="panel guest">
            <span className="icon"><Sparkles /></span>
            <h2>Code Insights billing is coming soon</h2>
            <p>
              You can use the Python reference in VS Code without an account. When billing opens,
              you’ll be able to check your Ask AI usage and manage your subscription here.
            </p>
            <a href="/#experience" className="primary">
              Explore Code Insights <ArrowRight />
            </a>
            <small>Sign-in and payments are currently unavailable.</small>
          </section>
        )}
        {availability === 'ready' && !account && !busy && (
          <div className="panel guest">
            <span className="icon">
              <LockKeyhole />
            </span>
            <h2>Upgrade to Plus or manage your plan</h2>
            <p>
              Sign in with the Google account you use for Ask AI. Plus checkout is currently available
              to invited accounts.
            </p>
            <a href="/billing/api/auth" className="primary">
              Continue with Google <ArrowRight />
            </a>
            <small>You can use the offline Python reference without signing in.</small>
          </div>
        )}
        {account && (
          <div className="columns">
            <Usage account={account} />
            <section className="panel plan">
              <div className="plan-title">
                <span className="icon">
                  <Sparkles />
                </span>
                <div>
                  <span className="caption">
                    {active ? 'Current plan' : processing || issue ? 'Subscription' : 'Upgrade plan'}
                  </span>
                  <h2>Code Insights Plus</h2>
                </div>
              </div>
              {offer && (
                <>
                  <p className="number">
                    {amount}
                    <span>{pilot ? ' for one month' : ' / month'}</span>
                  </p>
                  <ul>
                    <li>
                      <Check />
                      {offer.quota} hosted AI answers per UTC month
                    </li>
                    <li>
                      <Check />
                      Use them anytime, with no daily or weekly cap
                    </li>
                    {!active && (
                      <li>
                        <Check />
                        Your usage so far counts toward the total
                      </li>
                    )}
                  </ul>
                </>
              )}
              {active && (
                <div className="summary">
                  <div className="row">
                    <span>Subscription</span>
                    <strong>{stopped && !pilot ? 'Ending' : 'Active'}</strong>
                  </div>
                  {end && (
                    <div className="row">
                      <span>{stopped ? 'Access ends' : 'Current period ends'}</span>
                      <strong>{end} UTC</strong>
                    </div>
                  )}
                  <div className="row">
                    <span>Renewal</span>
                    <strong>{stopped ? 'Off' : 'Monthly'}</strong>
                  </div>
                </div>
              )}
              {processing && (
                <p>
                  Awaiting payment confirmation. Refresh your status before trying another payment. Contact
                  support if this continues.
                </p>
              )}
              {issue && (
                <p>
                  Your subscription needs attention. Contact us with your subscription reference to resolve
                  the payment.
                </p>
              )}
              {!processing && account.canCheckout && offer && (
                <>
                  <div className="summary">
                    <div className="row">
                      <strong>Due today</strong>
                      <strong>
                        {amount} {offer.currency}
                      </strong>
                    </div>
                    <p>
                      {pilot ? 'This is a real payment for one month of Plus. Razorpay Checkout opens here. There is no automatic renewal.' :
                        'Renews monthly for up to ' + offer.cycles + ' payments. Cancel renewal here before the next charge.'}
                    </p>
                  </div>
                  <button className="primary" disabled={!!busy} onClick={pay}>
                    {pilot ? 'Upgrade to Plus · Pay ' + amount : (account.status === 'created' ? 'Resume' : 'Start') + ' test checkout'} <ArrowRight />
                  </button>
                </>
              )}
              {!account.canCheckout && !processing && !issue && !active && (
                <>
                  <p>
                    Plus checkout is by invitation. This Google account doesn’t have access to checkout.
                    Switch to the account that received the invitation.
                  </p>
                  <a className="primary" href="/billing/api/auth">
                    Switch Google account <ArrowRight />
                  </a>
                  <small className="safe">Your Free plan stays available.</small>
                </>
              )}
              {account.canCancel && (
                <button className="secondary" disabled={!!busy} onClick={() => dialog.current?.showModal()}>
                  {active ? 'Cancel renewal' : 'Cancel subscription'}
                </button>
              )}
              {account.test && (
                <small className="safe">
                  <LockKeyhole /> Razorpay test mode · No real money is charged
                </small>
              )}
            </section>
          </div>
        )}
        {account && (
          <div className="row meta">
            <small>
              {account.subscription
                ? 'Subscription reference ' + account.subscription
                : 'Billing notices go to your Google email.'}
            </small>
            <button
              className="link"
              disabled={!!busy}
              onClick={() =>
                run('Refreshing…', async () => {
                  await refresh(account);
                })
              }
            >
              <RefreshCw /> Refresh status
            </button>
          </div>
        )}
      </main>
      <footer className="wrap row">
        <span>Lenex · Code Insights</span>
        <a href={support} className="link">
          <Mail /> Billing support
        </a>
      </footer>
      <dialog ref={dialog} aria-labelledby="cancel-title">
        <h2 id="cancel-title">{active ? 'Cancel renewal?' : 'Cancel this subscription?'}</h2>
        <p>
          {active && end
            ? 'You’ll keep Plus until ' + end + ' UTC. After that, your account returns to Free.'
            : 'This will end the subscription. You can subscribe again later.'}
        </p>
        <div className="row">
          <button className="secondary" onClick={() => dialog.current?.close()}>
            Keep plan
          </button>
          <button className="secondary danger" onClick={cancel}>
            {active ? 'Cancel renewal' : 'Cancel subscription'}
          </button>
        </div>
      </dialog>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<Billing />);
