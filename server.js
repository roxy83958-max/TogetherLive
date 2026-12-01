require('dotenv').config();
const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const helmet = require('helmet');
const cors = require('cors');
const Database = require('better-sqlite3');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: process.env.PUBLIC_ORIGIN || true } });
const PORT = Number(process.env.PORT || 3000);
const SECRET = process.env.JWT_SECRET;
if (!SECRET || SECRET.length < 24) { console.error('Seteaza JWT_SECRET (minimum 24 caractere) in .env'); process.exit(1); }
const db = new Database(path.join(__dirname, 'data.sqlite'));
db.pragma('journal_mode = WAL');
db.exec(`
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL, country TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'member', blocked INTEGER NOT NULL DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS rooms(id INTEGER PRIMARY KEY, name TEXT NOT NULL, description TEXT DEFAULT '', created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, room_id INTEGER NOT NULL, user_id INTEGER NOT NULL, text TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS blocked_countries(country TEXT PRIMARY KEY);
`);
const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const adminPassword = process.env.ADMIN_PASSWORD || '';
if (adminEmail && adminPassword) {
  const existing = db.prepare('SELECT id FROM users WHERE email=?').get(adminEmail);
  if (!existing) db.prepare('INSERT INTO users(name,email,password,country,role) VALUES(?,?,?,?,?)').run('Administrator', adminEmail, bcrypt.hashSync(adminPassword, 12), 'Romania', 'admin');
  else db.prepare("UPDATE users SET role='admin' WHERE email=?").run(adminEmail);
}
if (db.prepare('SELECT COUNT(*) n FROM rooms').get().n === 0) db.prepare('INSERT INTO rooms(name,description) VALUES(?,?)').run('Camera principală', 'Bine ai venit în Together Live!');

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors()); app.use(express.json({limit:'1mb'}));
app.use(express.static(path.join(__dirname, 'public')));
const publicUser = u => ({id:u.id,name:u.name,email:u.email,country:u.country,role:u.role,blocked:!!u.blocked});
function auth(req,res,next){ try { const token=(req.headers.authorization||'').replace(/^Bearer\s+/i,''); req.user=jwt.verify(token,SECRET); next(); } catch { res.status(401).json({error:'Autentificare necesară'}); } }
function admin(req,res,next){ if(req.user.role!=='admin') return res.status(403).json({error:'Acces rezervat administratorului'}); next(); }
function isBlockedCountry(country){return !!db.prepare('SELECT country FROM blocked_countries WHERE country=?').get(country);}
app.post('/api/register',(req,res)=>{
 const {name,email,password,country}=req.body||{};
 if(!name||!email||!password||!country||String(password).length<8) return res.status(400).json({error:'Completează toate câmpurile. Parola trebuie să aibă minimum 8 caractere.'});
 const cleanEmail=String(email).trim().toLowerCase();
 if(isBlockedCountry(String(country))) return res.status(403).json({error:'Înregistrările din această țară sunt momentan restricționate.'});
 try { const info=db.prepare('INSERT INTO users(name,email,password,country) VALUES(?,?,?,?)').run(String(name).trim().slice(0,50),cleanEmail,bcrypt.hashSync(String(password),12),String(country)); const user=db.prepare('SELECT * FROM users WHERE id=?').get(info.lastInsertRowid); res.json({token:jwt.sign({id:user.id,role:user.role},SECRET,{expiresIn:'7d'}),user:publicUser(user)}); }
 catch {res.status(409).json({error:'Adresa de e-mail este deja folosită.'});}
});
app.post('/api/login',(req,res)=>{const {email,password}=req.body||{}; const u=db.prepare('SELECT * FROM users WHERE email=?').get(String(email||'').trim().toLowerCase()); if(!u||!bcrypt.compareSync(String(password||''),u.password)) return res.status(401).json({error:'E-mail sau parolă incorectă'}); if(u.blocked) return res.status(403).json({error:'Contul este blocat'}); if(isBlockedCountry(u.country)) return res.status(403).json({error:'Accesul din țara contului este restricționat'}); res.json({token:jwt.sign({id:u.id,role:u.role},SECRET,{expiresIn:'7d'}),user:publicUser(u)});});
app.get('/api/me',auth,(req,res)=>{const u=db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id); if(!u||u.blocked)return res.status(401).json({error:'Cont indisponibil'});res.json({user:publicUser(u)});});
app.get('/api/rooms',auth,(req,res)=>res.json({rooms:db.prepare('SELECT id,name,description FROM rooms ORDER BY id').all()}));
app.get('/api/rooms/:id/messages',auth,(req,res)=>{const room=Number(req.params.id);res.json({messages:db.prepare('SELECT m.id,m.text,m.created_at,u.name FROM messages m JOIN users u ON u.id=m.user_id WHERE m.room_id=? ORDER BY m.id DESC LIMIT 100').all(room).reverse()});});
app.post('/api/rooms',auth,admin,(req,res)=>{const name=String(req.body.name||'').trim();if(!name)return res.status(400).json({error:'Numele camerei este obligatoriu'});const x=db.prepare('INSERT INTO rooms(name,description,created_by) VALUES(?,?,?)').run(name.slice(0,60),String(req.body.description||'').slice(0,200),req.user.id);res.json({id:x.lastInsertRowid});});
app.get('/api/admin/users',auth,admin,(req,res)=>res.json({users:db.prepare('SELECT id,name,email,country,role,blocked,created_at FROM users ORDER BY id DESC').all()}));
app.post('/api/admin/users/:id/block',auth,admin,(req,res)=>{if(Number(req.params.id)===req.user.id)return res.status(400).json({error:'Nu îți poți bloca propriul cont'});db.prepare('UPDATE users SET blocked=? WHERE id=?').run(req.body.blocked?1:0,Number(req.params.id));res.json({ok:true});});
app.get('/api/admin/countries',auth,admin,(req,res)=>res.json({countries:db.prepare('SELECT country FROM blocked_countries ORDER BY country').all().map(x=>x.country)}));
app.post('/api/admin/countries',auth,admin,(req,res)=>{const c=String(req.body.country||'').trim();if(!c)return res.status(400).json({error:'Țara este obligatorie'});db.prepare('INSERT OR IGNORE INTO blocked_countries(country) VALUES(?)').run(c);res.json({ok:true});});
app.delete('/api/admin/countries/:country',auth,admin,(req,res)=>{db.prepare('DELETE FROM blocked_countries WHERE country=?').run(decodeURIComponent(req.params.country));res.json({ok:true});});

