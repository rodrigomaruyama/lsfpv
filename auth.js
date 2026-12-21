(function () {
  'use strict';
  const config = window.PORTAL_AUTH_CONFIG || {};
  const cloud = Boolean(config.url || config.publishableKey);
  const usersKey = 'portal-fv-demo-users-v1';
  const sessionKey = 'portal-fv-demo-session-v1';
  const revisionKey = 'portal-fv-demo-session-revision-v1';
  const tokensKey = 'portal-fv-demo-password-links-v1';
  const defaultEmail = 'admin@portal.example';
  const defaultPassword = 'PortalDemo2026!';
  const redirectUrl = () => location.href.split('#')[0].split('?')[0];
  const normalize = email => email.trim().toLowerCase();
  const read = (key, fallback) => JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback));
  const write = (key, value) => localStorage.setItem(key, JSON.stringify(value));
  const publicUser = user => ({name:user.name,email:user.email,sector:user.sector,role:user.role,active:user.active!==false});
  let client, pendingPassword = false;
  function bytesToHex(bytes) {return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')}
  function randomHex() {return bytesToHex(crypto.getRandomValues(new Uint8Array(24)))}
  async function digestPassword(password, salt) {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({name:'PBKDF2', salt:encoder.encode(salt), iterations:120000, hash:'SHA-256'},key,256);
    return bytesToHex(new Uint8Array(bits));
  }
  async function demoPassword(user, password) {
    const salt=randomHex();user.salt=salt;user.passwordHash=await digestPassword(password,salt);
  }
  function checkPassword(password){if(password.length<8)throw new Error('A senha deve ter pelo menos 8 caracteres.')}
  function demoUsers(){return read(usersKey,[])}
  function demoGetUser(){const email=sessionStorage.getItem(sessionKey);const u=demoUsers().find(v=>v.email===email);const revision=sessionStorage.getItem(revisionKey)||'0';if(!u||u.active===false||String(u.sessionVersion||0)!==revision){sessionStorage.removeItem(sessionKey);sessionStorage.removeItem(revisionKey);return null}return publicUser(u)}
  function fromCloud(user){if(!user||user.app_metadata?.portal_active===false||(user.banned_until&&Date.parse(user.banned_until)>Date.now()))return null;return {email:user.email,name:user.app_metadata?.portal_name||user.email,sector:user.app_metadata?.portal_sector||'',role:user.app_metadata?.portal_role==='admin'?'admin':'operator',active:true}}
  function throwIfError(result){if(result.error)throw new Error(result.error.message);return result.data}
  function demoLink(email){const tokens=read(tokensKey,[]).filter(t=>t.email!==email&&t.expiry>Date.now());const token=randomHex();tokens.push({email,token,expiry:Date.now()+3600000});write(tokensKey,tokens);return redirectUrl()+'#senha/'+token}
  async function init(){
    if(cloud){
      if(!config.url||!config.publishableKey)throw new Error('Configuração incompleta da autenticação Supabase.');
      const type=new URLSearchParams(location.hash.slice(1)).get('type');
      if(type==='recovery'||type==='invite')pendingPassword=true;
      const {createClient}=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
      client=createClient(config.url,config.publishableKey,{auth:{flowType:'implicit',detectSessionInUrl:true,persistSession:true}});
      client.auth.onAuthStateChange(event=>{if(event==='PASSWORD_RECOVERY')pendingPassword=true});
      const result=await client.auth.getSession();throwIfError(result);
      const user=await getUser();return {user,pendingPassword:pendingPassword&&Boolean(user)};
    }
    if(!crypto.subtle)throw new Error('Abra o protótipo em um contexto seguro (HTTPS ou arquivo local compatível).');
    const users=demoUsers();if(!users.length){const admin={email:defaultEmail,name:'Administrador de demonstração',sector:'Administração',role:'admin'};await demoPassword(admin,defaultPassword);write(usersKey,[admin])}
    return {user:demoGetUser(),pendingPassword:false};
  }
  async function getUser(){if(!cloud)return demoGetUser();const session=throwIfError(await client.auth.getSession()).session;if(!session)return null;const result=await client.auth.getUser();if(result.error&&['user_banned','session_not_found','user_not_found','bad_jwt'].includes(result.error.code))return null;return fromCloud(throwIfError(result).user)}
  async function signIn(email,password){email=normalize(email);if(cloud){const result=await client.auth.signInWithPassword({email,password});if(result.error?.code==='user_banned')throw new Error('Conta inativa. Entre em contato com a administração.');const user=fromCloud(throwIfError(result).user);if(!user){await signOut();throw new Error('Conta inativa. Entre em contato com a administração.')}return user}const user=demoUsers().find(v=>v.email===email);if(!user?.passwordHash||await digestPassword(password,user.salt)!==user.passwordHash)throw new Error('E-mail ou senha inválidos.');if(user.active===false)throw new Error('Conta inativa. Entre em contato com a administração.');sessionStorage.setItem(sessionKey,email);sessionStorage.setItem(revisionKey,String(user.sessionVersion||0));return publicUser(user)}
  async function signOut(){if(cloud){throwIfError(await client.auth.signOut());pendingPassword=false}else {sessionStorage.removeItem(sessionKey);sessionStorage.removeItem(revisionKey)}}
  async function adminCall(action,fields={}){const user=await getUser();if(user?.role!=='admin')throw new Error('Acesso restrito a administradores.');return throwIfError(await client.functions.invoke('portal-users',{body:{action,...fields}}))}
  async function listUsers(){if(cloud)return (await adminCall('list')).users;if(demoGetUser()?.role!=='admin')throw new Error('Acesso restrito a administradores.');return demoUsers().map(publicUser)}
  async function invite({name,email,sector,role}){
    email=normalize(email);name=name.trim();sector=sector.trim();if(!name||!email||!sector)throw new Error('Preencha nome, e-mail e setor.');
    if(cloud){await adminCall('invite',{name,email,sector,role});return {link:null}}
    if(demoGetUser()?.role!=='admin')throw new Error('Acesso restrito a administradores.');const users=demoUsers();if(users.some(u=>u.email===email))throw new Error('Já existe um usuário com este e-mail.');users.push({name,email,sector,role:role==='admin'?'admin':'operator'});write(usersKey,users);return {link:demoLink(email)};
  }
  async function requestRecovery(email){email=normalize(email);if(cloud){throwIfError(await client.auth.resetPasswordForEmail(email,{redirectTo:redirectUrl()}));return {link:null}}const exists=demoUsers().some(u=>u.email===email&&u.active!==false);return {link:exists?demoLink(email):null}}
  function validDemoToken(token){const entry=read(tokensKey,[]).find(t=>t.token===token&&t.expiry>Date.now());return entry&&demoUsers().some(user=>user.email===entry.email&&user.active!==false)?entry:null}
  async function completePassword(token,password){
    checkPassword(password);
    if(cloud){if(!pendingPassword)throw new Error('Abra o link de definição de senha recebido por e-mail.');throwIfError(await client.auth.updateUser({password}));pendingPassword=false;await signOut();return}
    const entry=validDemoToken(token);if(!entry)throw new Error('Link inválido ou expirado. Solicite um novo link.');const users=demoUsers();const user=users.find(u=>u.email===entry.email);if(!user)throw new Error('Usuário não localizado.');await demoPassword(user,password);user.sessionVersion=(user.sessionVersion||0)+1;write(usersKey,users);write(tokensKey,read(tokensKey,[]).filter(t=>t.email!==entry.email));sessionStorage.removeItem(sessionKey);sessionStorage.removeItem(revisionKey);
  }
  async function changePassword(current,password){checkPassword(password);const user=await getUser();if(!user)throw new Error('Entre na sua conta.');await signIn(user.email,current);if(cloud){throwIfError(await client.auth.updateUser({password}));return}const users=demoUsers();const account=users.find(u=>u.email===user.email);await demoPassword(account,password);write(usersKey,users);write(tokensKey,read(tokensKey,[]).filter(t=>t.email!==user.email))}
  function demoOperator(email){
    if(demoGetUser()?.role!=='admin')throw new Error('Acesso restrito a administradores.');
    const users=demoUsers();const user=users.find(u=>u.email===normalize(email));
    if(!user)throw new Error('Usuário não localizado.');if(user.role==='admin')throw new Error('Contas de administradores são protegidas.');return {users,user};
  }
  function invalidateDemoSessions(user){user.sessionVersion=(user.sessionVersion||0)+1;write(tokensKey,read(tokensKey,[]).filter(t=>t.email!==user.email))}
  async function setUserActive(email,active){
    if(typeof active!=='boolean')throw new Error('Situação inválida.');
    if(cloud){await adminCall('set-active',{email:normalize(email),active});return}
    const {users,user}=demoOperator(email);if(user.active!==active){user.active=active;if(!active)invalidateDemoSessions(user);write(usersKey,users)}
  }
  async function setUserPassword(email,password){
    checkPassword(password);
    if(cloud){await adminCall('set-password',{email:normalize(email),password});return}
    const {users,user}=demoOperator(email);await demoPassword(user,password);invalidateDemoSessions(user);write(usersKey,users);
  }
  async function extractLabel(image){if(!cloud||!await getUser())throw new Error('Autenticação na nuvem necessária.');const result=await client.functions.invoke('portal-label',{body:{image}});if(result.error)throw new Error('Não foi possível analisar a etiqueta. Verifique a configuração da função e da API OpenAI.');return result.data}
  window.PortalAuth={setUserActive,setUserPassword,extractLabel,cloud,defaultEmail,defaultPassword,init,getUser,signIn,signOut,listUsers,invite,requestRecovery,completePassword,changePassword,validDemoToken:token=>Boolean(!cloud&&validDemoToken(token))};
})();

