import './style.css'
import Peer from 'peerjs'

const $video = document.querySelector('#preview')
const $form = document.querySelector('#connect')
const $code = document.querySelector('#code')
const $status = document.querySelector('#status')
const $flip = document.querySelector('#flip')
const $stop = document.querySelector('#stop')

let peer = null
let call = null
let stream = null
let facingMode = 'environment' // caméra arrière par défaut

function setStatus(text, state = 'idle') {
  $status.textContent = text
  $status.dataset.state = state
}

function setStreaming(on) {
  $form.hidden = on
  $flip.hidden = !on
  $stop.hidden = !on
}

// Accepte "abc123" ou "ps-abc123"
function toPeerId(code) {
  const clean = code.trim().toLowerCase()
  return clean.startsWith('ps-') ? clean : `ps-${clean}`
}

async function openCamera() {
  // Sur mobile, il faut libérer la caméra avant d'en ouvrir une autre
  stream?.getTracks().forEach((t) => t.stop())
  stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      facingMode: { ideal: facingMode },
      width: { ideal: 1280 },
      height: { ideal: 720 },
      frameRate: { ideal: 30 },
    },
  })
  $video.srcObject = stream
  $video.classList.toggle('mirror', facingMode === 'user')
  return stream
}

function stop(message = 'Stream arrêté') {
  const [c, p, s] = [call, peer, stream]
  call = peer = stream = null // avant close() pour éviter un double appel via 'close'
  c?.close()
  p?.destroy()
  s?.getTracks().forEach((t) => t.stop())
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

$flip.addEventListener('click', async () => {
  facingMode = facingMode === 'environment' ? 'user' : 'environment'
  try {
    const newStream = await openCamera()
    const track = newStream.getVideoTracks()[0]
    // Remplace la piste vidéo sans renégocier la connexion
    const sender = call?.peerConnection?.getSenders().find((s) => s.track?.kind === 'video' || s.track === null)
    await sender?.replaceTrack(track)
  } catch (err) {
    console.error(err)
    setStatus(`Impossible de changer de caméra : ${err.name}`, 'error')
  }
})

// Pré-remplit le code depuis le QR (?id=ps-xxxx) ou depuis la dernière session
const params = new URLSearchParams(location.search)
const fromUrl = params.get('id')
$code.value = (fromUrl || localStorage.getItem('phonestreamer-last-code') || '').replace(/^ps-/, '')

if (!window.isSecureContext) {
  setStatus('HTTPS requis pour accéder à la caméra', 'error')
}
