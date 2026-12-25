export type Period = 'monthly' | 'yearly';
export type Offer = {
  period: Period;
  amount: number;
  currency: 'USD' | 'INR';
  preRelease?: boolean;
  quota: number;
  cycles: number;
  available: boolean;
};
export type Account = {
  email: string;
  session: string;
  paid: boolean;
  quota: number;
  remaining: number;
  test: boolean;
  status: string;
  offers?: Offer[];
  period?: Period | null;
  subscription?: string;
  end?: number;
  canCheckout: boolean;
  canCancel: boolean;
  renewalStopped: boolean;
};

type Result = {
  razorpay_payment_id: string;
  razorpay_subscription_id: string;
  razorpay_signature: string;
};

export class SignInRequired extends Error {}

export async function api<T>(action: string, session = '', body: unknown = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch('/billing/api/' + action, {
      method: 'POST',
      credentials: 'same-origin',
      mode: 'same-origin',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(30000),
      headers: { 'Content-Type': 'application/json', 'X-Billing-Session': session },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Could not reach Lenex. Check your connection and refresh the page.');
  }
  if (!response.headers.get('Content-Type')?.includes('application/json')) {
    throw new Error('Billing is temporarily unavailable. Please try again later.');
  }
  const result = await response.json();
  if (response.status === 401) throw new SignInRequired(result.error);
  if (!response.ok) throw new Error(result.error || 'Unable to complete this request. Please try again.');
  return result;
}

type Gateway = new (options: {
  key: string;
  subscription_id: string;
  name: string;
  description: string;
  prefill: { email: string };
  theme: { color: string };
  modal: { ondismiss: () => void };
  handler: (result: Result) => void;
}) => { open(): void };

declare global {
  interface Window {
    Razorpay?: Gateway;
  }
}

function loadCheckout(): Promise<Gateway> {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      script.remove();
      reject(new Error('Razorpay could not load. Check your connection or content blocker and try again.'));
    };
    const timeout = window.setTimeout(fail, 15000);
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => {
      clearTimeout(timeout);
      if (window.Razorpay) resolve(window.Razorpay);
      else fail();
    };
    script.onerror = () => {
      clearTimeout(timeout);
      fail();
    };
    document.head.append(script);
  });
}

export function price(offer: Offer) {
  const value = offer.amount / 100;
  return offer.currency === 'INR' ? '₹' + value.toLocaleString('en-IN') : 'US$' + value;
}

export async function checkout(account: Account, offer: Offer, acceptEarlyBilling: boolean) {
  const yearly = offer.period === 'yearly';
  if (
    !account.canCheckout ||
    !offer.available ||
    !['USD', 'INR'].includes(offer.currency) ||
    (offer.preRelease && !acceptEarlyBilling) ||
    !['monthly', 'yearly'].includes(offer.period) ||
    offer.amount !== (offer.currency === 'INR' ? (yearly ? 418500 : 46500) : yearly ? 4500 : 500) ||
    offer.cycles !== (yearly ? 10 : 120)
  ) {
    throw new Error('Refresh the page to check the latest plan terms.');
  }
  const Razorpay = await loadCheckout();
  const order = await api<{
    key: string;
    subscription: string;
    email: string;
    amount: number;
    currency: string;
    period: Period;
    cycles: number;
  }>('checkout', account.session, { period: offer.period, currency: offer.currency, acceptEarlyBilling });
  if (
    order.email !== account.email ||
    !order.key.startsWith(account.test ? 'rzp_test_' : 'rzp_live_') ||
    order.period !== offer.period ||
    order.amount !== offer.amount ||
    order.cycles !== offer.cycles ||
    order.currency !== offer.currency
  ) {
    throw new Error('Your checkout details changed. Reload to review them before continuing.');
  }
  return new Promise<Result | null>((resolve) => {
    const modal = new Razorpay({
      key: order.key,
      subscription_id: order.subscription,
      name: 'Lenex',
      description: 'Code Insights Plus · ' + price(offer) + ' ' + offer.period,
      prefill: { email: order.email },
      theme: { color: '#107956' },
      modal: { ondismiss: () => resolve(null) },
      handler: (result) =>
        resolve({
          razorpay_payment_id: result.razorpay_payment_id,
          razorpay_subscription_id: result.razorpay_subscription_id,
          razorpay_signature: result.razorpay_signature,
        }),
    });
    modal.open();
  });
}
