import React, { useEffect, useMemo, useState } from 'react';

function toBase64Url(uint8Array) {
  let binary = '';
  uint8Array.forEach((value) => {
    binary += String.fromCharCode(value);
  });

  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(value) {
  const padded = value
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(value.length / 4) * 4, '=');
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function randomBytes(length) {
  const output = new Uint8Array(length);
  window.crypto.getRandomValues(output);
  return output;
}

const MAX_HELLO_ATTEMPTS = 3;

function App() {
  const [page, setPage] = useState('home');
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const [status, setStatus] = useState('Locker standing by.');
  const [busy, setBusy] = useState(false);
  const [lockerState, setLockerState] = useState(null);
  const [helloAvailable, setHelloAvailable] = useState(false);
  const [helloFailures, setHelloFailures] = useState(0);

  const authState = lockerState?.auth;
  const isMounted = Boolean(lockerState?.mounted);
  const hasSavedAccess = Boolean(authState?.hasStoredPassword);
  const hasPin = Boolean(authState?.hasPin && authState?.hasStoredPassword);
  const hasHello = Boolean(
    helloAvailable && authState?.helloCredentialId && authState?.supportsHelloUnlock,
  );
  const pinFallbackVisible = helloFailures >= MAX_HELLO_ATTEMPTS || !hasHello;
  const requiresPasswordSetup = !hasSavedAccess;

  const welcomeTitle = useMemo(() => {
    if (isMounted) {
      return 'Drive is unlocked';
    }

    if (hasHello) {
      return 'Unlock with fingerprint';
    }

    if (hasPin) {
      return 'Unlock with PIN';
    }

    return 'Password sign-in';
  }, [hasHello, hasPin, isMounted]);

  async function refreshStatus() {
    const nextStatus = await window.api.getStatus();
    setLockerState(nextStatus);
    if (nextStatus?.transientMessage) {
      setStatus(nextStatus.transientMessage);
    }
  }

  useEffect(() => {
    let disposed = false;

    void refreshStatus();

    const unsubscribe = window.api.onStatusChange((nextStatus) => {
      if (disposed) {
        return;
      }

      setLockerState(nextStatus);
      if (nextStatus?.transientMessage) {
        setStatus(nextStatus.transientMessage);
      }
    });

    return () => {
      disposed = true;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    async function detectHello() {
      if (
        typeof window.PublicKeyCredential === 'undefined' ||
        typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !==
          'function'
      ) {
        setHelloAvailable(false);
        return;
      }

      try {
        setHelloAvailable(
          await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(),
        );
      } catch {
        setHelloAvailable(false);
      }
    }

    void detectHello();
  }, []);

  const unlockWithPassword = async () => {
    if (!password.trim()) {
      setStatus('Enter the VeraCrypt password.');
      return;
    }

    setBusy(true);
    setStatus('Unlocking secure drive...');

    try {
      await window.api.unlock(password);
      await refreshStatus();
      setStatus('Drive unlocked.');
      setPassword('');
      setHelloFailures(0);
    } catch (error) {
      setStatus(error?.message || 'Unlock failed.');
    } finally {
      setBusy(false);
    }
  };

  const unlockWithPin = async () => {
    if (!/^\d{4,8}$/.test(pin)) {
      setStatus('Enter your 4 to 8 digit PIN.');
      return;
    }

    setBusy(true);
    setStatus('Unlocking with PIN...');

    try {
      await window.api.unlockWithPin(pin);
      await refreshStatus();
      setStatus('Drive unlocked with PIN.');
      setHelloFailures(0);
    } catch (error) {
      setStatus(error?.message || 'PIN unlock failed.');
    } finally {
      setBusy(false);
    }
  };

  const lock = async () => {
    setBusy(true);
    setStatus('Locking secure drive...');

    try {
      await window.api.lock();
      await refreshStatus();
      setStatus('Drive locked.');
      setHelloFailures(0);
    } catch (error) {
      setStatus(error?.message || 'Lock failed.');
    } finally {
      setBusy(false);
    }
  };

  const registerPin = async () => {
    if (!password.trim()) {
      setStatus('Enter the VeraCrypt password to register a PIN.');
      return;
    }

    if (!/^\d{4,8}$/.test(pin)) {
      setStatus('Choose a 4 to 8 digit PIN.');
      return;
    }

    setBusy(true);
    setStatus('Registering PIN...');

    try {
      await window.api.setupQuickUnlock({ pin, password });
      await refreshStatus();
      setStatus('PIN registered successfully.');
      setPage('home');
      setPassword('');
      setPin('');
    } catch (error) {
      setStatus(error?.message || 'PIN registration failed.');
    } finally {
      setBusy(false);
    }
  };

  const registerFingerprint = async () => {
    if (!helloAvailable) {
      setStatus('Fingerprint / Windows Hello is not available on this device.');
      return;
    }

    if (!hasSavedAccess) {
      setStatus('Register a PIN first so secure quick access is available.');
      return;
    }

    setBusy(true);
    setStatus('Registering fingerprint...');

    try {
      const credential = await navigator.credentials.create({
        publicKey: {
          challenge: randomBytes(32),
          rp: { name: 'Secure Drive Locker', id: window.location.hostname || 'localhost' },
          user: {
            id: randomBytes(16),
            name: 'locker-user',
            displayName: 'Locker User',
          },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
          timeout: 60000,
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            userVerification: 'required',
          },
          attestation: 'none',
        },
      });

      const credentialId = toBase64Url(new Uint8Array(credential.rawId));
      await window.api.saveHelloCredential(credentialId);
      await refreshStatus();
      setStatus('Fingerprint registered successfully.');
      setPage('home');
      setHelloFailures(0);
    } catch (error) {
      setStatus(error?.message || 'Fingerprint registration failed.');
    } finally {
      setBusy(false);
    }
  };

  const unlockWithHello = async () => {
    if (!authState?.helloCredentialId) {
      setStatus('Fingerprint is not registered yet.');
      return;
    }

    setBusy(true);
    setStatus('Waiting for fingerprint...');

    try {
      await navigator.credentials.get({
        publicKey: {
          challenge: randomBytes(32),
          timeout: 60000,
          userVerification: 'required',
          allowCredentials: [
            {
              id: fromBase64Url(authState.helloCredentialId),
              type: 'public-key',
            },
          ],
        },
      });

      await window.api.unlockWithHello();
      await refreshStatus();
      setStatus('Drive unlocked with fingerprint.');
      setHelloFailures(0);
    } catch (error) {
      const nextFailures = helloFailures + 1;
      setHelloFailures(nextFailures);

      if (nextFailures >= MAX_HELLO_ATTEMPTS) {
        setStatus('Fingerprint failed 3 times. Use your PIN to unlock.');
      } else {
        setStatus(
          `Fingerprint unlock failed. ${MAX_HELLO_ATTEMPTS - nextFailures} attempts left before PIN fallback.`,
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const clearSavedAccess = async () => {
    setBusy(true);
    setStatus('Removing saved access...');

    try {
      await window.api.clearQuickUnlock();
      await refreshStatus();
      setStatus('Saved access removed.');
      setPin('');
      setPassword('');
      setHelloFailures(0);
      setPage('home');
    } catch (error) {
      setStatus(error?.message || 'Could not remove saved access.');
    } finally {
      setBusy(false);
    }
  };

  const renderHome = () => (
    <section className="section-card section-main">
      <div className="section-head">
        <h2>{welcomeTitle}</h2>
        <button type="button" className="link-button" onClick={() => setPage('settings')} disabled={busy}>
          Settings
        </button>
      </div>

      {!isMounted && hasHello && (
        <button
          type="button"
          className="primary wide"
          onClick={unlockWithHello}
          disabled={busy || helloFailures >= MAX_HELLO_ATTEMPTS}
        >
          Unlock With Fingerprint
        </button>
      )}

      {!isMounted && pinFallbackVisible && hasPin && (
        <>
          <label className="field compact">
            <span>PIN</span>
            <input
              type="password"
              inputMode="numeric"
              placeholder="4 to 8 digits"
              value={pin}
              onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 8))}
              disabled={busy}
            />
          </label>

          <button
            type="button"
            className="secondary wide"
            onClick={unlockWithPin}
            disabled={busy || isMounted}
          >
            Unlock With PIN
          </button>
        </>
      )}

      {!isMounted && requiresPasswordSetup && (
        <>
          <label className="field compact">
            <span>Password</span>
            <input
              type="password"
              placeholder="Enter VeraCrypt password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={busy}
            />
          </label>

          <button
            type="button"
            className="primary wide"
            onClick={unlockWithPassword}
            disabled={busy || isMounted}
          >
            Sign In
          </button>
        </>
      )}

      <button
        type="button"
        className="secondary wide"
        onClick={lock}
        disabled={busy || !isMounted}
      >
        Lock Drive
      </button>
    </section>
  );

  const renderSettings = () => (
    <section className="section-card section-main">
      <div className="section-head">
        <h2>Settings</h2>
        <button type="button" className="link-button" onClick={() => setPage('home')} disabled={busy}>
          Back
        </button>
      </div>

      {!hasSavedAccess ? (
        <>
          <label className="field compact">
            <span>Password</span>
            <input
              type="password"
              placeholder="Enter password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={busy}
            />
          </label>

          <label className="field compact">
            <span>PIN</span>
            <input
              type="password"
              inputMode="numeric"
              placeholder="4 to 8 digits"
              value={pin}
              onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 8))}
              disabled={busy}
            />
          </label>

          <button type="button" className="secondary wide" onClick={registerPin} disabled={busy}>
            Register PIN
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            className="secondary wide"
            onClick={registerFingerprint}
            disabled={busy || !helloAvailable || !hasSavedAccess}
          >
            Register Fingerprint
          </button>
          <button
            type="button"
            className="ghost danger wide"
            onClick={clearSavedAccess}
            disabled={busy || !hasSavedAccess}
          >
            Clear Saved Access
          </button>
        </>
      )}
    </section>
  );

  return (
    <main className="app-shell">
      <section className="panel compact-panel">
        <div className="panel-glow" />
        <p className="eyebrow">Secure Locker</p>
        <h1>Secure Drive Locker</h1>
        <p className="subtitle compact-subtitle">
          {page === 'home'
            ? isMounted
              ? 'Drive is ready.'
              : 'Quick and secure unlock.'
            : 'Manage PIN and fingerprint access.'}
        </p>

        {page === 'home' ? renderHome() : renderSettings()}

        <p className="status compact-status">{status}</p>
      </section>
    </main>
  );
}

export default App;
