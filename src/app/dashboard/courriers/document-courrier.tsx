'use client'
import { useLayoutEffect, useRef, useState } from 'react'
import { SIGNATURE_B64 } from '@/lib/signature'
import { nomPatient } from '@/lib/courriers'

const C = { ink: '#1a1410', texte: '#2b241e', brun: '#4a3f35', gris: '#6b6255', filet: '#d9d1c4' }
const SERIF = "'Playfair Display', Georgia, serif"
const dateLongue = (d?: string | null) => (d ? new Date(String(d).slice(0, 10) + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '')

export default function DocumentCourrier({ c, patient, praticien, cabinet }: any) {
  const boite = useRef<HTMLDivElement>(null)
  const contenu = useRef<HTMLDivElement>(null)
  const [k, setK] = useState(1)
  const cle = JSON.stringify([c?.objet, c?.appel, c?.corps, c?.politesse, c?.destinataire, patient?.id])
  const vu = useRef(cle)

  useLayoutEffect(() => {
    const b = boite.current, x = contenu.current
    if (!b || !x) return
    if (vu.current !== cle) { vu.current = cle; if (k !== 1) { setK(1); return } }
    if (x.scrollHeight > b.clientHeight + 1 && k > 0.62) setK(Math.max(0.62, Math.floor(k * Math.max(0.85, b.clientHeight / x.scrollHeight) * 0.99 * 1000) / 1000))
  })

  const nomPrat = [praticien?.prenom, praticien?.nom].filter(Boolean).join(' ')
  const adresse = cabinet?.adresse || [praticien?.adresse, [praticien?.code_postal, praticien?.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ')
  const ville = cabinet?.nom || praticien?.ville || ''
  const dn = patient?.date_naissance ? new Date(String(patient.date_naissance).slice(0, 10) + 'T12:00:00') : null
  const concerne = patient ? nomPatient(patient) + (dn && !isNaN(dn.getTime()) ? (patient.sexe === 'M' ? ', né le ' : patient.sexe === 'F' ? ', née le ' : ', né(e) le ') + dn.toLocaleDateString('fr-FR') : '') : ''
  const sig = SIGNATURE_B64 ? (String(SIGNATURE_B64).startsWith('data:') ? String(SIGNATURE_B64) : 'data:image/png;base64,' + SIGNATURE_B64) : null
  const paragraphes = String(c?.corps || '').split(/\n\s*\n/).map(p => p.trim()).filter(Boolean)

  return (
    <div className="podian-doc" style={{ width: 794, height: 1120, boxSizing: 'border-box', padding: '56px 70px 36px', background: '#ffffff', fontFamily: 'Inter, "Helvetica Neue", Arial, sans-serif', color: C.texte, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 1, fontSize: 12, color: C.brun, flexShrink: 0 }}>
        <div style={{ fontFamily: SERIF, fontSize: 20, color: C.ink, marginBottom: 2 }}>{nomPrat}</div>
        <div>{praticien?.titre || 'Pédicure-Podologue D.E.'}</div>
        {adresse && <div>{adresse}</div>}
        {praticien?.telephone && <div>{praticien.telephone}</div>}
        {praticien?.email && <div>{praticien.email}</div>}
        {(praticien?.rpps || praticien?.am) && <div>{[praticien?.rpps && 'N° RPPS ' + praticien.rpps, praticien?.am && 'N° AM ' + praticien.am].filter(Boolean).join(', ')}</div>}
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 24, flexShrink: 0 }}>
        <div style={{ width: 300, fontSize: 13.5, lineHeight: 1.5 }}>
          {String(c?.destinataire || '').trim()
            ? <div style={{ whiteSpace: 'pre-line', color: C.ink }}>{c.destinataire}</div>
            : <div style={{ color: '#b7ad9f' }}>[Destinataire]</div>}
          <div style={{ marginTop: 18, color: C.brun }}>{(ville ? ville + ', le ' : 'Le ') + dateLongue(c?.date_courrier)}</div>
        </div>
      </div>

      <div ref={boite} style={{ flex: 1, minHeight: 0, overflow: 'hidden', marginTop: 26 }}>
        <div ref={contenu} style={{ fontSize: 14 * k, lineHeight: 1.62 }}>
          {String(c?.objet || '').trim() && <p style={{ margin: 0 }}><b style={{ color: C.ink }}>Objet :</b> {c.objet}</p>}
          {concerne && <p style={{ margin: '0.15em 0 0' }}><b style={{ color: C.ink }}>Concerne :</b> {concerne}</p>}
          {String(c?.appel || '').trim() && <p style={{ margin: '1.5em 0 0.9em' }}>{c.appel}</p>}
          {paragraphes.length === 0 && <p style={{ margin: 0, color: '#b7ad9f' }}>[Le texte du courrier apparaîtra ici]</p>}
          {paragraphes.map((t, i) => <p key={i} style={{ margin: '0 0 0.85em', textAlign: 'justify', whiteSpace: 'pre-line' }}>{t}</p>)}
          {String(c?.politesse || '').trim() && <p style={{ margin: '0.9em 0 0', textAlign: 'justify' }}>{c.politesse}</p>}
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', flexShrink: 0, marginTop: 10 }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, fontSize: 12.5, color: C.brun, width: 240 }}>
          <div style={{ height: 76, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{sig && <img src={sig} alt="Signature" style={{ maxHeight: 70, maxWidth: 190 }} />}</div>
          <span>{nomPrat}</span>
        </div>
      </div>
      <div style={{ fontSize: 10.5, color: C.gris, textAlign: 'center', borderTop: '1px solid ' + C.filet, paddingTop: 8, marginTop: 14, flexShrink: 0 }}>
        Courrier confidentiel, couvert par le secret professionnel.
      </div>
    </div>
  )
}
