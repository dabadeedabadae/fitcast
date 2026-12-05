'use client';

import { FormEvent, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ApiError, emailAvailable, register, saveToken } from '../../lib/api';
import { defaultShape, normalizeShape, sexFromApi, shapeForSex, type ApiSex, type BodyShape } from '../../lib/figure/bodyShape';
import PasswordInput from '../components/PasswordInput';
import FigureSettings from '../profile/settings/FigureSettings';

const STEPS = ['Account', 'Profile', '3D figure'] as const;
const LIMITS = { name: 80, city: 100 } as const;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type EmailState = 'free' | 'taken' | 'invalid' | 'unknown';

export default function RegisterPage() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [sex, setSex] = useState<ApiSex | null>(null);
  const [shape, setShape] = useState<BodyShape>(() => defaultShape('male'));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [emailCheck, setEmailCheck] = useState<{ email: string; state: EmailState } | null>(null);
  const [checking, setChecking] = useState(false);
  const emailInput = useRef<HTMLInputElement>(null);
  const emailTaken = emailCheck?.state === 'taken' && emailCheck.email === email.trim();

  const asking = useRef<{ email: string; answer: Promise<EmailState> } | null>(null);

  function checkEmail(value: string): Promise<EmailState> {
    if (emailCheck?.email === value && emailCheck.state !== 'unknown') return Promise.resolve(emailCheck.state);
    if (asking.current?.email === value) return asking.current.answer;
    const answer = emailAvailable(value)
      .then((free): EmailState => (free ? 'free' : 'taken'))
      .catch((err: unknown): EmailState => (err instanceof ApiError && err.status === 400 ? 'invalid' : 'unknown'))
      .then((state) => {
        if (asking.current?.answer === answer) asking.current = null;
        setEmailCheck({ email: value, state });
        return state;
      });
    asking.current = { email: value, answer };
    return answer;
  }

  function checkOnLeave() {
    const value = email.trim();
    if (EMAIL_RE.test(value)) void checkEmail(value);
  }

  async function nextFromAccount() {
    const problem = validateAccount();
    if (problem) { setError(problem); return; }
    setError(null);
    setChecking(true);
    const state = await checkEmail(email.trim());
    setChecking(false);
    if (state === 'taken') { emailInput.current?.focus(); return; }
    if (state === 'invalid') { setError('Enter a valid email address.'); return; }
    goTo(1);
  }

  function validateAccount(): string | null {
    if (!EMAIL_RE.test(email.trim())) return 'Enter a valid email address.';
    if (password.length < 8) return 'The password must be at least 8 characters.';
    if (password !== confirm) return 'The passwords do not match.';
    return null;
  }

  function goTo(next: number) {
    setError(null);
    setStep(next);
  }

  function chooseSex(next: ApiSex) {
    setShape(shapeForSex(shape, sexFromApi(sex), sexFromApi(next)));
    setSex(next);
    setError(null);
  }

  async function finish() {
    if (!sex) { setError('Choose a gender for your 3D figure.'); return; }
    setError(null);
    setLoading(true);
    try {
      const { accessToken } = await register({
        email: email.trim(), password, name: name.trim() || undefined, city: city.trim() || undefined,
        sex, bodyShape: normalizeShape(shape, sexFromApi(sex)),
      });
      saveToken(accessToken);
      router.replace('/profile');
    } catch (err) {
      setLoading(false);
      const message = err instanceof Error ? err.message : 'Could not sign up';
      if (err instanceof ApiError && err.status === 409) {
        setEmailCheck({ email: email.trim(), state: 'taken' });
        setError(null);
        setStep(0);
        return;
      }
      if (/email|password/i.test(message)) setStep(0);
      setError(message);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (loading || checking) return;

    if (step === 0) {
      void nextFromAccount();
    } else if (step === 1) {
      goTo(2);
    } else {
      void finish();
    }
  }

  const last = step === STEPS.length - 1;

  return (
    <div className="container">
      <div className={`card${last ? ' reg-card-wide' : ''}`}>
        <span className="fig-label fig-label-left">FORM_002</span>
        <h1>Sign up</h1>

        <ol className="reg-steps" aria-label="Sign-up steps">
          {STEPS.map((label, i) => (
            <li
              key={label}
              className={i === step ? 'is-current' : i < step ? 'is-done' : undefined}
              aria-current={i === step ? 'step' : undefined}
            >
              <span>{String(i + 1).padStart(2, '0')}</span>
              {label}
            </li>
          ))}
        </ol>

        <form onSubmit={handleSubmit} noValidate>
          {step === 0 && (
            <>
              <div className="field">
                <label htmlFor="email">Email</label>
                <input
                  ref={emailInput}
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  autoFocus
                  value={email}
                  aria-invalid={emailTaken || undefined}
                  aria-describedby={emailTaken ? 'email-taken' : undefined}
                  onChange={(e) => setEmail(e.target.value)}
                  onBlur={checkOnLeave}
                />
                {emailTaken && (
                  <small id="email-taken" className="reg-field-note" role="alert">
                    This email is already registered. <Link href="/login">Sign in</Link> instead?
                  </small>
                )}
              </div>
              <div className="field">
                <label htmlFor="password">Password (at least 8 characters)</label>
                <PasswordInput
                  id="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="confirm">Repeat the password</label>
                <PasswordInput
                  id="confirm"
                  autoComplete="new-password"
                  required
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                />
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <p className="reg-hint">
                Optional. You can change these later in Settings, and add a few words about yourself there.
              </p>
              <div className="field">
                <label htmlFor="name">Name</label>
                <input
                  id="name"
                  type="text"
                  autoComplete="name"
                  autoFocus
                  maxLength={LIMITS.name}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="city">City (used for the weather forecast)</label>
                <input
                  id="city"
                  type="text"
                  autoComplete="address-level2"
                  maxLength={LIMITS.city}
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                />
              </div>
            </>
          )}

          {last && (
            <div className="reg-figure">
              <FigureSettings sex={sex} shape={shape} onSex={chooseSex} onShape={setShape} mode="signup" />
            </div>
          )}

          {error && <div className="error" role="alert">{error}</div>}

          <div className={last ? 'reg-actions' : undefined}>
            <button className="primary" type="submit" disabled={loading || checking}>
              {checking ? 'Checking email…' : !last ? 'Next' : loading ? 'Creating account…' : 'Create account'}
            </button>
            {step > 0 && !loading && (
              <button className="secondary" type="button" onClick={() => goTo(step - 1)}>
                Back
              </button>
            )}
          </div>
        </form>

        <div className="switch">
          Already have an account? <Link href="/login">Sign in</Link>
        </div>
      </div>
    </div>
  );
}
