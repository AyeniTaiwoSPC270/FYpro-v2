// Named imports only. Importing the whole package pulls in screen replay and the
// feedback form, about 200 KB we don't use.
import { init, setTag } from '@sentry/react'

export { captureException, withScope } from '@sentry/react'

init({
  dsn: import.meta.env.VITE_SENTRY_DSN,
  environment: import.meta.env.VITE_APP_ENV ?? import.meta.env.MODE,
  enabled: import.meta.env.PROD,
  tracesSampleRate: 0.2,
  beforeSend(event) {
    if (event.user) {
      delete event.user.ip_address;
      delete event.user.email;
      delete event.user.username;
    }
    return event;
  },
});

export function setTraceId(id: string): void {
  setTag('trace_id', id);
}
