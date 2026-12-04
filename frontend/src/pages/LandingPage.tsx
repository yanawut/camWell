import { Fragment } from 'react'
import { MARK_LABELS, type MarkState } from '../envelope/markLabels'
import { Arrow, LockGlyph, LogoGlyph, Mark, Phrases, ThemeGlyph } from '../envelope/marks'
import { useTheme } from '../hooks/useTheme'
import '../envelope/envelope.css'
import './LandingPage.css'

// หน้า index (/) — ฉากออฟฟิศกลางคืน + การ์ดขอบมน ตัวเน้นสีมะนาวสีเดียว (ดู DESIGN.md)
// ตัวเลขในการ์ดคือค่าเริ่มต้นจริงในโค้ด (types/posture.ts, types/wellbeing.ts, types/fall.ts) — แก้ค่าเริ่มต้นที่นั่นแล้วต้องแก้ที่นี่ด้วย
// หน้านี้ไม่โหลดกล้องหรือโมเดล AI

// ทุกทางเข้าแอปจากหน้านี้ผ่านหน้าเลือกระบบ (SystemChooserPage: MediaPipe หรือ YOLOv8)
// จึงไม่มีลิงก์ตรงไปหน้ากล้อง รายชื่อ หรือภาพรวมของระบบใดระบบหนึ่ง
const LOGIN_HREF = '?systems'

// สิ่งที่กล้องดู และนานแค่ไหนถึงเตือน (ค่าเริ่มต้น)
const DOSAGE: { name: string; what: string; when: string; value: string; unit?: string; tone?: 'accent' | 'danger' }[] = [
  { name: 'ท่านั่ง', what: 'คอยื่น หลังค่อม ไหล่เอียง', when: 'เตือนเมื่อค้าง', value: '8', unit: 'วินาที', tone: 'accent' },
  { name: 'เวลาพัก', what: 'นั่งต่อเนื่องไม่ลุก', when: 'เตือนเมื่อครบ', value: '45', unit: 'นาที' },
  { name: 'ระยะจอ', what: 'นั่งใกล้จอเกินไป', when: 'เตือนเมื่อค้าง', value: '5', unit: 'วินาที' },
  { name: 'ความล้า', what: 'หลับตานาน หาวถี่', when: 'เตือนเมื่อหลับตา', value: '2', unit: 'วินาที' },
  { name: 'การล้ม', what: 'ล้มหรือหลุดเฟรมกะทันหัน', when: 'ไม่ต้องรอ', value: 'ทันที', tone: 'danger' },
]

// จุดเด่นใต้หัวข้อหลัก เว้นวรรคในข้อความคือจุดที่ขึ้นบรรทัดใหม่ได้
const POINTS: { name: string; text: string }[] = [
  { name: 'Smart Posture Alert', text: 'ตรวจจับและแจ้งเตือนทันที เมื่อนั่งผิดท่าต่อเนื่อง จนเสี่ยงต่อออฟฟิศซินโดรม' },
  { name: 'Instant Fall Detection', text: 'แจ้งเตือนเหตุฉุกเฉินแบบเรียลไทม์ เมื่อพบการล้ม ช่วยเหลือได้ทันท่วงที' },
  { name: '100% On-Premise Privacy', text: 'ประมวลผลทั้งหมด บนเครื่องภายในออฟฟิศ ข้อมูลภาพไม่ถูกส่งออกภายนอก ปลอดภัยสูงสุด' },
]

// สองฝั่งที่ใช้ระบบ: คนนั่งโต๊ะ และหัวหน้าทีม/HR
const SIDES: { id: string; to: string; title: string; items: string[] }[] = [
  {
    id: 'side-desk',
    to: 'คนนั่งโต๊ะ',
    title: 'เตือนคุณ ไม่ได้ฟ้องใคร',
    items: [
      'เตือนเงียบ ๆ บนจอที่โต๊ะคุณเอง มีเสียงเฉพาะเมื่อมีคนล้ม',
      'ขยับนิดเดียวไม่เตือน ต้องค้างนาน พอจะเป็นปัญหาก่อน',
      'ลุกจากโต๊ะ 3 นาที นับว่าพักแล้ว ตัวนับเริ่มใหม่',
      'ฟีเจอร์ใบหน้าเลือกปิดได้ ลงทะเบียนต้องให้ความยินยอม และขอลบได้ทุกเมื่อ',
    ],
  },
  {
    id: 'side-lead',
    to: 'หัวหน้าทีม / HR',
    title: 'เห็นทั้งห้อง เฉพาะเรื่องที่ควรรู้',
    items: [
      'ภาพรวมทุกห้องในหน้าเดียว ว่าใครอยู่ และใครมีอาการค้าง',
      'การล้มขึ้นทันที เรื่องอื่นขึ้นเมื่อเป็นนานจริง แจ้งเตือนจึงไม่ท่วม',
      'รายงานประจำวันรายคน พร้อมระดับความเสี่ยง ออฟฟิศซินโดรม',
      'ย้อนดูประวัติแจ้งเตือน และดาวน์โหลดรายงานเป็น CSV',
    ],
  },
]

