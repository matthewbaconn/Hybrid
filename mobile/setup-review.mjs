// Produces an insert-only D1 seed for a dedicated, synthetic App Review member.
import { createHash, pbkdf2Sync, randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
const [output] = process.argv.slice(2);
const password = process.env.MILESET_REVIEW_PASSWORD;
if (!output || !password || password.length < 16 || password.length > 200) {
  throw new Error('Usage: set MILESET_REVIEW_PASSWORD (16–200 characters), then run node setup-review.mjs <private-new-file.sql>.');
}
const email = 'mileset-apple-review@example.com';
const id = key => createHash('sha256').update('mileset/apple-review/v1/' + key).digest('hex').slice(0,24);
const now = new Date();
const date = offset => { const d = new Date(now); d.setUTCDate(d.getUTCDate()+offset); return d.toISOString().slice(0,10); };
const salt = randomBytes(16).toString('hex');
const hash = pbkdf2Sync(password, salt, 100000, 32, 'sha256').toString('hex');
const profile = {name:'App Review',goal:'half',start:date(-7),raceDate:date(70),weekly:18,longest:7,prDist:'10k',prSec:3150,weight:165,lifts:2,liftExp:'Some',days:[0,1,2,3,4,5,6],longDay:6};
const quote = v => "'" + String(v).replaceAll("'", "''") + "'";
const sql = [];
function insert(table, columns, values, conflict) {
  sql.push('INSERT INTO ' + table + ' (' + columns + ') VALUES (' + values.map(quote).join(',') + ') ON CONFLICT (' + conflict + ') DO NOTHING;');
}
const user = id('account'), stamp = now.toISOString();
// A different account owning this email is a constraint error. No existing password is replaced.
insert('users','id,email,name,salt,pass_hash,created,terms_at',[user,email,'App Review',salt,hash,stamp,stamp],'id');
insert('profiles','user_id,data,updated',[user,JSON.stringify(profile),stamp],'user_id');
for (const [key,meal,name,cal,p,c,f] of [['oats','Breakfast','Sample berry oats',340,14,52,9],['bowl','Lunch','Sample rice bowl',510,28,68,14]]) {
  insert('food','id,user_id,date,meal,name,cal,protein,carbs,fat,created',[id(key).slice(0,20),user,date(0),meal,name,cal,p,c,f,stamp],'id');
}
for (const [key,offset,type,name,mi,minutes] of [['run',-2,'run','Sample easy run',3,32],['lift',-1,'lift','Sample strength workout',0,40]]) {
  insert('activities','id,user_id,source,ext_id,date,type,name,mi,minutes,created',[id(key).slice(0,20),user,'manual','review-'+key,date(offset),type,name,mi,minutes,stamp],'id');
}
await writeFile(output, sql.join('\n')+'\n',{flag:'wx',mode:0o600});
console.log('Prepared insert-only review seed for ' + email + '. Apply it to the database used by the review build.');

