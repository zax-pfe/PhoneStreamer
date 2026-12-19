import './style.css'
import Peer from 'peerjs'
import QRCode from 'qrcode'

// URL de l'app mobile déployée sur Vercel (voir .env)
const PHONE_URL = import.meta.env.VITE_PHONE_URL || 'https://your-phone-app.vercel.app'

const $video = document.querySelector('#remote')
const $pairing = document.querySelector('#pairing')
const $qr = document.querySelector('#qr')
const $peerId = document.querySelector('#peer-id')
const $link = document.querySelector('#phone-link')
const $status = document.querySelector('#status')
const $fullscreen = document.querySelector('#fullscreen')

let currentCall = null

function setStatus(text, state = 'idle') {
  $status.textContent = text
  $status.dataset.state = state
}

// Code court et lisible, gardé entre deux rechargements de page
function getPeerId(forceNew = false) {
  let id = localStorage.getItem('phonestreamer-id')
  if (!id || forceNew) {
    const chars = 'abcdefghjkmnpqrstuvwxyz23456789'
    const code = Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('')
    id = `ps-${code}`
    localStorage.setItem('phonestreamer-id', id)
  }
  return id
}

function showPairing(show) {
  $pairing.hidden = !show
}

async function renderPairing(id) {
  const url = `${PHONE_URL}?id=${encodeURIComponent(id)}`
  $peerId.textContent = id.replace(/^ps-/, '')
  $link.href = url
  $link.textContent = url
  await QRCode.toCanvas($qr, url, { width: 260, margin: 1 })
}

function handleCall(call) {
  // Un seul flux à la fois : le nouvel appel remplace l'ancien
  if (currentCall) currentCall.close()
  currentCall = call

  call.answer() // réception seule, on n'envoie rien au téléphone
  setStatus('Téléphone en cours de connexion…', 'pending')

  call.on('stream', (stream) => {
    $video.srcObject = stream
    $video.play().catch(() => {})
    showPairing(false)
    setStatus('Flux reçu', 'live')
  })

  const onEnd = () => {
    if (currentCall !== call) return
    currentCall = null
    $video.srcObject = null
    showPairing(true)
    setStatus('Téléphone déconnecté, en attente…', 'idle')
  }
  call.on('close', onEnd)
  call.on('error', onEnd)

  // Détecte aussi les coupures réseau brutales (fermeture d'onglet, veille…)
  call.peerConnection?.addEventListener('connectionstatechange', () => {
    const s = call.peerConnection.connectionState
    if (s === 'failed' || s === 'closed') onEnd()
  })
}

function start(forceNewId = false) {
  const id = getPeerId(forceNewId)
  const peer = new Peer(id)

  peer.on('open', async (openId) => {
    await renderPairing(openId)
    setStatus('En attente du téléphone…', 'idle')
  })

  peer.on('call', handleCall)

  peer.on('disconnected', () => {
    setStatus('Serveur perdu, reconnexion…', 'pending')
    peer.reconnect()
  })

  peer.on('error', (err) => {
    console.error(err)
    if (err.type === 'unavailable-id') {
      // Code déjà pris (autre onglet ouvert ?) → on en génère un nouveau
      peer.destroy()
      start(true)
      return
    }
    setStatus(`Erreur : ${err.type}`, 'error')
  })
}

// ─── Rotation manuelle de la vidéo ──────────────────────────────
// Tu tournes le téléphone, tu tournes la vidéo ici : ↺ / ↻ (ou touches Q / D)
const $angle = document.querySelector('#angle')
let angle = Number(localStorage.getItem('phonestreamer-desktop-angle')) || 0

function applyRotation() {
  $video.classList.toggle('quarter-turn', angle % 180 !== 0)
  $video.style.setProperty('--angle', `${angle}deg`)
  $angle.textContent = `${angle}°`
}

function rotate(delta) {
  angle = (angle + delta + 360) % 360
  localStorage.setItem('phonestreamer-desktop-angle', String(angle))
  applyRotation()
}

document.querySelector('#rotate-left').addEventListener('click', () => rotate(-90))
document.querySelector('#rotate-right').addEventListener('click', () => rotate(90))
document.addEventListener('keydown', (e) => {
  if (e.key === 'q' || e.key === 'ArrowLeft') rotate(-90)
  if (e.key === 'd' || e.key === 'ArrowRight') rotate(90)
})
applyRotation()

$fullscreen.addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen()
  else document.documentElement.requestFullscreen()
})

start()
