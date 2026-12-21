import { createClient } from 'npm:@supabase/supabase-js@2';

const portalUrl = Deno.env.get('PORTAL_URL')!;
const portalOrigin = new URL(portalUrl).origin;
const url = Deno.env.get('SUPABASE_URL')!;
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const client = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const cors = {
  'Access-Control-Allow-Origin': portalOrigin,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  Vary: 'Origin',
};
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
}

async function listAllUsers() {
  const users = [];
  for (let page = 1; ; page++) {
    const { data, error } = await client.auth.admin.listUsers({ page, perPage: 100 });
    if (error) throw new Error(error.message);
    users.push(...data.users);
    if (data.users.length < 100) return users;
  }
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (request.method !== 'POST') return json({ error: 'Método inválido.' }, 405);
  const token = request.headers.get('Authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return json({ error: 'Autenticação necessária.' }, 401);
  const { data: identity, error: identityError } = await client.auth.getUser(token);
  if (identityError || !identity.user) return json({ error: 'Sessão inválida.' }, 401);
  if (identity.user.app_metadata?.portal_role !== 'admin' || identity.user.app_metadata?.portal_active === false) {
    return json({ error: 'Acesso restrito a administradores.' }, 403);
  }
  let body;
  try { body = await request.json(); } catch { return json({ error: 'Dados inválidos.' }, 400); }
  if (body.action === 'list') {
    try {
      const users = (await listAllUsers()).map(user => ({
        email: user.email,
        name: user.app_metadata?.portal_name || user.email,
        sector: user.app_metadata?.portal_sector || '',
        role: user.app_metadata?.portal_role === 'admin' ? 'admin' : 'operator',
        active: user.app_metadata?.portal_active !== false && !(user.banned_until && Date.parse(user.banned_until) > Date.now()),
      }));
      return json({ users });
    } catch { return json({ error: 'Não foi possível listar os usuários.' }, 500); }
  }
  if (body.action === 'set-active' || body.action === 'set-password') {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!email) return json({ error: 'Informe o e-mail do operador.' }, 400);
    if (body.action === 'set-active' && typeof body.active !== 'boolean') return json({ error: 'Situação inválida.' }, 400);
    if (body.action === 'set-password' && (typeof body.password !== 'string' || body.password.length < 8)) {
      return json({ error: 'A senha deve ter pelo menos 8 caracteres.' }, 400);
    }
    try {
      const target = (await listAllUsers()).find(user => user.email?.toLowerCase() === email);
      if (!target) return json({ error: 'Usuário não localizado.' }, 404);
      if (target.app_metadata?.portal_role === 'admin') return json({ error: 'Contas de administradores são protegidas.' }, 403);
      const attributes = body.action === 'set-active'
        ? { ban_duration: body.active ? 'none' : '876000h', app_metadata: { ...target.app_metadata, portal_active: body.active } }
        : { password: body.password };
      const { error } = await client.auth.admin.updateUserById(target.id, attributes);
      if (error) return json({ error: error.message }, 400);
      return json({ success: true });
    } catch { return json({ error: 'Não foi possível atualizar o operador.' }, 500); }
  }
  if (body.action === 'invite') {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const sector = typeof body.sector === 'string' ? body.sector.trim() : '';
    if (!name || !sector || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return json({ error: 'Informe nome, e-mail e setor válidos.' }, 400);
    }
    const { data, error } = await client.auth.admin.inviteUserByEmail(email, {
      data: { name, sector }, redirectTo: portalUrl,
    });
    if (error) return json({ error: error.message }, 400);
    const { error: profileError } = await client.auth.admin.updateUserById(data.user.id, {
      app_metadata: { portal_name: name, portal_sector: sector, portal_role: body.role === 'admin' ? 'admin' : 'operator', portal_active: true },
    });
    if (profileError) return json({ error: 'Convite enviado, mas o perfil do usuário não pôde ser finalizado.' }, 500);
    return json({ success: true });
  }
  return json({ error: 'Operação não reconhecida.' }, 400);
});

