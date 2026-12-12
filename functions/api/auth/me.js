import { getSession, isAuthConfigured, jsonResponse } from '../../lib/auth.js';
import { isDbConfigured } from '../../lib/turso.js';

export async function onRequestGet(context) {
  const { request, env } = context;
  const session = await getSession(request, env);

  return jsonResponse({
    authenticated: Boolean(session),
    configured: isAuthConfigured(env),
    dbConfigured: isDbConfigured(env),
    user: session
      ? {
          sub: session.sub,
          email: session.email,
          name: session.name,
          picture: session.picture
        }
      : null
  });
}
