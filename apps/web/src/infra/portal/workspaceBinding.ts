// A portal sign-in belongs to the workspace that started it (the account or demo instance and the
// profile open then). The sign-in leaves the page for the portal and comes back through a redirect,
// so the workspace's opaque tag waits in this tab's sessionStorage with the SMART state; a redirect
// that returns to another workspace (a profile switch in another tab, a new demo, another account)
// is refused before any token is asked for, so its records reach no vault.
const KEY = 'INCLUSION_PORTAL_WORKSPACE';

export function bindWorkspace(tag: string): void {
  try {
    sessionStorage.setItem(KEY, tag);
  } catch {
    // Storage blocked: the return finds no binding and fails closed.
  }
}

/** Whether the sign-in being finished was started in `tag`. One use: the binding is removed. */
export function startedIn(tag: string): boolean {
  try {
    const saved = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    return saved !== null && tag !== '' && saved === tag;
  } catch {
    return false;
  }
}

/** Forgets the sign-in: the redirect's code and the SMART state, so nothing can finish it later. */
export function forgetSignIn(): void {
  history.replaceState(null, '', location.pathname);
  try {
    sessionStorage.removeItem('SMART_KEY');
  } catch {
    // ignore
  }
}

export class WorkspaceChangedError extends Error {
  constructor() {
    super('WORKSPACE_CHANGED');
  }
}
