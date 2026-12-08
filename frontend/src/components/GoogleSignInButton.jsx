import React, { useEffect, useRef } from 'react';

const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;

export default function GoogleSignInButton({ onCredential, onError }) {
  const buttonRef = useRef(null);
  const callbacksRef = useRef({ onCredential, onError });

  useEffect(() => {
    callbacksRef.current = { onCredential, onError };
  }, [onCredential, onError]);

  useEffect(() => {
    if (!clientId) {
      callbacksRef.current.onError('Google Sign-In is not configured. Set VITE_GOOGLE_CLIENT_ID in the frontend environment.');
      return undefined;
    }

    let active = true;
    const renderGoogleButton = () => {
      const googleIdentity = window.google?.accounts?.id;
      if (!active || !googleIdentity || !buttonRef.current) return false;
      buttonRef.current.replaceChildren();
      googleIdentity.initialize({
        client_id: clientId,
        callback: response => {
          if (active && response.credential) callbacksRef.current.onCredential(response.credential);
        },
      });
      googleIdentity.renderButton(buttonRef.current, {
        theme: 'outline',
        size: 'large',
        text: 'signup_with',
        shape: 'rectangular',
        width: 320,
      });
      return true;
    };

    if (renderGoogleButton()) return () => { active = false; };

    const script = document.querySelector('[data-google-identity-services]');
    if (!script) {
      callbacksRef.current.onError('Google Identity Services could not be loaded.');
      return undefined;
    }
    const handleLoad = () => {
      if (!renderGoogleButton()) {
        callbacksRef.current.onError('Google Identity Services failed to initialize.');
      }
    };
    const handleError = () => callbacksRef.current.onError('Google Identity Services could not be loaded. Check your connection and try again.');
    script.addEventListener('load', handleLoad);
    script.addEventListener('error', handleError);
    return () => {
      active = false;
      script.removeEventListener('load', handleLoad);
      script.removeEventListener('error', handleError);
    };
  }, []);

  return <div ref={buttonRef} className="min-h-10" aria-label="Continue with Google"/>;
}