// บันทึกตัวอย่าง (จำลอง) ของโต๊ะหนึ่งตัว — แสดงว่าระบบปล่อยผ่านอาการสั้น ๆ และเตือนเฉพาะที่ค้าง
const LOG: { time: string; mark: MarkState; event: string; result: string }[] = [
  { time: '09:42', mark: 'empty', event: 'ก้มคอดูมือถือ 3 วินาที', result: 'ไม่เตือน สั้นเกินไป' },
  { time: '10:12', mark: 'ring', event: 'คอยื่นค้าง 8 วินาที', result: 'เตือนบนจอที่โต๊ะ' },
  { time: '10:13', mark: 'strike', event: 'กลับมานั่งตรง', result: 'การเตือนคลี่คลาย' },
  { time: '10:55', mark: 'ring', event: 'นั่งต่อเนื่องครบ 45 นาที', result: 'เตือนให้ลุกพัก' },
  { time: '11:01', mark: 'tick', event: 'ลุกไปเดิน 3 นาที', result: 'นับว่าพักแล้ว' },
]

// วิธีเริ่มใช้: ค่าที่แต่ละออฟฟิศเลือกเองแสดงเป็นแคปซูล
// ทุกขั้นทำในระบบที่เลือกหลังเข้าสู่ระบบ ลิงก์จึงมีที่ขั้นสุดท้ายขั้นเดียว และพาไปหน้าเลือกระบบ
type StepPart = string | { hand: string }
const STEPS: { title: string; parts: StepPart[]; href?: string; link?: string }[] = [
  { title: 'ตั้งกล้อง', parts: ['ใช้', { hand: 'เว็บแคม / USB / IP' }, 'วางตามมุมที่แนะนำ'] },
  { title: 'Calibrate ท่านั่ง', parts: ['นั่งตรง', { hand: '3' }, 'วินาที ครั้งเดียวต่อกล้อง'] },
  { title: 'ลงทะเบียนบุคคล', parts: [{ hand: 'เลือกทำ' }, 'เพื่อแยกการเตือนรายคน ต้องได้รับความยินยอมก่อน'] },
  { title: 'ดูภาพรวม', parts: ['แดชบอร์ด ประวัติแจ้งเตือน และรายงาน', { hand: 'รายวัน' }], href: LOGIN_HREF, link: 'เข้าสู่ระบบ' },
]

function Brand() {
  return (
    <a className="rx-brand" href="./" aria-label="Camwell - หน้าแรก">
      <span className="rx-brand-mark"><LogoGlyph /></span>Camwell
    </a>
  )
}

