import mariadb from 'mariadb';
import { readFile } from 'node:fs/promises';
export function makePool(){
 const e=process.env;
 if(!e.DB_PASSWORD||!e.DB_USER||!/^libretv(?:_[a-z0-9_]+)?$/.test(e.DB_NAME||'')||['root','admin'].includes(e.DB_USER.toLowerCase()))throw Error('Use a dedicated libretv database and non-root account');
 return mariadb.createPool({host:e.DB_HOST||'127.0.0.1',port:Number(e.DB_PORT||3306),database:e.DB_NAME,user:e.DB_USER,password:e.DB_PASSWORD,connectionLimit:8,acquireTimeout:5000,timezone:'Z',bigIntAsNumber:true});
}
export async function initialize(pool){
 const schema=await readFile(new URL('./schema.sql',import.meta.url),'utf8');
 for(const stmt of schema.split(';').map(x=>x.trim()).filter(Boolean))await pool.query(stmt);
}
export async function audit(pool,userId,action){await pool.query('INSERT INTO audit_log(user_id,action) VALUES (?,?)',[userId||null,action]);}
