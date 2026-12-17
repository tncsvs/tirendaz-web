import type { APIRoute } from 'astro';
import { destroyAdminSession } from '../../lib/auth';

export const POST: APIRoute = async ({ cookies, redirect }) => {
  destroyAdminSession(cookies);
  return redirect('/yonetim/login', 302);
};