export default function LandingPage() {
  const { theme, toggleTheme } = useTheme()
  const themeLabel = `เปลี่ยนเป็นโหมด${theme === 'dark' ? 'สว่าง' : 'มืด'}`

  return (
    <div className="rx rx-tokens">
      <div className="rx-scene rx-night">
        <header className="rx-top">
          <Brand />
          <nav className="rx-nav" aria-label="เมนูหน้าแรก">
            <a className="rx-nav-link" href="#watch">กล้องดูอะไร</a>
            <a className="rx-nav-link" href="#how">วิธีใช้</a>
            <a className="rx-nav-link" href="#privacy">ความเป็นส่วนตัว</a>
            <button className="rx-nav-icon" type="button" onClick={toggleTheme} aria-label={themeLabel} title={themeLabel}>
              <ThemeGlyph dark={theme === 'dark'} />
            </button>
            <a className="rx-nav-login" href={LOGIN_HREF}>เข้าสู่ระบบ</a>
          </nav>
        </header>

        <section className="rx-hero" aria-labelledby="rx-title">
          <div className="rx-hero-main">
            <p className="rx-eyebrow">ระบบดูแลสุขภาพในที่ทำงาน</p>
            <h1 id="rx-title"><Phrases text="เปลี่ยนกล้องวงจรปิดธรรมดา" /><br /><Phrases text="เป็น กล้องที่คอย" /><em className="rx-ph">ดูแลคุณ</em></h1>
            <p className="rx-lead">
              <Phrases text="Camwell System ดูแลทุกอิริยาบถ ปลอดภัยและเป็นส่วนตัว ในทุกพื้นที่ทำงาน" />
            </p>
            <ul className="rx-points">
              {POINTS.map((point) => (
                <li key={point.name}>
                  <strong>{point.name}:</strong> <Phrases text={point.text} />
                </li>
              ))}
            </ul>
            <div className="rx-actions">
              <a className="rx-cta" href={LOGIN_HREF} aria-describedby="rx-next">เข้าสู่ระบบ <Arrow size={20} /></a>
              <a className="rx-secondary" href="#how">ดูวิธีใช้</a>
            </div>
            <p className="rx-next" id="rx-next">
              <span className="rx-ph">แล้วเลือกระบบตรวจจับ</span>{' '}
              <span className="rx-ph">MediaPipe หรือ YOLOv8</span>
            </p>
          </div>

          <aside className="rx-glass" aria-label="ตัวอย่างสถานะโต๊ะ (จำลอง)">
            <p className="rx-glass-head"><span>โต๊ะ 3</span><span className="rx-sample">ตัวอย่างจำลอง</span></p>
            <p className="rx-glass-value">32<small>/ 45 นาที</small></p>
            <div className="rx-progress" aria-hidden="true"><span style={{ width: '71%' }} /></div>
            <dl className="rx-glass-rows">
              <div><dt>นั่งต่อเนื่อง</dt><dd>อีก 13 นาทีเตือนพัก</dd></div>
              <div><dt>ท่านั่ง</dt><dd className="is-good">ปกติ</dd></div>
            </dl>
          </aside>
        </section>
      </div>

      <main className="rx-sheet">
        <section className="rx-section" id="watch" aria-labelledby="watch-title">
          <p className="rx-eyebrow">กล้องดูให้</p>
          <h2 id="watch-title" className="rx-heading">ดูห้าเรื่อง เตือนเฉพาะที่นานจริง</h2>
          <ul className="rx-bento">
            {DOSAGE.map((row) => (
              <li key={row.name} className={row.tone && `is-${row.tone}`}>
                <h3>{row.name}</h3>
                <p className="rx-bento-what"><Phrases text={row.what} /></p>
                <p className="rx-bento-dose">
                  <span>{row.when}</span>
                  <strong>{row.value}{row.unit && <small>{row.unit}</small>}</strong>
                </p>
              </li>
            ))}
            <li className="is-privacy" id="privacy">
              <LockGlyph size={30} />
              <h3>ความเป็นส่วนตัว</h3>
              <p className="rx-bento-what"><Phrases text="ประมวลผลบนเครื่องของคุณ ไม่ส่งภาพวิดีโอขึ้นคลาวด์" /></p>
            </li>
          </ul>
          <p className="rx-fine">ตัวเลขคือค่าเริ่มต้น ปรับได้ในหน้าตั้งค่า</p>
        </section>

        <section className="rx-section" id="how" aria-labelledby="how-title">
          <p className="rx-eyebrow">ใครได้อะไร</p>
          <h2 id="how-title" className="rx-heading">ระบบเดียว ใช้ได้สองฝั่ง</h2>
          <div className="rx-sides">
            {SIDES.map((side) => (
              <article key={side.id} className="rx-card" aria-labelledby={side.id}>
                <p className="rx-tag">{side.to}</p>
                <h3 id={side.id}>{side.title}</h3>
                <ul className="rx-checklist">
                  {side.items.map((item) => (
                    <li key={item}><Mark state="tick" label="" small /><span><Phrases text={item} /></span></li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>

        <section className="rx-section" id="log" aria-labelledby="log-title">
          <div className="rx-heading-row">
            <div>
              <p className="rx-eyebrow">เช้าวันหนึ่ง</p>
              <h2 id="log-title" className="rx-heading">เตือนเฉพาะอาการที่ค้าง</h2>
            </div>
            <p className="rx-legend" aria-label="ความหมายของเครื่องหมาย">
              {(['empty', 'ring', 'strike', 'tick'] as const).map((state) => (
                <span key={state}><Mark state={state} label="" small />{MARK_LABELS[state]}</span>
              ))}
            </p>
          </div>
          <div className="rx-card rx-log-card">
            <table className="rx-log">
              <caption>
                บันทึกของโต๊ะ 3 <span className="rx-sample">ตัวอย่างจำลอง</span>
              </caption>
              <thead>
                <tr><th scope="col">เวลา</th><th scope="col"><span className="rx-visually-hidden">สถานะ</span></th><th scope="col">สิ่งที่กล้องเห็น</th><th scope="col">Camwell ทำอะไร</th></tr>
              </thead>
              <tbody>
                {LOG.map((row) => (
                  <tr key={row.time} className={`is-${row.mark}`}>
                    <td className="rx-log-time">{row.time}</td>
                    <td><Mark state={row.mark} /></td>
                    <td className="rx-log-event"><Phrases text={row.event} /></td>
                    <td className="rx-log-result">{row.result}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rx-section" id="start" aria-labelledby="start-title">
          <p className="rx-eyebrow">ติดตั้ง</p>
          <h2 id="start-title" className="rx-heading">เริ่มใช้ 4 ขั้น</h2>
          <ol className="rx-steps">
            {STEPS.map((step, i) => (
              <li key={step.title} className="rx-card">
                <span className="rx-step-num" aria-hidden="true">{i + 1}</span>
                <h3>{step.title}</h3>
                <p className="rx-step-line">
                  {step.parts.map((part, j) => (
                    <Fragment key={j}>
                      {j > 0 && ' '}
                      {typeof part === 'string' ? <Phrases text={part} /> : <span className="rx-blank rx-hand">{part.hand}</span>}
                    </Fragment>
                  ))}
                </p>
                {step.href && <a className="rx-link" href={step.href}>{step.link} <Arrow /></a>}
              </li>
            ))}
          </ol>
        </section>
      </main>

      <footer className="rx-foot">
        <Brand />
        <p>ประมวลผลในออฟฟิศ · ภาพวิดีโอไม่ออกจากออฟฟิศ</p>
        <span>© {new Date().getFullYear()} Camwell</span>
      </footer>
    </div>
  )
}
