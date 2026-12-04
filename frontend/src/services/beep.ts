// เสียงเตือนการหกล้มด้วย Web Audio API (อาการอื่นเตือนบนจออย่างเดียว ไม่มีเสียง) — ไม่ต้องพึ่งไฟล์เสียงภายนอกเลย ทำให้ทั้งแอปรันแบบ local ได้ 100%

let audioCtx: AudioContext | null = null

function getAudioContext(): AudioContext {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
  }
  return audioCtx
}

/**
 * เสียงแจ้งเตือนฉุกเฉิน (หกล้ม/ตกจากเก้าอี้) — โทนสองเสียงสลับกันซ้ำหลายรอบ
 * (ต้องมี user gesture มาก่อนอย่างน้อย 1 ครั้งตามข้อจำกัดเบราว์เซอร์)
 */
export function playFallAlarm() {
  try {
    const ctx = getAudioContext()
    const startAt = ctx.currentTime
    const toneDurationS = 0.25
    const repeats = 4
    for (let i = 0; i < repeats; i++) {
      const toneStart = startAt + i * toneDurationS * 2
      const freq = i % 2 === 0 ? 1046 : 784 // สลับโทนสูง-ต่ำ
      const oscillator = ctx.createOscillator()
      const gain = ctx.createGain()
      oscillator.type = 'square'
      oscillator.frequency.value = freq
      gain.gain.setValueAtTime(0.0001, toneStart)
      gain.gain.exponentialRampToValueAtTime(0.25, toneStart + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, toneStart + toneDurationS - 0.02)
      oscillator.connect(gain)
      gain.connect(ctx.destination)
      oscillator.start(toneStart)
      oscillator.stop(toneStart + toneDurationS)
    }
  } catch (err) {
    console.warn('[beep] เล่นเสียงแจ้งเตือนฉุกเฉินไม่สำเร็จ:', err)
  }
}
