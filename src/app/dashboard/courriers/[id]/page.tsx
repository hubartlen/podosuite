'use client'
import { Suspense, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import { BoutonApercu } from '@/components/mobile'
import DocumentCourrier from '@/app/dashboard/courriers/document-courrier'
import { TYPES_COURRIER, typeDe, nomPatient } from '@/lib/courriers'

const ageDe = (d?: string | null) => {
  if (!d) return null
  const n = new Date(String(d).slice(0, 10) + 'T12:00:00')
  return isNaN(n.getTime()) ? null : Math.floor((Date.now() - n.getTime()) / (365.25 * 24 * 3600 * 1000))
}
const dateFr = (d?: string | null) => (d ? new Date(String(d).slice(0, 10) + 'T12:00:00').toLocaleDateString('fr-FR') : '')

function Editeur() {
  const { id } = useParams() as { id: string }
  const router = useRouter()
  const sp = useSearchParams()
  const [c, setC] = useState<any>(null)
  const [patient, setPatient] = useState<any>(null)
  const [praticien, setPraticien] = useState<any>(null)
  const [cabinets, setCabinets] = useState<any[]>([])
  const [bilans, setBilans] = useState<any[]>([])
  const [recents, setRecents] = useState<string[]>([])
  const [consignes, setConsignes] = useState('')
  const [etat, setEtat] = useState('')
  const [redaction, setRedaction] = useState(false)
  const pret = useRef(false)
  const auto = useRef(false)

  useEffect(() => {
    (async () => {
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { router.push('/auth/login'); return }
      const u = session.user.id
      const { data: co } = await supabase.from('courriers').select('*, patient:patients(*)').eq('id', id).eq('praticien_id', u).single()
      if (!co) { router.push('/dashboard/courriers'); return }
      const p = Array.isArray(co.patient) ? co.patient[0] : co.patient
      const [{ data: prat }, { data: cabs }, { data: bil }, { data: dest }] = await Promise.all([
        supabase.from('praticiens').select('*, cabinets(id, nom, adresse, telephone)').eq('id', u).single(),
        supabase.from('cabinets').select('id, nom, adresse').eq('praticien_id', u).order('created_at'),
        p ? supabase.from('bilans').select('id, date_bilan, format, donnees, remarques').eq('patient_id', p.id).eq('praticien_id', u).order('date_bilan', { ascending: false }) : Promise.resolve({ data: [] } as any),
        supabase.from('courriers').select('destinataire').eq('praticien_id', u).neq('id', id).order('created_at', { ascending: false }).limit(60),
      ])
      const vus = new Set<string>()
      const r: string[] = []
      ;(dest || []).forEach((x: any) => { const t = String(x.destinataire || '').trim(); if (t && !vus.has(t) && t !== 'Docteur\nMédecin traitant') { vus.add(t); r.push(t) } })
      const { patient: _p, ...reste } = co
      setPatient(p); setPraticien(prat); setCabinets(cabs || []); setBilans(bil || []); setRecents(r.slice(0, 6))
      setC({ ...reste, corps: reste.corps || '' })
    })()
  }, [id])

  useEffect(() => {
    if (!c) return
    if (!pret.current) { pret.current = true; return }
    setEtat('Modifications en cours…')
    const t = setTimeout(async () => {
      const { error } = await createClient().from('courriers').update({
        type: c.type, date_courrier: c.date_courrier, cabinet_id: c.cabinet_id, bilan_id: c.bilan_id, destinataire: c.destinataire,
        objet: c.objet, appel: c.appel, corps: c.corps, politesse: c.politesse, updated_at: new Date().toISOString(),
      }).eq('id', id)
      setEtat(error ? 'Erreur : ' + error.message : 'Enregistré')
    }, 600)
    return () => clearTimeout(t)
  }, [c])

  const maj = (champs: any) => setC((x: any) => ({ ...x, ...champs }))

  const changerType = (cle: string) => {
    const ancien: any = typeDe(c.type), nouveau: any = typeDe(cle)
    const ch: any = { type: cle }
    ;['appel', 'politesse', 'objet', 'destinataire'].forEach(k => { if (!String(c[k] || '').trim() || c[k] === ancien[k]) ch[k] = nouveau[k] })
    maj(ch)
  }

  const rediger = async () => {
    if (!c) return
    const b = bilans.find(x => x.id === c.bilan_id)
    if (!b && !consignes.trim()) { setEtat("Choisis un bilan ou écris en quelques mots ce que doit contenir le courrier, puis relance."); return }
    if (c.corps.trim() && !confirm('Remplacer le texte actuel par une nouvelle proposition ?')) return
    setRedaction(true); setEtat('Rédaction en cours, une quinzaine de secondes…')
    try {
      const { data: { session } } = await createClient().auth.getSession()
      if (!session) throw new Error('Session expirée, reconnecte-toi')
      const res = await fetch('/api/courrier', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
        body: JSON.stringify({
          type: c.type, donnees: b?.format === 2 ? b.donnees : null, remarques: b && b.format !== 2 ? b.remarques : null,
          date_bilan: b?.date_bilan || null, age: ageDe(patient?.date_naissance), sexe: patient?.sexe || null,
          destinataire: c.destinataire, consignes,
        }),
      })
      const r = await res.json()
      if (!res.ok) throw new Error(r.error || 'Erreur')
      const nom = nomPatient(patient) || 'le patient'
      const rempl = (s: string) => String(s || '').replace(/\{patient\}/g, nom)
      maj({ objet: rempl(r.objet) || c.objet, corps: rempl(r.corps) })
      setEtat('Courrier rédigé : relis-le et ajuste si besoin')
    } catch (e: any) { setEtat('Rédaction impossible : ' + (e?.message || '')) }
    setRedaction(false)
  }

  useEffect(() => {
    if (!c || auto.current || sp.get('rediger') !== '1' || c.corps.trim() || !c.bilan_id) return
    auto.current = true
    rediger()
  }, [c?.id])

  const supprimer = async () => {
    if (!confirm('Supprimer définitivement ce courrier ?')) return
    await createClient().from('courriers').delete().eq('id', id)
    router.push('/dashboard/courriers')
  }

  if (!c) return <div style={{ padding: 40, color: 'var(--fg-3)', fontFamily: 'Inter, sans-serif' }}>Chargement du courrier…</div>
  const cabinet = cabinets.find(x => x.id === c.cabinet_id)

  return (
    <div className="ce">
      <style>{`
        .ce{display:grid;grid-template-columns:minmax(0,1fr) 420px;gap:22px;padding:24px 32px 60px;max-width:1440px;margin:0 auto;font-family:Inter,sans-serif;color:var(--fg);box-sizing:border-box;font-size:13.5px}
        .ce *:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
        .ce-col{display:flex;flex-direction:column;gap:14px;min-width:0}
        .ce-carte{background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:16px 18px;display:flex;flex-direction:column;gap:12px}
        .ce-carte h2{margin:0;font-size:14px;font-weight:600}
        .ce-champ{display:flex;flex-direction:column;gap:6px;font-size:12.5px;color:var(--fg-3)}
        .ce-champ input,.ce-champ select,.ce-champ textarea{font:inherit;font-size:14px;color:var(--fg);padding:9px 11px;border:1px solid var(--line);border-radius:8px;background:var(--surface);box-sizing:border-box;width:100%}
        .ce-champ textarea{resize:vertical;line-height:1.55}
        .ce-grille{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
        .ce-btn{font:inherit;font-size:13.5px;padding:9px 14px;border-radius:8px;border:1px solid var(--line);background:var(--surface);color:var(--fg);cursor:pointer;text-decoration:none;white-space:nowrap;display:inline-flex;align-items:center}
        .ce-btn:hover{border-color:var(--accent)}
        .ce-btn-a{background:var(--accent);color:var(--accent-fg);border-color:var(--accent);font-weight:600}
        .ce-btn-a:disabled{opacity:.6;cursor:default}
        .ce-puce{font:inherit;font-size:12.5px;padding:5px 9px;border:1px dashed var(--line);border-radius:6px;background:var(--surface);color:var(--fg-2);cursor:pointer;max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .ce-puce:hover{border-color:var(--accent);color:var(--fg)}
        .ce-claude{background:var(--surface-2)}
        .ce-apercu{position:sticky;top:16px;align-self:start;background:var(--surface-3);border-radius:10px;padding:14px;max-height:calc(100vh - 32px);overflow:auto}
        .ce-apercu>.podian-doc{zoom:.48;box-shadow:0 2px 10px rgba(0,0,0,.15)}
        @media (max-width:1150px){.ce{grid-template-columns:1fr}.ce-apercu{display:none}}
        @media (max-width:640px){.ce{padding:16px 12px 90px}.ce-grille{grid-template-columns:1fr}}
      `}</style>

      <div className="ce-col">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <Link href="/dashboard/ordonnances?onglet=courriers" style={{ fontSize: 13, color: 'var(--fg-3)', textDecoration: 'none' }}>← Ordonnances</Link>
            <h1 style={{ fontFamily: 'var(--font-display)', fontWeight: 400, fontSize: 28, margin: '4px 0 2px' }}>{typeDe(c.type).lib}{patient ? ', ' + patient.prenom + ' ' + patient.nom : ''}</h1>
            <div style={{ fontSize: 12.5, color: 'var(--fg-3)' }} aria-live="polite">{etat || 'Enregistrement automatique'}</div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {patient && <Link className="ce-btn" href={'/dashboard/patients/' + patient.id}>Fiche patient</Link>}
            <a className="ce-btn ce-btn-a" href={'/impression/courrier/' + id} target="_blank" rel="noopener">Imprimer</a>
          </div>
        </div>

        <section className="ce-carte">
          <h2>Destinataire</h2>
          <div className="ce-grille">
            <label className="ce-champ">Type de courrier
              <select value={c.type} onChange={e => changerType(e.target.value)}>
                {TYPES_COURRIER.map(t => <option key={t.cle} value={t.cle}>{t.lib}</option>)}
              </select>
            </label>
            <label className="ce-champ">Date<input type="date" value={c.date_courrier || ''} onChange={e => maj({ date_courrier: e.target.value })} /></label>
            <label className="ce-champ">Cabinet (en-tête)
              <select value={c.cabinet_id || ''} onChange={e => maj({ cabinet_id: e.target.value || null })}>
                <option value="">Adresse principale</option>
                {cabinets.map(x => <option key={x.id} value={x.id}>{x.nom}</option>)}
              </select>
            </label>
          </div>
          <label className="ce-champ">Nom, spécialité et adresse du destinataire
            <textarea rows={4} value={c.destinataire || ''} onChange={e => maj({ destinataire: e.target.value })} placeholder={'Docteur Martin\nMédecin généraliste\n12 rue de la République\n93200 Saint-Denis'} />
          </label>
          {recents.length > 0 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: 12, color: 'var(--fg-3)' }}>Récents :</span>
              {recents.map(r => <button key={r} type="button" className="ce-puce" title={r} onClick={() => maj({ destinataire: r })}>{r.split('\n')[0]}</button>)}
            </div>
          )}
        </section>

        <section className="ce-carte ce-claude">
          <h2>Rédiger avec Claude</h2>
          <label className="ce-champ">À partir du bilan
            <select value={c.bilan_id || ''} onChange={e => maj({ bilan_id: e.target.value || null })}>
              <option value="">Aucun bilan</option>
              {bilans.map(b => <option key={b.id} value={b.id}>Bilan du {dateFr(b.date_bilan)}{b.format === 2 ? '' : ' (ancien format)'}</option>)}
            </select>
          </label>
          <label className="ce-champ">Tes consignes (facultatif)
            <textarea rows={3} value={consignes} onChange={e => setConsignes(e.target.value)} placeholder="Ex. : insister sur l'inégalité de longueur, demander son avis sur une radiographie du bassin, patiente professeure de musique…" />
          </label>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, color: 'var(--fg-3)' }}>Seules les données cliniques sont envoyées, jamais le nom du patient.</span>
            <button type="button" className="ce-btn ce-btn-a" disabled={redaction} onClick={rediger}>{redaction ? 'Rédaction en cours…' : c.corps.trim() ? 'Rédiger à nouveau' : 'Rédiger le courrier'}</button>
          </div>
        </section>

        <section className="ce-carte">
          <h2>Courrier</h2>
          <label className="ce-champ">Objet<input value={c.objet || ''} onChange={e => maj({ objet: e.target.value })} /></label>
          <label className="ce-champ">Formule d'appel<input value={c.appel || ''} onChange={e => maj({ appel: e.target.value })} placeholder="Docteur," /></label>
          <label className="ce-champ">Texte (un paragraphe par bloc, séparés par une ligne vide)
            <textarea style={{ minHeight: 340 }} value={c.corps} onChange={e => maj({ corps: e.target.value })} placeholder="Écris ton courrier ici, ou utilise Rédiger avec Claude ci-dessus." />
          </label>
          <label className="ce-champ">Formule de politesse<textarea rows={2} value={c.politesse || ''} onChange={e => maj({ politesse: e.target.value })} /></label>
        </section>
        <button className="ce-btn" style={{ alignSelf: 'flex-start', color: '#9a3b16' }} onClick={supprimer}>Supprimer ce courrier</button>
      </div>

      <aside className="ce-apercu" aria-label="Aperçu du courrier">
        <DocumentCourrier c={c} patient={patient} praticien={praticien} cabinet={cabinet} />
      </aside>
      <BoutonApercu><DocumentCourrier c={c} patient={patient} praticien={praticien} cabinet={cabinet} /></BoutonApercu>
    </div>
  )
}

export default function Page() {
  return <Suspense><Editeur /></Suspense>
}
