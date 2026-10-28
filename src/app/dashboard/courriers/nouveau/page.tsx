'use client'
import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import { TYPES_COURRIER, typeDe } from '@/lib/courriers'

const norm = (s: any) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

function Nouveau() {
  const router = useRouter()
  const sp = useSearchParams()
  const [uid, setUid] = useState('')
  const [patients, setPatients] = useState<any[]>([])
  const [cabinets, setCabinets] = useState<any[]>([])
  const [patientId, setPatientId] = useState(sp.get('patient') || '')
  const [q, setQ] = useState('')
  const [creation, setCreation] = useState(false)

  const creer = async (u: string, cabs: any[], cle: string, pid: string, bid: string | null) => {
    if (!pid) { alert("Choisis d'abord le patient"); return }
    setCreation(true)
    const supabase = createClient()
    let bilan_id: string | null = bid || null
    let cabinet_id: string | null = cabs[0]?.id || null
    if (bid) {
      const { data } = await supabase.from('bilans').select('id, cabinet_id').eq('id', bid).single()
      if (data?.cabinet_id) cabinet_id = data.cabinet_id
    } else if (cle !== 'libre') {
      const { data } = await supabase.from('bilans').select('id, cabinet_id').eq('patient_id', pid).eq('praticien_id', u).order('date_bilan', { ascending: false }).limit(1)
      if (data && data[0]) { bilan_id = data[0].id; if (data[0].cabinet_id) cabinet_id = data[0].cabinet_id }
    }
    const t = typeDe(cle)
    const { data, error } = await supabase.from('courriers').insert({
      praticien_id: u, patient_id: pid, cabinet_id, bilan_id, type: t.cle,
      destinataire: t.destinataire, objet: t.objet, appel: t.appel, politesse: t.politesse, corps: '',
    }).select('id').single()
    if (error || !data) { alert('Erreur : ' + (error?.message || 'création impossible')); setCreation(false); return }
    router.replace('/dashboard/courriers/' + data.id + (bilan_id && t.cle !== 'libre' ? '?rediger=1' : ''))
  }

  useEffect(() => {
    (async () => {
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { router.push('/auth/login'); return }
      const u = session.user.id
      setUid(u)
      const [{ data: p }, { data: c }] = await Promise.all([
        supabase.from('patients').select('id, nom, prenom, date_naissance').eq('praticien_id', u).order('nom').range(0, 4999),
        supabase.from('cabinets').select('id, nom').eq('praticien_id', u).order('created_at'),
      ])
      setPatients(p || []); setCabinets(c || [])
      const pid = sp.get('patient'), type = sp.get('type')
      if (pid && type) creer(u, c || [], type, pid, sp.get('bilan'))
    })()
  }, [])

  const choisi = patients.find(p => p.id === patientId)
  const filtres = q.trim() ? patients.filter(p => norm(p.nom + ' ' + p.prenom).includes(norm(q.trim())) || norm(p.prenom + ' ' + p.nom).includes(norm(q.trim()))).slice(0, 30) : []

  if (creation) return <div style={{ padding: 40, fontFamily: 'Inter, sans-serif', color: 'var(--fg-3)' }}>Préparation du courrier…</div>

  return (
    <div style={{ padding: '28px 32px 60px', maxWidth: 1100, margin: '0 auto', fontFamily: 'Inter, sans-serif', color: 'var(--fg)', display: 'flex', flexDirection: 'column', gap: 18, boxSizing: 'border-box', fontSize: 13.5 }}>
      <style>{`
        .cn-carte{background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:18px 20px;display:flex;flex-direction:column;gap:12px}
        .cn-champ{font:inherit;font-size:14px;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--fg);width:100%;box-sizing:border-box}
        .cn-grille{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}
        .cn-type{text-align:left;font:inherit;background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:16px;cursor:pointer;display:flex;flex-direction:column;gap:6px;color:var(--fg)}
        .cn-type:hover:not(:disabled){border-color:var(--accent)}
        .cn-type:disabled{opacity:.45;cursor:default}
        .cn-type:focus-visible,.cn-champ:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
      `}</style>
      <div>
        <Link href="/dashboard/ordonnances?onglet=courriers" style={{ fontSize: 13, color: 'var(--fg-3)', textDecoration: 'none' }}>← Ordonnances</Link>
        <h1 style={{ fontFamily: 'var(--font-display)', fontWeight: 400, fontSize: 30, margin: '6px 0 0' }}>Nouveau courrier</h1>
      </div>
      <section className="cn-carte">
        <b>Patient</b>
        {choisi ? (
          <div className="cn-champ" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--surface-2)' }}>
            <b>{choisi.nom} {choisi.prenom}</b>
            <button type="button" onClick={() => { setPatientId(''); setQ('') }} style={{ border: 'none', background: 'none', color: 'var(--fg-2)', cursor: 'pointer', font: 'inherit', fontSize: 13 }}>Changer</button>
          </div>
        ) : <input className="cn-champ" autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Tape le nom du patient…" aria-label="Rechercher le patient" />}
        {!choisi && filtres.length > 0 && (
          <div style={{ border: '1px solid var(--line)', borderRadius: 8, maxHeight: 260, overflow: 'auto' }}>
            {filtres.map(p => (
              <button key={p.id} type="button" onClick={() => setPatientId(p.id)} style={{ display: 'flex', justifyContent: 'space-between', width: '100%', padding: '10px 12px', border: 'none', borderBottom: '1px solid var(--line-2)', background: 'var(--surface)', font: 'inherit', fontSize: 14, cursor: 'pointer', textAlign: 'left', color: 'var(--fg)' }}>
                <span>{p.nom} {p.prenom}</span><span style={{ fontSize: 12.5, color: 'var(--fg-3)' }}>{p.date_naissance ? new Date(p.date_naissance).toLocaleDateString('fr-FR') : ''}</span>
              </button>
            ))}
          </div>
        )}
      </section>
      <p style={{ margin: 0, color: 'var(--fg-2)' }}>{choisi ? 'Choisis le type de courrier :' : 'Choisis le patient, puis le type de courrier.'}</p>
      <div className="cn-grille">
        {TYPES_COURRIER.map(t => (
          <button key={t.cle} className="cn-type" disabled={!patientId} onClick={() => creer(uid, cabinets, t.cle, patientId, null)}>
            <b style={{ fontSize: 15 }}>{t.lib}</b>
            <span style={{ fontSize: 12.5, color: 'var(--fg-3)', lineHeight: 1.45 }}>{t.desc}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

export default function Page() {
  return <Suspense><Nouveau /></Suspense>
}
