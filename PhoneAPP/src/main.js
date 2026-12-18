import './style.css'
import Peer from 'peerjs'

const $video = document.querySelector('#preview')
const $form = document.querySelector('#connect')
const $code = document.querySelector('#code')
const $status = document.querySelector('#status')
const $orientation = document.querySelector('#orientation')
const $rotate = document.querySelector('#rotate')
const $flip = document.querySelector('#flip')
const $stop = document.querySelector('#stop')

let peer = null
let call = null
let cameraStream = null
let facingMode = 'environment' // caméra arrière par défaut

// ─── Orientation ────────────────────────────────────────────────
// auto      : on envoie l'image telle que le navigateur la donne
// landscape : sortie toujours horizontale (rotation de 90° si besoin)
// portrait  : sortie toujours verticale
const ORIENTATIONS = { auto: 'Auto', landscape: 'Paysage', portrait: 'Portrait' }
let orientation = localStorage.getItem('phonestreamer-orientation') || 'landscape'
let extraTurn = Number(localStorage.getItem('phonestreamer-turn')) || 0 // 0 ou 180

// ─── Pipeline caméra → canvas → WebRTC ──────────────────────────
// Le canvas fait la rotation : ça marche même si la rotation auto du
// téléphone est verrouillée. Sa piste vidéo ne change jamais, donc on
// peut changer de caméra ou d'orientation sans couper la connexion.
const source = document.createElement('video')
source.muted = true
source.playsInline = true
source.className = 'source'
document.body.append(source) // iOS ne lit pas une vidéo hors du DOM

const canvas = document.createElement('canvas')
canvas.width = 1280
canvas.height = 720
const ctx = canvas.getContext('2d')
let outputStream = null
let drawing = false

function drawFrame() {
  if (!drawing) return
  const vw = source.videoWidth
  const vh = source.videoHeight

  if (vw && vh) {
    const isPortrait = vh > vw
    let quarterTurn = false
    if (orientation === 'landscape') quarterTurn = isPortrait
    if (orientation === 'portrait') quarterTurn = !isPortrait

    const w = quarterTurn ? vh : vw
    const h = quarterTurn ? vw : vh
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }

    const angle = ((quarterTurn ? 90 : 0) + extraTurn) * (Math.PI / 180)
    ctx.save()
    ctx.translate(w / 2, h / 2)
    ctx.rotate(angle)
    ctx.drawImage(source, -vw / 2, -vh / 2, vw, vh)
    ctx.restore()
  }

  scheduleFrame()
}

function scheduleFrame() {
  if (source.requestVideoFrameCallback) source.requestVideoFrameCallback(drawFrame)
  else requestAnimationFrame(drawFrame)
}

function startDrawing() {
  if (drawing) return
  drawing = true
  scheduleFrame()
}

function getOutputStream() {
  if (!outputStream) outputStream = canvas.captureStream(30)
  return outputStream
}

// ─── UI ─────────────────────────────────────────────────────────
function setStatus(text, state = 'idle') {
  $status.textContent = text
  $status.dataset.state = state
}

function setStreaming(on) {
  $form.hidden = on
  for (const $b of [$orientation, $rotate, $flip, $stop]) $b.hidden = !on
}

function renderOrientation() {
  $orientation.textContent = `⟲ ${ORIENTATIONS[orientation]}`
}

// Accepte "abc123" ou "ps-abc123"
function toPeerId(code) {
  const clean = code.trim().toLowerCase()
  return clean.startsWith('ps-') ? clean : `ps-${clean}`
}

async function openCamera() {
  // Sur mobile, il faut libérer la caméra avant d'en ouvrir une autre
  cameraStream?.getTracks().forEach((t) => t.stop())
  cameraStream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      facingMode: { ideal: facingMode },
      width: { ideal: 1280 },
      height: { ideal: 720 },
      frameRate: { ideal: 30 },
    },
  })
  source.srcObject = cameraStream
  await source.play()
  startDrawing()
}

function stop(message = 'Stream arrêté') {
  const [c, p, s] = [call, peer, cameraStream]
  call = peer = cameraStream = null // avant close() pour éviter un double appel via 'close'
  c?.close()
  p?.destroy()
  s?.getTracks().forEach((t) => t.stop())
  drawing = false
  source.srcObject = null
  $video.srcObject = null
  setStreaming(false)
  setStatus(message, 'idle')
}

async function start(code) {
  const targetId = toPeerId(code)
  localStorage.setItem('phonestreamer-last-code', code)

  try {
    setStatus('Ouverture de la caméra…', 'pending')
    await openCamera()
  } catch (err) {
    console.error(err)
    setStatus(`Caméra refusée : ${err.name}`, 'error')
    return
  }

  const stream = getOutputStream()
  $video.srcObject = stream // l'aperçu montre exactement ce qui est envoyé
  setStreaming(true)
  setStatus('Connexion au PC…', 'pending')

  peer = new Peer()

  peer.on('open', () => {
    call = peer.call(targetId, stream)

    call.peerConnection?.addEventListener('connectionstatechange', () => {
      const s = call?.peerConnection?.connectionState
      if (s === 'connected') setStatus('En direct', 'live')
      if (s === 'failed') stop('Connexion perdue')
    })

    call.on('close', () => {
      if (peer) stop('Le PC a fermé la connexion')
    })
  })

  peer.on('error', (err) => {
    console.error(err)
    if (err.type === 'peer-unavailable') {
      stop('Code introuvable : le PC est-il bien ouvert ?')
    } else {
      stop(`Erreur : ${err.type}`)
    }
  })
}

$form.addEventListener('submit', (e) => {
  e.preventDefault()
  if ($code.value.trim()) start($code.value)
})

$stop.addEventListener('click', () => stop())

$orientation.addEventListener('click', () => {
  const keys = Object.keys(ORIENTATIONS)
  orientation = keys[(keys.indexOf(orientation) + 1) % keys.length]
  localStorage.setItem('phonestreamer-orientation', orientation)
  renderOrientation()
})

// Retourne l'image de 180° (si le paysage est à l'envers)
$rotate.addEventListener('click', () => {
  extraTurn = extraTurn ? 0 : 180
  localStorage.setItem('phonestreamer-turn', String(extraTurn))
})

$flip.addEventListener('click', async () => {
  facingMode = facingMode === 'environment' ? 'user' : 'environment'
  try {
    await openCamera() // le canvas continue d'émettre, rien à renégocier
  } catch (err) {
    console.error(err)
    setStatus(`Impossible de changer de caméra : ${err.name}`, 'error')
  }
})

// Pré-remplit le code depuis le QR (?id=ps-xxxx) ou depuis la dernière session
const params = new URLSearchParams(location.search)
const fromUrl = params.get('id')
$code.value = (fromUrl || localStorage.getItem('phonestreamer-last-code') || '').replace(/^ps-/, '')
renderOrientation()

if (!window.isSecureContext) {
  setStatus('HTTPS requis pour accéder à la caméra', 'error')
}
