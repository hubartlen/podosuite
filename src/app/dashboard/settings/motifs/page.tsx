'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'

type Ligne = { motif: string; couleur: string; hex: string; duree: string; action: string; designation: string; prix: string }
const norm = (s: any) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

async function compresser(fichier: File): Promise<{ data: string; type: string }> {
  const url = URL.createObjectURL(fichier)
  const img = await new Promise<HTMLImageElement>((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = url })
  const max = 2000
  const k = Math.min(1, max / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  URL.revokeObjectURL(url)
  return { data: c.toDataURL('image/png').split(',')[1], type: 'image/png' }
}

export default function ImportMotifs() {
  const router = useRouter()
  const [cabinets, setCabinets] = useState<any[]>([])
  const [cabinetId, setCabinetId] = useState('')
  const [apercu, setApercu] = useState('')
  const [lignes, setLignes] = useState<Ligne[]>([])
  const [etat, setEtat] = useState('')
  const [analyse, setAnalyse] = useState(false)
  const [application, setApplication] = useState(false)
  const [tous, setTous] = useState(true)

  const charger = async () => {
    const supabase = createClient()
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) { router.push('/auth/login'); return }
    const { data } = await supabase.from('cabinets').select('id, nom, tarifs(id, designation, prix, ordre, couleur_doctolib)').eq('praticien_id', session.user.id).order('created_at')
    const c = (data || []).map((x: any) => ({ ...x, tarifs: (x.tarifs || []).sort((a: any, b: any) => a.ordre - b.ordre) }))
    setCabinets(c)
    if (!cabinetId && c.length) setCabinetId(c[0].id)
  }
  useEffect(() => { charger() }, [])

  const cabinet = cabinets.find(c => c.id === cabinetId)

  const lire = async (fichier: File) => {
    if (!cabinetId) return
    setAnalyse(true); setEtat('Lecture de la capture…'); setLignes([])
    setApercu(URL.createObjectURL(fichier))
    try {
      const { data, type } = await compresser(fichier)
      const { data: { session } } = await createClient().auth.getSession()
      const res = await fetch('/api/import-motifs', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session?.access_token }, body: JSON.stringify({ image: data, mediaType: type, cabinetId }) })
      const r = await res.json()
      if (!res.ok) throw new Error(r.error || 'lecture impossible')
      setLignes((r.motifs || []).map((m: any) => ({ ...m, action: m.tarif ? m.tarif : 'nouveau', designation: m.motif, prix: '' })))
      setEtat((r.motifs || []).length + ' motif' + ((r.motifs || []).length > 1 ? 's lus' : ' lu') + '. Vérifie les correspondances, puis applique.')
    } catch (e: any) { setEtat('Erreur : ' + (e?.message || '')) }
    setAnalyse(false)
  }

  useEffect(() => {
    const coller = (e: ClipboardEvent) => {
      const f = Array.from(e.clipboardData?.files || []).find(x => x.type.startsWith('image/'))
      if (f) { e.preventDefault(); lire(f) }
    }
    window.addEventListener('paste', coller)
    return () => window.removeEventListener('paste', coller)
  }, [cabinetId])

  const maj = (i: number, champs: Partial<Ligne>) => setLignes(ls => ls.map((l, j) => (j === i ? { ...l, ...champs } : l)))

  const appliquer = async () => {
    if (!cabinet) return
    setApplication(true); setEtat('Enregistrement…')
    const supabase = createClient()
    let couleurs = 0, crees = 0, ailleurs = 0
    let ordre = Math.max(0, ...cabinet.tarifs.map((t: any) => t.ordre || 0))
    const autres = cabinets.filter(c => c.id !== cabinet.id)
    try {
      for (const l of lignes) {
        if (l.action === 'ignorer') continue
        const couleur = l.couleur + (l.hex ? ' (' + l.hex + ')' : '')
        let designation = l.action
        if (l.action === 'nouveau') {
          designation = l.designation.trim() || l.motif
          ordre += 1
          const { error } = await supabase.from('tarifs').insert({ cabinet_id: cabinet.id, designation, prix: parseFloat(l.prix.replace(',', '.')) || 0, ordre, couleur_doctolib: couleur })
          if (error) throw new Error(error.message)
          crees++
        } else {
          const t = cabinet.tarifs.find((x: any) => x.designation === l.action)
          if (!t) continue
          const { error } = await supabase.from('tarifs').update({ couleur_doctolib: couleur }).eq('id', t.id)
          if (error) throw new Error(error.message)
          couleurs++
        }
        if (tous) {
          for (const c of autres) {
            const t = c.tarifs.find((x: any) => norm(x.designation) === norm(designation))
            if (t) { await supabase.from('tarifs').update({ couleur_doctolib: couleur }).eq('id', t.id); ailleurs++ }
          }
        }
      }
      setEtat(couleurs + ' couleur' + (couleurs > 1 ? 's renseignées' : ' renseignée') + (crees ? ', ' + crees + ' acte' + (crees > 1 ? 's créés' : ' créé') : '') + (ailleurs ? ', ' + ailleurs + ' reportée' + (ailleurs > 1 ? 's' : '') + ' sur l\'autre cabinet' : '') + '.')
      setLignes([])
      await charger()
    } catch (e: any) { setEtat('Erreur : ' + (e?.message || '')) }
    setApplication(false)
  }

  return (
    <div className="mo">
      <style>{`
        .mo{padding:24px 32px 60px;max-width:1240px;margin:0 auto;font-family:Inter,sans-serif;color:var(--fg);display:flex;flex-direction:column;gap:16px;box-sizing:border-box;font-size:13.5px}
        .mo *:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
        .mo-titre{font-family:var(--font-display);font-weight:400;font-size:30px;margin:4px 0 0}
        .mo-petit{font-size:12.5px;color:var(--fg-3)}
        .mo-carte{background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:16px 18px;display:flex;flex-direction:column;gap:12px}
        .mo-seg{display:flex;gap:6px;flex-wrap:wrap}
        .mo-seg button{font:inherit;font-size:13px;padding:8px 12px;border-radius:7px;border:1px solid var(--line);background:var(--surface);color:var(--fg-2);cursor:pointer}
        .mo-seg button[aria-pressed=true]{background:var(--dark);color:var(--on-dark);border-color:var(--dark)}
        .mo-depot{border:2px dashed var(--line);border-radius:10px;padding:26px;text-align:center;cursor:pointer;color:var(--fg-2);display:block}
        .mo-depot:hover{border-color:var(--accent)}
        .mo-grille{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:16px;align-items:start}
        .mo-table{width:100%;border-collapse:collapse}
        .mo-table th{text-align:left;font-size:12px;font-weight:500;color:var(--fg-3);padding:8px 6px;border-bottom:1px solid var(--line)}
        .mo-table td{padding:8px 6px;border-bottom:1px solid var(--line-2);vertical-align:middle}
        .mo-champ{font:inherit;font-size:13px;padding:7px 9px;border:1px solid var(--line);border-radius:6px;background:var(--surface);color:var(--fg);box-sizing:border-box;width:100%}
        .mo-pastille{width:16px;height:16px;border-radius:50%;border:1px solid rgba(0,0,0,.15);flex-shrink:0;display:inline-block}
        .mo-btn{font:inherit;font-size:13.5px;padding:10px 14px;border-radius:8px;border:none;background:var(--accent);color:var(--accent-fg);font-weight:600;cursor:pointer}
        .mo-btn:disabled{opacity:.55;cursor:default}
        .mo-tarif{display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--line-2)}
        .mo-tarif:last-child{border-bottom:none}
        @media (max-width:1000px){.mo-grille{grid-template-columns:1fr}}
      `}</style>

      <div>
        <Link href="/dashboard/settings" className="mo-petit" style={{ textDecoration: 'none' }}>← Réglages</Link>
        <h1 className="mo-titre">Importer mes motifs Doctolib</h1>
        <p className="mo-petit" style={{ margin: '6px 0 0', maxWidth: 760, fontSize: 13.5 }}>Dans Doctolib, ouvre Paramètres, Gestion des rendez-vous, Motifs de consultation, et fais une capture de la liste avec ses pastilles de couleur. Si tes motifs ne tiennent pas sur un écran, fais plusieurs captures et importe les l'une après l'autre.</p>
      </div>

      <section className="mo-carte">
        {cabinets.length > 1 && (
          <div className="mo-seg" role="group" aria-label="Cabinet">
            {cabinets.map(c => <button key={c.id} aria-pressed={cabinetId === c.id} onClick={() => { setCabinetId(c.id); setLignes([]) }}>{c.nom}</button>)}
          </div>
        )}
        <label className="mo-depot">
          <input type="file" accept="image/*" style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; if (f) lire(f); e.target.value = '' }} />
          {analyse ? 'Lecture en cours, une dizaine de secondes…' : <>Clique pour choisir ta capture, ou colle la ici avec <b>Cmd + V</b></>}
        </label>
        {etat && <p style={{ margin: 0 }} aria-live="polite">{etat}</p>}
      </section>

      <div className="mo-grille">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
          {lignes.length > 0 && (
            <section className="mo-carte">
              <table className="mo-table">
                <thead><tr><th>Motif Doctolib</th><th>Couleur</th><th>Dans PODian</th><th style={{ width: 90 }}>Prix</th></tr></thead>
                <tbody>
                  {lignes.map((l, i) => (
                    <tr key={i} style={{ opacity: l.action === 'ignorer' ? 0.5 : 1 }}>
                      <td><b>{l.motif}</b><div className="mo-petit">{l.duree}</div></td>
                      <td>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className="mo-pastille" style={{ background: l.hex || '#ccc' }} />
                          <input className="mo-champ" style={{ width: 130 }} value={l.couleur} onChange={e => maj(i, { couleur: e.target.value })} aria-label="Nom de la couleur" />
                        </span>
                      </td>
                      <td>
                        <select className="mo-champ" value={l.action} onChange={e => maj(i, { action: e.target.value })} aria-label="Acte correspondant">
                          {(cabinet?.tarifs || []).map((t: any) => <option key={t.id} value={t.designation}>{t.designation}</option>)}
                          <option value="nouveau">Créer un nouvel acte</option>
                          <option value="ignorer">Ignorer ce motif</option>
                        </select>
                        {l.action === 'nouveau' && <input className="mo-champ" style={{ marginTop: 6 }} value={l.designation} onChange={e => maj(i, { designation: e.target.value })} aria-label="Nom du nouvel acte" />}
                      </td>
                      <td>{l.action === 'nouveau' ? <input className="mo-champ" inputMode="decimal" placeholder="€" value={l.prix} onChange={e => maj(i, { prix: e.target.value })} aria-label="Prix du nouvel acte" /> : <span className="mo-petit">{(cabinet?.tarifs || []).find((t: any) => t.designation === l.action)?.prix ?? ''} €</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                {cabinets.length > 1 && (
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                    <input type="checkbox" checked={tous} onChange={e => setTous(e.target.checked)} style={{ width: 17, height: 17, accentColor: 'var(--accent)' }} />
                    Reporter les couleurs sur les actes du même nom dans l'autre cabinet
                  </label>
                )}
                <button className="mo-btn" disabled={application} onClick={appliquer}>{application ? 'Enregistrement…' : 'Appliquer'}</button>
              </div>
            </section>
          )}
          {apercu && <section className="mo-carte"><span className="mo-petit">Capture importée</span><img src={apercu} alt="Capture des motifs Doctolib" style={{ width: '100%', borderRadius: 8, border: '1px solid var(--line)' }} /></section>}
        </div>

        <aside className="mo-carte">
          <b>Tarifs actuels, {cabinet?.nom || ''}</b>
          {(cabinet?.tarifs || []).map((t: any) => (
            <div key={t.id} className="mo-tarif">
              <span className="mo-pastille" style={{ background: (String(t.couleur_doctolib || '').match(/#[0-9a-f]{6}/i) || [])[0] || 'transparent', borderStyle: t.couleur_doctolib ? 'solid' : 'dashed' }} />
              <span style={{ flex: 1 }}>{t.designation}</span>
              <span className="mo-petit">{t.couleur_doctolib ? String(t.couleur_doctolib).replace(/\s*\(#[0-9a-f]{6}\)/i, '') : 'sans couleur'}</span>
            </div>
          ))}
        </aside>
      </div>
    </div>
  )
}
