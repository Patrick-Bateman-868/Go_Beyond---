import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {promisify} from 'node:util';
const scrypt=promisify(crypto.scrypt);
export function createAccounts(dir, invite){
 fs.mkdirSync(dir,{recursive:true,mode:0o700});
 const file=path.join(dir,'accounts.json');
 const users=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):[];
 // Сессии хранятся как хеши токенов: после перезапуска сервера директор остаётся в аккаунте.
 const sessFile=path.join(dir,'sessions.json');
 let saved=[];try{saved=fs.existsSync(sessFile)?JSON.parse(fs.readFileSync(sessFile,'utf8')):[]}catch{saved=[]}
 const sessions=new Map(saved.filter(([,s])=>s&&s.until>Date.now())), attempts=new Map();
 const storeSessions=()=>{try{fs.writeFileSync(sessFile+'.tmp',JSON.stringify([...sessions]),{mode:0o600});fs.renameSync(sessFile+'.tmp',sessFile)}catch(e){console.error('sessions:',e.message)}};
 const store=()=>{fs.writeFileSync(file+'.tmp',JSON.stringify(users),{mode:0o600});fs.renameSync(file+'.tmp',file)};
 const safe=u=>({id:u.id,name:u.name,email:u.email,role:u.role,profile:u.profile||{}});
 const hash=t=>crypto.createHash('sha256').update(t).digest('hex');
 const token=req=>String(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('zt_session='))?.slice(11)||'';
 const user=req=>{const k=hash(token(req)), s=sessions.get(k);if(!s)return null;if(s.until<Date.now()){sessions.delete(k);return null}return users.find(u=>u.id===s.id)||null};
 const cookie=(req,res,t,age)=>res.setHeader('Set-Cookie',`zt_session=${t}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${req.socket.encrypted||req.headers['x-forwarded-proto']==='https'?'; Secure':''}`);
 const limit=req=>{const k=req.socket.remoteAddress||'unknown', now=Date.now();for(const [a,b] of attempts)if(b.until<now)attempts.delete(a);const x=attempts.get(k)||{n:0,until:now+600000};if(++x.n>30)throw Error('Слишком много попыток. Повторите через 10 минут.');attempts.set(k,x)};
 const begin=(u,req,res)=>{sessions.delete(hash(token(req)));for(const [k,s] of sessions)if(s.until<Date.now())sessions.delete(k);const t=crypto.randomBytes(32).toString('hex');sessions.set(hash(t),{id:u.id,until:Date.now()+86400000*7});cookie(req,res,t,604800);storeSessions();return {user:safe(u)}};
 const equal=(a,b)=>crypto.timingSafeEqual(Buffer.from(hash(a)),Buffer.from(hash(b)));
 const signup=async(body,req,res)=>{limit(req);const email=String(body.email||'').trim().toLowerCase(),name=String(body.name||'').trim(),password=String(body.password||'');const role=body.role==='director'?'director':'resident';if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||name.length<2||name.length>80||password.length<8||password.length>128)throw Error('Укажите имя, корректный email и пароль от 8 до 128 символов.');if(role==='director'&&!equal(String(body.invite||''),invite))throw Error('Неверный код приглашения директора.');if(users.some(u=>u.email===email))throw Error('Аккаунт уже существует. Войдите.');const salt=crypto.randomBytes(16).toString('hex'),digest=(await scrypt(password,salt,64)).toString('hex');if(users.some(u=>u.email===email))throw Error('Аккаунт уже существует. Войдите.');const u={id:crypto.randomUUID(),name,email,role,salt,digest,profile:{}};users.push(u);store();return begin(u,req,res)};
 const login=async(body,req,res)=>{limit(req);const email=String(body.email||'').trim().toLowerCase(),password=String(body.password||'');if(password.length>128)throw Error('Неверный email или пароль.');const u=users.find(u=>u.email===email),digest=(await scrypt(password,u?.salt||'0'.repeat(32),64)).toString('hex');if(!u||!equal(digest,u.digest))throw Error('Неверный email или пароль.');return begin(u,req,res)};
 return {user,safe,signup,login,logout:(req,res)=>{sessions.delete(hash(token(req)));storeSessions();cookie(req,res,'',0);return {ok:true}},profile:(u,p)=>{u.profile=p;store();return safe(u)}};
}
