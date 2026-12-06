import test from 'node:test';
import assert from 'node:assert/strict';
import { publicIPv4, allowedTarget, safeOrigin, token, digest, validUsername, hashPassword, checkPassword, validateFavorites } from './security.mjs';
test('proxy rejects local/reserved hosts and nonapproved destinations',()=>{
 for(const ip of ['127.0.0.1','10.0.0.1','172.31.1.1','192.168.1.2','169.254.169.254','100.64.0.1','0.1.2.3','::1','::ffff:127.0.0.1','198.18.0.1','203.0.113.1'])assert.equal(publicIPv4(ip),false);
 assert.equal(publicIPv4('8.8.8.8'),true);
 const h=new Set(['example.com']);
 for(const u of ['http://127.0.0.1','file:///etc/passwd','https://example.com.evil.test','https://user@example.com','https://example.com:444','https://other.test'])assert.throws(()=>allowedTarget(u,h));
 assert.equal(allowedTarget('https://example.com/a',h).hostname,'example.com');
});
test('origin and cookie token primitives',()=>{
 assert.throws(()=>safeOrigin('http://192.168.1.2:18090',true));
 assert.equal(safeOrigin('http://127.0.0.1:18090',true),'http://127.0.0.1:18090');
 assert.equal(safeOrigin('https://tv.example.com',false),'https://tv.example.com');
 assert.notEqual(token(),token());assert.equal(digest(token()).length,64);assert.equal(validUsername('admin'),true);assert.equal(validUsername('../admin'),false);
});
test('scrypt password verification',async()=>{
 const h=await hashPassword('Long-test-password-123');
 assert.equal(await checkPassword('Long-test-password-123',h),true);
 assert.equal(await checkPassword('Wrong-password-123',h),false);
 assert.equal(await checkPassword('Long-test-password-123',null),false);
});
test('favorites validation strips extra fields',()=>{
 const x=validateFavorites([{title:'Example',user_id:'other',sources:[]}]);
 assert.equal(x.length,1);assert.equal(x[0].user_id,undefined);assert.throws(()=>validateFavorites([{}]));
});
