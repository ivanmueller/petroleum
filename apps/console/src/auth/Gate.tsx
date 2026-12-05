import type { Access } from './access';

type Message = Exclude<Access['kind'], 'ready'>;

const TEXT: Record<Message, { title: string; body: string; link?: string }> = {
  checking: { title: 'Checking your session', body: 'One moment.' },
  'not-set-up': {
    title: 'The console is not set up',
    body: 'This build has no sign-in settings, so nothing can be shown.',
  },
  'signed-out': {
    title: 'Sign in first',
    body: 'Sign in on the main page, then open the console again.',
    link: 'Go to sign-in',
  },
  'second-factor': {
    title: 'Finish signing in',
    body: 'Enter the code from your authenticator app on the main page, then open the console again.',
    link: 'Go to sign-in',
  },
  'change-password': {
    title: 'Change your temporary password first',
    body: 'Choose your own password on the main page, then open the console again.',
    link: 'Go to the main page',
  },
  'no-access': {
    title: 'This account has no access',
    body: 'Nothing can be shown to this account.',
  },
  unavailable: {
    title: 'The server could not be reached',
    body: 'Nothing is shown until it answers.',
  },
};

/** What the console shows instead of the workspace, for each answer of the account check. */
export function Gate({ kind, onRetry }: { kind: Message; onRetry: () => void }) {
  const text = TEXT[kind];
  return (
    <main className="gate">
      <div className="gate-card" aria-busy={kind === 'checking'}>
        <h1>{text.title}</h1>
        <p className="quiet">{text.body}</p>
        {text.link && (
          <a className="button button-main" href="/">
            {text.link}
          </a>
        )}
        {kind === 'unavailable' && (
          <button type="button" className="button button-main" onClick={onRetry}>
            Try again
          </button>
        )}
      </div>
    </main>
  );
}
