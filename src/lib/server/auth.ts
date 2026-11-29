import 'server-only';
import { cookies } from 'next/headers';
import { getStore } from '../../../local/store';
import { SESSION_COOKIE, sessionUser } from '../../../local/auth';
export async function requireUser() {
 const token=(await cookies()).get(SESSION_COOKIE)?.value || '';
 return {user:sessionUser(getStore(),token)};
}