const online = new Map();
io.use((socket,next)=>{try{const token=(socket.handshake.auth||{}).token;socket.user=jwt.verify(token,SECRET);const u=db.prepare('SELECT * FROM users WHERE id=?').get(socket.user.id);if(!u||u.blocked||isBlockedCountry(u.country))return next(new Error('Cont fără acces'));socket.profile=publicUser(u);next();}catch{next(new Error('Autentificare necesară'));}});
io.on('connection',socket=>{
 socket.on('join-room',({roomId}={})=>{const room=Number(roomId);if(!db.prepare('SELECT id FROM rooms WHERE id=?').get(room))return; for(const r of socket.rooms)if(r!=='')socket.leave(r);socket.join(`room:${room}`);socket.data.room=room;socket.to(`room:${room}`).emit('peer-joined',{peerId:socket.id,user:socket.profile});socket.emit('room-peers',Array.from(io.sockets.adapter.rooms.get(`room:${room}`)||[]).filter(id=>id!==socket.id).map(id=>({peerId:id,user:online.get(id)})));online.set(socket.id,socket.profile);});
 socket.on('leave-room',()=>{if(socket.data.room){socket.to(`room:${socket.data.room}`).emit('peer-left',{peerId:socket.id});socket.leave(`room:${socket.data.room}`);socket.data.room=null;}});
 socket.on('chat-message',({text}={})=>{const value=String(text||'').trim().slice(0,1000),room=socket.data.room;if(!value||!room)return;const x=db.prepare('INSERT INTO messages(room_id,user_id,text) VALUES(?,?,?)').run(room,socket.user.id,value);io.to(`room:${room}`).emit('chat-message',{id:x.lastInsertRowid,text:value,name:socket.profile.name,created_at:new Date().toISOString()});});
 for(const event of ['offer','answer','ice-candidate']) socket.on(event,({to,...payload}={})=>{if(to)io.to(to).emit(event,{from:socket.id,...payload});});
 socket.on('disconnect',()=>{online.delete(socket.id);if(socket.data.room)socket.to(`room:${socket.data.room}`).emit('peer-left',{peerId:socket.id});});
});
app.get('*',(req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));
server.listen(PORT,()=>console.log(`Together Live rulează pe http://localhost:${PORT}`));
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get('/style.css', (req, res) => res.sendFile(path.join(__dirname, 'style.css')));
app.get('/app.js', (req, res) => res.sendFile(path.join(__dirname, 'app.js')));
