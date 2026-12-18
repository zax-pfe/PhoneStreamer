# PhoneStreamer

Envoie la caméra du téléphone vers une page web sur le PC, en WebRTC (via PeerJS).

```
PhoneAPP (Vercel, HTTPS)  ──── vidéo WebRTC (pair à pair) ────▶  DesktopAPP (localhost)
            └──── signalisation : serveur public PeerJS (0.peerjs.com) ────┘
```

## 1. Déployer PhoneAPP sur Vercel

Dans Vercel : New Project → choisir le repo → **Root Directory = `PhoneAPP`**
(framework Vite détecté automatiquement). Ou avec la CLI :

```bash
cd PhoneAPP
npx vercel --prod
```

## 2. Lancer DesktopAPP

Mettre l'URL Vercel dans `DesktopAPP/.env` :

```
VITE_PHONE_URL=https://ton-app.vercel.app
```

```bash
cd DesktopAPP
npm install
npm run dev
```

## 3. Connecter

Scanner le QR code affiché sur le PC avec le téléphone (ou ouvrir l'app mobile
et saisir le code à 6 caractères), puis appuyer sur **Démarrer le stream**.

## Notes

- Le téléphone doit être en HTTPS pour accéder à la caméra : c'est le cas sur Vercel.
- Le flux passe directement entre les deux appareils. Le plus fiable est d'avoir le
  téléphone et le PC sur le même Wi-Fi. En 4G ou sur un réseau d'école très filtré,
  la connexion peut échouer faute de serveur TURN.
- Le code du PC est conservé entre deux rechargements. S'il est déjà pris, un nouveau
  code est généré.
- Le flux vidéo est dans l'élément `<video id="remote">` de DesktopAPP. Pour l'utiliser
  ailleurs (canvas, texture Three.js…), partir de `$video.srcObject`.
