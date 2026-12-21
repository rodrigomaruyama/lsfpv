# Autenticação do Portal FV

O site funciona em modo demonstração enquanto `auth-config.js` está vazio. Os usuários e as senhas fictícias (derivadas com PBKDF2 e salt) permanecem no navegador. A simulação de convite e recuperação apresenta um link local, válido por uma hora. Utilize apenas dados fictícios nesse modo.

## Ativação com Supabase

1. Crie um projeto Supabase. Em Authentication, habilite e-mail/senha, desabilite o cadastro público e configure SMTP para envio dos convites e recuperação.
2. Configure **Site URL** e **Redirect URLs** com a URL HTTPS publicada do Portal FV (a raiz do site, sem fragmento `#`).
3. Cadastre o primeiro usuário administrador pelo painel do Supabase. No SQL Editor, associe a permissão e o perfil a esse usuário (substitua os valores de exemplo):

```sql
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"portal_role":"admin","portal_name":"Nome do administrador","portal_sector":"Administração"}'::jsonb,
    raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || '{"name":"Nome do administrador","sector":"Administração"}'::jsonb
where lower(email) = lower('admin@laboratorio.example');
```

4. No projeto Supabase vinculado pela CLI, publique a função `portal-users`, presente em `supabase/functions/portal-users/index.ts`, e configure a variável `PORTAL_URL` com a URL exata do site. Exemplo:

```sh
supabase secrets set PORTAL_URL=https://conta.github.io/repositorio/
supabase functions deploy portal-users
```

A função valida o token e a permissão de administrador no servidor. A chave de serviço do Supabase fica no ambiente da função.

5. Preencha `auth-config.js` com a URL do projeto Supabase e a sua chave **publicável**. Publique `index.html`, `auth.js` e `auth-config.js` no GitHub Pages. Nunca inclua chaves secretas na interface.
6. Faça login com o primeiro administrador e utilize Administração para convidar usuários. O convidado define a própria senha pelo link que recebe por e-mail.

A configuração real de autenticação está preparada, porém depende de um projeto Supabase configurado e da publicação da função. Os registros de módulos, ensaios e anexos continuam no IndexedDB local. Na integração futura com os bancos de dados, as APIs de gravação deverão identificar o operador pelo token validado no servidor e persistir o e-mail verificável junto ao registro do ensaio.


## Gerenciamento de operadores

Na página Administração, o administrador pode inativar, reativar e redefinir a senha dos operadores. As contas administrativas estão protegidas. Os registros históricos permanecem associados ao e-mail do operador.

Se as funções já estiverem publicadas, atualize-as para disponibilizar essas ações e bloquear contas inativas na leitura de etiquetas:

```sh
supabase functions deploy portal-users
supabase functions deploy portal-label
```

A situação é mantida pelo servidor no metadado administrativo `portal_active` e a inativação bloqueia novos acessos pelo mecanismo de banimento do Supabase. As futuras APIs de dados devem consultar o estado atual do usuário no servidor antes de aceitar operações, inclusive durante sessões que já estavam abertas.
