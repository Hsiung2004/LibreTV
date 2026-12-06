import { makePool, initialize, audit } from './db.mjs';
import { hashPassword, validUsername } from './security.mjs';
import { randomUUID } from 'node:crypto';
const [cmd,raw,role='user']=process.argv.slice(2);
const username=String(raw||'').trim().toLowerCase();
const pool=makePool();
try{
 if(cmd==='init'){await initialize(pool);console.log('Schema initialized');}
 else if(cmd==='list'){console.table(await pool.query('SELECT username,role,active,last_login FROM users ORDER BY username'));}
 else{
  if(!validUsername(username))throw Error('Invalid username (3-64 ASCII characters)');
  if(cmd==='create'){
   if(!['admin','user'].includes(role))throw Error('Invalid role');
   const hash=await hashPassword(process.env.LIBRETV_NEW_PASSWORD);
   await pool.query('INSERT INTO users(id,username,password_hash,role) VALUES (?,?,?,?)',[randomUUID(),username,hash,role]);
  }else if(cmd==='reset'||cmd==='disable'||cmd==='enable'||cmd==='revoke'){
   const conn=await pool.getConnection();
   try{
    await conn.beginTransaction();
    const rows=await conn.query('SELECT id FROM users WHERE username=? FOR UPDATE',[username]);if(!rows.length)throw Error('Account not found');
    const id=rows[0].id;
    if(cmd==='reset')await conn.query('UPDATE users SET password_hash=? WHERE id=?',[await hashPassword(process.env.LIBRETV_NEW_PASSWORD),id]);
    if(cmd==='disable'||cmd==='enable')await conn.query('UPDATE users SET active=? WHERE id=?',[cmd==='enable'?1:0,id]);
    await conn.query('DELETE FROM sessions WHERE user_id=?',[id]);
    await conn.commit();await audit(pool,id,'cli_'+cmd);
   }catch(e){await conn.rollback();throw e;}finally{conn.release();}
  }else throw Error('Commands: init, list, create USER admin|user, reset USER, disable USER, enable USER, revoke USER');
  console.log('OK: '+cmd+' '+username);
 }
}catch(e){console.error('Account operation failed: '+e.message);process.exitCode=1;}finally{await pool.end();}
