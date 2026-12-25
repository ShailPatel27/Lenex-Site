export type Account = {
  email: string;
  session: string;
  paid: boolean;
  quota: number;
  remaining: number;
  test: boolean;
  status: string;
  offer?: { amount: number; currency: string; quota: number; cycles: number };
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

export async function checkout(account: Account) {
  const pilot = account.test === false && account.offer?.amount === 100 &&
    account.offer.currency === 'INR' && account.offer.cycles === 1;
  if (!account.canCheckout || (!account.test && !pilot)) {
    throw new Error('No eligible checkout. Refresh your account to review your plan.');
  }
  const Razorpay = await loadCheckout();
  const order = await api<{ key: string; subscription: string; email: string; amount?: number; currency?: string; cycles?: number }>('checkout', account.session);
  if (order.email !== account.email ||
      !order.key.startsWith(account.test ? 'rzp_test_' : 'rzp_live_') ||
      (pilot && (order.amount !== 100 || order.currency !== 'INR' || order.cycles !== 1))) {
    throw new Error('Your checkout details changed. Reload to review them before continuing.');
  }
  return new Promise<Result | null>((resolve) => {
    const modal = new Razorpay({
      key: order.key,
      subscription_id: order.subscription,
      name: 'Lenex',
      description: pilot ? 'Code Insights Plus · One month · ₹1' : 'Code Insights Plus · Monthly',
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
