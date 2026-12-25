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
import { type Account, type Offer, type Period, api, checkout, price, SignInRequired } from './billingApi';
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
          {account.remaining.toLocaleString('en-US')}
          <span> of {account.quota.toLocaleString('en-US')} left</span>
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

function Plans({
  plans,
  selected,
  choose,
}: {
  plans: Offer[];
  selected?: Period;
  choose?: (period: Period) => void;
}) {
  return (
    <div className="prices" aria-label="Billing options">
      {plans.map((plan) => {
        const yearly = plan.period === 'yearly';
        const content = (
          <>
            <strong>{yearly ? 'Yearly' : 'Monthly'}</strong>
            <span>{price(plan)}</span>
            <small>{yearly ? 'Save 25%' : 'Billed monthly'}</small>
          </>
        );
        return choose ? (
          <button
            key={plan.period}
            disabled={!plan.available}
            aria-pressed={plan.period === selected}
            onClick={() => choose(plan.period)}
          >
            {content}
          </button>
        ) : (
          <div key={plan.period}>{content}</div>
        );
      })}
    </div>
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
  const [freeQuota, setFreeQuota] = useState(10);
  const [publicPlans, setPublicPlans] = useState<Offer[]>([]);
  const [selected, setSelected] = useState<Period>('monthly');
  const [accepted, setAccepted] = useState(false);
  const plans = account?.offers ?? publicPlans;
  const fixed = account?.paid || account?.status === 'created' || account?.canCancel;
  const offer = plans.find((o) => o.period === (fixed ? account?.period : selected));
  const amount = offer && price(offer);
  const currency = plans[0]?.currency;
  const regionName = currency === 'INR' ? 'India · INR' : 'International · USD';
  const checkoutOpen = plans.some((o) => o.available);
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
    setAccepted(false);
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
      const status = probe.headers.get('Content-Type')?.includes('application/json')
        ? await probe.json()
        : null;
      if (!status?.ready) {
        setAvailability('preview');
        return;
      }
      setFreeQuota(status.freeQuota ?? 10);
      setPublicPlans(status.offers ?? []);
      setSelected(status.offers?.find((o: Offer) => o.available)?.period ?? 'monthly');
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
    if (!account || busy || !offer || !offer.available || (offer.preRelease && !accepted)) return;
    void run('Opening secure checkout…', async () => {
      const result = await checkout(account, offer, accepted);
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
            <span className="icon">
              <Sparkles />
            </span>
            <h2>Code Insights billing is coming soon</h2>
            <p>
              You can use the Python reference in VS Code without an account. When billing opens, you’ll be
              able to check your Ask AI usage and manage your subscription here.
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
            <h2>Code Insights Plus</h2>
            <p>
              Plus includes {publicPlans[0]?.quota.toLocaleString('en-US') ?? '1,000'} hosted Ask AI answers
              per UTC month. Free includes {freeQuota}. Hosted answers require Code Insights v1.0 or later.
            </p>
            <div className="region">{regionName}</div>
            <Plans plans={publicPlans} />
            {checkoutOpen && publicPlans[0]?.preRelease && (
              <p className="early">
                Code Insights v1.0 hasn’t launched yet. Billing starts immediately. Hosted answers will be
                available only after launch.
              </p>
            )}
            <p>
              {checkoutOpen
                ? 'Plans renew automatically. Cancel renewal here before the next charge.'
                : currency +
                  ' checkout is temporarily unavailable. You can still sign in to manage your account.'}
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
              {offer && <div className="region">{regionName}</div>}
              {!fixed && !issue && !processing && (
                <Plans
                  plans={plans}
                  selected={selected}
                  choose={
                    account.canCheckout && !busy
                      ? (period) => {
                          setSelected(period);
                          setAccepted(false);
                        }
                      : undefined
                  }
                />
              )}
              {offer && (
                <>
                  {fixed && (
                    <p className="number">
                      {amount}
                      <span>{offer.period === 'yearly' ? ' / year' : ' / month'}</span>
                    </p>
                  )}
                  <ul>
                    <li>
                      <Check />
                      {offer.quota.toLocaleString('en-US')} hosted AI answers per UTC month
                    </li>
                    <li>
                      <Check />
                      Requires Code Insights v1.0 or later
                    </li>
                    {!active && (
                      <li>
                        <Check />
                        Free answers never reduce your Plus allowance
                      </li>
                    )}
                  </ul>
                </>
              )}
              {active && (
                <div className="summary">
                  <div className="row">
                    <span>Subscription</span>
                    <strong>{stopped ? 'Ending' : 'Active'}</strong>
                  </div>
                  {end && (
                    <div className="row">
                      <span>{stopped ? 'Access ends' : 'Current period ends'}</span>
                      <strong>{end} UTC</strong>
                    </div>
                  )}
                  <div className="row">
                    <span>Renewal</span>
                    <strong>{stopped ? 'Off' : account.period === 'yearly' ? 'Yearly' : 'Monthly'}</strong>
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
              {!processing && account.canCheckout && offer?.available && (
                <>
                  <div className="summary">
                    <div className="row">
                      <strong>Due today</strong>
                      <strong>{amount}</strong>
                    </div>
                    <p>
                      Pay {amount} today and every {offer.period === 'monthly' ? 'month' : 'year'} for up to{' '}
                      {offer.cycles} payments. Cancel renewal here before the next charge.
                    </p>
                    <p className="purchase-terms">
                      Request a refund within seven days of each charge. We review requests individually.{' '}
                      <a href="/policies/#refunds" target="_blank" rel="noopener noreferrer">
                        Read the policy
                      </a>
                    </p>
                  </div>
                  {offer.preRelease && (
                    <label className="early">
                      <input
                        type="checkbox"
                        disabled={!!busy}
                        checked={accepted}
                        onChange={(e) => setAccepted(e.currentTarget.checked)}
                      />
                      <span>
                        I understand that{' '}
                        <strong>billing and the seven-day refund request window start today</strong>. Hosted
                        answers won’t be available until Code Insights v1.0 launches. The release date is
                        unconfirmed.
                      </span>
                    </label>
                  )}
                  <button
                    className="primary"
                    disabled={!!busy || (!!offer.preRelease && !accepted)}
                    onClick={pay}
                  >
                    {account.status === 'created' ? 'Resume checkout' : 'Subscribe'} · {amount} <ArrowRight />
                  </button>
                  <small className="safe">
                    <LockKeyhole /> Secure checkout with Razorpay
                  </small>
                </>
              )}
              {!account.canCheckout && !processing && !issue && !active && (
                <p>
                  {account.status === 'created'
                    ? 'Your pending checkout is unavailable here. Return to the original billing region or contact support.'
                    : currency + ' checkout is temporarily unavailable. You can keep using Free.'}
                </p>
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
        <a className="link" href="/policies/#terms">
          Terms
        </a>
        <a className="link" href="/policies/#privacy">
          Privacy
        </a>
        <a className="link" href="/policies/#refunds">
          Refunds &amp; cancellation
        </a>
        <a className="link" href="/policies/#shipping">
          Shipping
        </a>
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
