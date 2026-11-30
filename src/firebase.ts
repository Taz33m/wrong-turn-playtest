import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';

let configured: FirebaseApp | undefined;

export function getFirebaseApp(): FirebaseApp | null {
  if (configured) return configured;
  const env = import.meta.env;
  const projectId = env.VITE_FIREBASE_PROJECT_ID;
  const apiKey = env.VITE_FIREBASE_API_KEY;
  const appId = env.VITE_FIREBASE_APP_ID;
  const siteKey = env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY;
  if (!projectId || !apiKey || !appId || !siteKey) return null;
  const app = getApps().find((item) => item.name === '[DEFAULT]') ??
    initializeApp({
      projectId, apiKey, appId,
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`
    });
  initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(siteKey),
    isTokenAutoRefreshEnabled: true
  });
  configured = app;
  return app;
}
