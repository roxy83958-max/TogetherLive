# TOGETHER LIVE — proiect web

Proiect de bază full-stack pentru Together Live: interfață responsive, autentificare, camere, chat persistent, video/audio WebRTC pentru camere mici și panou de administrare.

## Cerințe
- Node.js 20 sau mai nou
- npm
- Pentru acces din internet: hosting cu HTTPS; pentru video/audio fiabil între rețele diferite este recomandat un server TURN.

## Pornire locală
1. Dezarhivează proiectul.
2. În directorul proiectului rulează `npm install`.
3. Copiază `.env.example` în `.env`.
4. Editează `.env`: setează un `JWT_SECRET` lung și aleatoriu, `ADMIN_EMAIL` și `ADMIN_PASSWORD` (parola administratorului se setează aici, nu este inclusă în cod).
5. Rulează `npm start`.
6. Deschide `http://localhost:3000`.

La prima pornire este creat contul de administrator dacă adresa din `ADMIN_EMAIL` nu există deja. Baza de date SQLite (`data.sqlite`) se creează automat.

## Funcții incluse
- Înregistrare și autentificare cu parolă hash-uită și sesiune JWT.
- Camere de discuții și istoric de mesaje.
- Chat în timp real prin Socket.IO.
- Video/audio peer-to-peer WebRTC (mesh; potrivit doar pentru camere mici).
- Administrare membri: blocare/deblocare cont.
- Administrare țări: blocare/deblocare pe baza țării declarate la înregistrare.
- Creare camere de către administrator.
- Interfață adaptivă pentru telefon, tabletă și desktop.

## Limitări importante — înainte de lansare publică
Acesta este un MVP funcțional de pornire, nu o lansare de producție și nu o aplicație nativă publicată în Google Play/App Store. Nu sunt incluse încă: verificarea reală a țării după IP/serviciu geolocație, sistem de raportare și moderare avansată, recuperare e-mail/parolă, încărcare foto/albume, prieteni și mesaje private, cadouri/puncte, notificări push, politici GDPR/termeni, protecție anti-abuz/rate limiting, backup și monitorizare.

Blocarea țării se bazează pe țara declarată de utilizator și nu poate împiedica pe cineva să aleagă altă țară. Pentru blocare reală pe regiune trebuie integrat un serviciu IP geolocation și reguli de proxy/VPN.

WebRTC folosește un server STUN public pentru testare. Pentru conexiuni fiabile, mai ales pe date mobile și în rețele restrictive, configurează un TURN propriu și adaugă-l în `iceServers` din `public/app.js`. Camerele video mesh consumă multă bandă când cresc participanții; pentru grupuri mari folosește un server media SFU (ex. LiveKit/mediasoup).

Înainte de lansare: configurează HTTPS, schimbă secretele, setează backup pentru `data.sqlite`, verifică securitatea, politica de confidențialitate și obligațiile legale aplicabile.
