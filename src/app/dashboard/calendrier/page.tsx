'use client'
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import { BandeSemaine, Chevron, Feuille, Puces, Segments, jourLong, useMobile } from '@/components/mobile'

const iso = (d: Date) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
const versDate = (s: string) => new Date(s + 'T12:00:00')
const ajout = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
const debutSemaine = (d: Date) => { const x = new Date(d); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x }
const norm = (s: any) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const eur = (n: any) => (Number(n) || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
const eurRond = (n: any) => (Number(n) || 0).toLocaleString('fr-FR', { maximumFractionDigits: 0 }) + ' €'
const minutes = (h: string) => { const [a, b] = h.split(':').map(Number); return a * 60 + b }
const HEURE = 58
const JOURS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']
const heureDe = (f: any) => { const m = String(f.cle_import || f.numero || '').match(/^DOC-\d{8}-(\d{2})(\d{2})/); return m ? m[1] + ':' + m[2] : null }
const couleurParDefaut = (acte: string) => {
  const a = norm(acte)
  if (a.includes('semelle')) return '#7a5bd6'
  if (a.includes('bilan') || a.includes('examen')) return '#3b6fd6'
  if (a.includes('orthonyx') || a.includes('ongle')) return '#e0703a'
  if (a.includes('pod') || a.includes('diabet')) return '#1f9fb4'
  if (a.includes('verrue')) return '#d4a017'
  if (a.includes('domicile')) return '#c06aa8'
  if (a.includes('soin')) return '#3f9d6b'
  return '#8a8fa8'
}
const teinte = (hex: string, a: number) => {
  const h = hex.replace('#', '')
  const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16)
  return `rgba(${r},${g},${b},${a})`
}

function disposer(evs: any[]) {
  const tri = evs.filter(e => e.heure).map(e => ({ ...e, debut: minutes(e.heure), fin: minutes(e.heure) + e.duree })).sort((a, b) => a.debut - b.debut)
  const res: any[] = []
  let groupe: any[] = [], finGroupe = -1
  const vider = () => {
    const pistes: number[] = []
    groupe.forEach(e => {
      let l = pistes.findIndex(f => f <= e.debut)
      if (l < 0) { l = pistes.length; pistes.push(e.fin) } else pistes[l] = e.fin
      e.piste = l
    })
    groupe.forEach(e => { e.pistes = pistes.length })
    res.push(...groupe); groupe = []
  }
  for (const e of tri) {
    if (groupe.length && e.debut >= finGroupe) { vider(); finGroupe = -1 }
    groupe.push(e); finGroupe = Math.max(finGroupe, e.fin)
  }
  if (groupe.length) vider()
  return res
}

export default function Agenda() {
  const router = useRouter()
  const mobile = useMobile()
  const [uid, setUid] = useState('')
  const [praticien, setPraticien] = useState<any>(null)
  const [cabinets, setCabinets] = useState<any[]>([])
  const [vue, setVue] = useState<'jour' | 'semaine' | 'mois'>('semaine')
  const [ref, setRef] = useState(iso(new Date()))
  const [filtre, setFiltre] = useState('tous')
  const [evenements, setEvenements] = useState<any[]>([])
  const [selJour, setSelJour] = useState(iso(new Date()))
  const [selEv, setSelEv] = useState<any>(null)
  const [pret, setPret] = useState(false)
  const [etat, setEtat] = useState('')
  const [occupe, setOccupe] = useState(false)
  const [maintenant, setMaintenant] = useState(new Date())

  useEffect(() => {
    const t = setInterval(() => setMaintenant(new Date()), 60000)
    ;(async () => {
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { router.push('/auth/login'); return }
      setUid(session.user.id)
      const [{ data: cabs }, { data: prat }] = await Promise.all([
        supabase.from('cabinets').select('id, nom, tarifs(designation, couleur_doctolib, ordre)').eq('praticien_id', session.user.id).order('created_at'),
        supabase.from('praticiens').select('*, cabinets(id, nom, adresse, telephone)').eq('id', session.user.id).single(),
      ])
      setCabinets(cabs || []); setPraticien(prat)
    })()
    return () => clearInterval(t)
  }, [])

  const refD = versDate(ref)
  const [debut, fin] = useMemo(() => {
    if (vue === 'jour') return [ref, ref]
    if (vue === 'semaine') { const d = debutSemaine(refD); return [iso(d), iso(ajout(d, 6))] }
    const premier = new Date(refD.getFullYear(), refD.getMonth(), 1, 12)
    const dernier = new Date(refD.getFullYear(), refD.getMonth() + 1, 0, 12)
    return [iso(debutSemaine(premier)), iso(ajout(debutSemaine(dernier), 6))]
  }, [vue, ref])

  const couleurs = useMemo(() => {
    const m = new Map<string, string>()
    cabinets.forEach(c => (c.tarifs || []).forEach((t: any) => {
      const hex = (String(t.couleur_doctolib || '').match(/#[0-9a-f]{6}/i) || [])[0]
      if (hex) { m.set(norm(c.nom) + '|' + norm(t.designation), hex); if (!m.has('|' + norm(t.designation))) m.set('|' + norm(t.designation), hex) }
    }))
    return m
  }, [cabinets])

  const charger = async () => {
    if (!uid) return
    const supabase = createClient()
    const [fac, rdv] = await Promise.all([
      supabase.from('factures').select('id, numero, cle_import, date_facture, patient_id, patient_nom, actes, total, cabinet, statut, mode_paiement').eq('praticien_id', uid).gte('date_facture', debut).lte('date_facture', fin).range(0, 2999),
      supabase.from('rendez_vous').select('id, patient_id, date_heure, duree, type, notes').eq('praticien_id', uid).gte('date_heure', debut + 'T00:00:00').lte('date_heure', fin + 'T23:59:59'),
    ])
    const ids = Array.from(new Set((rdv.data || []).map((r: any) => r.patient_id).filter(Boolean)))
    const noms = new Map<string, string>()
    if (ids.length) {
      const { data: pts } = await supabase.from('patients').select('id, nom, prenom').in('id', ids)
      ;(pts || []).forEach((p: any) => noms.set(p.id, p.nom + ' ' + p.prenom))
    }
    const evs: any[] = []
    ;(fac.data || []).filter((f: any) => f.statut !== 'annulee').forEach((f: any) => {
      const acte = (f.actes || []).map((a: any) => a.designation).filter(Boolean).join(', ')
      const c = couleurs.get(norm(f.cabinet) + '|' + norm(f.actes?.[0]?.designation)) || couleurs.get('|' + norm(f.actes?.[0]?.designation)) || couleurParDefaut(acte)
      evs.push({ cle: 'f' + f.id, id: f.id, source: 'recette', date: f.date_facture, heure: heureDe(f), duree: /bilan|examen/i.test(acte) ? 45 : 30, patient_id: f.patient_id, nom: f.patient_nom || 'Patient', acte, couleur: c, montant: Number(f.total || 0), facturee: String(f.numero).startsWith('FAC-'), numero: f.numero, cabinet: f.cabinet, mode: f.mode_paiement })
    })
    ;(rdv.data || []).forEach((r: any) => {
      const d = new Date(r.date_heure)
      evs.push({ cle: 'r' + r.id, id: r.id, source: 'rdv', date: iso(d), heure: String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'), duree: Number(r.duree) || 30, patient_id: r.patient_id, nom: noms.get(r.patient_id) || 'Rendez-vous', acte: r.type || 'Rendez-vous', couleur: couleurParDefaut(r.type || ''), montant: null, facturee: false, cabinet: null, notes: r.notes })
    })
    setEvenements(evs); setPret(true)
    setSelEv((s: any) => (s ? evs.find(e => e.cle === s.cle) || null : null))
  }
  useEffect(() => { charger() }, [uid, debut, fin, couleurs])

  const visibles = evenements.filter(e => filtre === 'tous' || !e.cabinet || norm(e.cabinet) === norm(filtre))
  const parJour = useMemo(() => {
    const m = new Map<string, any[]>()
    visibles.forEach(e => { if (!m.has(e.date)) m.set(e.date, []); m.get(e.date)!.push(e) })
    m.forEach(l => l.sort((a, b) => String(a.heure || '99').localeCompare(String(b.heure || '99'))))
    return m
  }, [visibles])

  const jours = vue === 'jour' ? [ref] : (() => {
    const d0 = debutSemaine(refD)
    const l = [0, 1, 2, 3, 4, 5].map(i => iso(ajout(d0, i)))
    const dim = iso(ajout(d0, 6))
    if ((parJour.get(dim) || []).length) l.push(dim)
    return l
  })()
  const dansGrille = jours.flatMap(j => parJour.get(j) || []).filter(e => e.heure)
  const hMin = Math.min(8, ...dansGrille.map(e => Math.floor(minutes(e.heure) / 60)))
  const hMax = Math.max(19, ...dansGrille.map(e => Math.ceil((minutes(e.heure) + e.duree) / 60)))
  const heures = Array.from({ length: hMax - hMin }, (_, i) => hMin + i)
  const aujourdhui = iso(maintenant)

  const deplacer = (sens: number) => {
    if (vue === 'jour') setRef(iso(ajout(refD, sens)))
    else if (vue === 'semaine') setRef(iso(ajout(refD, 7 * sens)))
    else setRef(iso(new Date(refD.getFullYear(), refD.getMonth() + sens, 1, 12)))
    setSelEv(null)
  }
  const titre = (() => {
    if (vue === 'jour') return refD.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    if (vue === 'mois') return refD.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })
    const a = versDate(jours[0]), b = versDate(jours[jours.length - 1])
    return a.getMonth() === b.getMonth()
      ? a.getDate() + ' au ' + b.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
      : a.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' au ' + b.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
  })()

  const ouvrirJour = (j: string) => { setRef(j); setSelJour(j); setVue('jour'); setSelEv(null) }

  const telechargerFacture = async (ev: any) => {
    const supabase = createClient()
    const { data: f } = await supabase.from('factures').select('*').eq('id', ev.id).single()
    if (!f) return
    let patient: any = null
    if (f.patient_id) { const { data } = await supabase.from('patients').select('*').eq('id', f.patient_id).single(); patient = data }
    if (!patient) { const { patientDepuisNom } = await import('@/lib/factures'); patient = patientDepuisNom(f.patient_nom || '') }
    const { genererPDFFacture } = await import('@/lib/pdf-facture')
    genererPDFFacture(f, patient, praticien).save('Facture_' + f.numero + '_' + (patient?.nom || '') + '.pdf')
  }
  const facturer = async (ev: any) => {
    if (!ev.montant) { alert("Cette recette est à 0 € : corrige d'abord son montant dans le Journal."); return }
    setOccupe(true)
    const supabase = createClient()
    const { prochainNumero } = await import('@/lib/factures')
    const numero = await prochainNumero(supabase, uid, ev.date.slice(0, 4))
    const { error } = await supabase.from('factures').update({ numero }).eq('id', ev.id)
    setOccupe(false)
    if (error) { setEtat('Erreur : ' + error.message); return }
    setEtat('Facture ' + numero + ' créée')
    await charger()
    await telechargerFacture(ev)
  }

  const evJour = parJour.get(selJour) || []
  const caJour = evJour.reduce((t, e) => t + (Number(e.montant) || 0), 0)
  const aFacturerJour = evJour.filter(e => e.source === 'recette' && !e.facturee).length
  const legende = useMemo(() => {
    const vus = new Map<string, string>()
    visibles.forEach(e => { const k = (e.acte || '').split(',')[0].trim(); if (k && !vus.has(k)) vus.set(k, e.couleur) })
    return Array.from(vus.entries()).slice(0, 10)
  }, [visibles])

  const bloc = (e: any) => {
    const haut = (e.debut - hMin * 60) / 60 * HEURE
    const hauteur = Math.max(e.duree / 60 * HEURE - 2, 24)
    const largeur = 100 / (e.pistes || 1)
    const actif = selEv?.cle === e.cle
    return (
      <button key={e.cle} className="ag-ev" onClick={() => { setSelEv(e); setSelJour(e.date) }}
        style={{ top: haut, height: hauteur, left: `calc(${largeur * (e.piste || 0)}% + 2px)`, width: `calc(${largeur}% - 4px)`, background: teinte(e.couleur, actif ? 0.32 : 0.16), borderLeftColor: e.couleur, boxShadow: actif ? '0 0 0 2px ' + e.couleur : 'none' }}
        aria-label={e.heure + ', ' + e.nom + ', ' + e.acte}>
        <span className="ag-ev-h">{e.heure}{e.source === 'recette' && !e.facturee ? <i title="À facturer" style={{ background: '#b45309' }} /> : null}</span>
        <span className="ag-ev-n">{e.nom}</span>
        {hauteur > 40 && <span className="ag-ev-a">{e.acte}</span>}
      </button>
    )
  }

  if (mobile) {
    const choisir = (j: string) => { setRef(j); setSelJour(j) }
    const passe = (e: any) => selJour < aujourdhui || (selJour === aujourdhui && !!e.heure && minutes(e.heure) + e.duree <= maintenant.getHours() * 60 + maintenant.getMinutes())
    const mn = maintenant.getHours() * 60 + maintenant.getMinutes()
    const prochain = selJour === aujourdhui ? evJour.findIndex(e => e.heure && minutes(e.heure) > mn) : -1
    const cases = vue === 'mois' ? Array.from({ length: Math.round((versDate(fin).getTime() - versDate(debut).getTime()) / 86400000) + 1 }, (_, i) => iso(ajout(versDate(debut), i))) : []
    return (
      <div className="m-page" style={{ gap: 14 }}>
        <Segments label="Vue" valeur={vue === 'mois' ? 'mois' : 'semaine'} onChange={v => { setVue(v); setRef(selJour) }} options={[['semaine', 'Jour'], ['mois', 'Mois']]} />
        {cabinets.length > 1 && <Puces label="Cabinet" valeur={filtre} onChange={setFiltre} options={[['tous', 'Tous les cabinets'], ...cabinets.map(c => [c.nom, c.nom] as [string, string])]} />}
        {etat && <p className="m-etat" aria-live="polite">{etat}</p>}

        {vue === 'mois' ? (
          <div className="m-bande">
            <div className="m-bande-tete">
              <b style={{ textTransform: 'capitalize' }}>{titre}</b>
              <button className="m-rond" aria-label="Mois précédent" onClick={() => deplacer(-1)}><Chevron sens="gauche" /></button>
              <button className="m-rond" aria-label="Mois suivant" onClick={() => deplacer(1)}><Chevron /></button>
            </div>
            <div className="m-calmois">
              {JOURS.map(j => <span key={j}>{j}</span>)}
              {cases.map(j => {
                const n = (parJour.get(j) || []).length
                return (
                  <button key={j} data-hors={versDate(j).getMonth() !== refD.getMonth()} data-auj={j === aujourdhui} onClick={() => { choisir(j); setVue('semaine') }}
                    aria-label={versDate(j).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) + ', ' + n + ' rendez-vous'}>
                    <b>{versDate(j).getDate()}</b><small>{n || ''}</small>
                  </button>
                )
              })}
            </div>
            <p className="m-doux" style={{ margin: '6px 0 0' }}>Le petit chiffre indique le nombre de rendez-vous.</p>
          </div>
        ) : (<>
          <BandeSemaine jour={selJour} onJour={choisir} nombre={j => (parJour.get(j) || []).length} />
          <section className="m-section">
            <header><h2>{jourLong(selJour)}</h2></header>
            {evJour.length > 0 && <span className="m-doux">{evJour.length} rendez-vous, {eurRond(caJour)}</span>}
            <div className="m-groupe">
              {!pret && <p className="m-vide" style={{ margin: 0 }}>Chargement…</p>}
              {pret && evJour.length === 0 && <p className="m-vide" style={{ margin: 0 }}>Aucun rendez-vous ce jour-là.</p>}
              {evJour.map((e, i) => (
                <div key={e.cle}>
                  {i === prochain && <div className="m-maintenant"><span>{String(maintenant.getHours()).padStart(2, '0')}:{String(maintenant.getMinutes()).padStart(2, '0')}</span></div>}
                  <button className="m-rang m-rdv" data-passe={passe(e)} data-suite={i > 0} onClick={() => setSelEv(e)}>
                    <span className="m-h">{e.heure || '·'}</span>
                    <span className="m-trait" style={{ background: e.couleur }} />
                    <span className="m-corps"><b>{e.nom}</b><small>{e.acte || 'Acte non précisé'}</small></span>
                    <span className="m-doux m-nb">{e.montant ? eurRond(e.montant) : ''}</span>
                  </button>
                </div>
              ))}
            </div>
          </section>
          {aFacturerJour > 0 && <Link className="m-second" href={'/dashboard/comptabilite/journal?jour=' + selJour}>Ouvrir ce jour dans le Journal</Link>}
        </>)}
        <Link className="m-texte" style={{ alignSelf: 'flex-start', margin: 0 }} href="/dashboard/comptabilite">Importer depuis Doctolib</Link>

        <Feuille ouvert={!!selEv} onFermer={() => setSelEv(null)} titre={selEv?.nom || ''}>
          {selEv && (<>
            <div className="m-groupe">
              <div className="m-rang"><span className="m-corps"><span>{versDate(selEv.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</span></span><b className="m-nb">{selEv.heure || ''}</b></div>
              <div className="m-rang"><i style={{ width: 12, height: 12, borderRadius: 4, background: selEv.couleur }} /><span className="m-corps"><span>{selEv.acte || 'Acte non précisé'}</span>{selEv.cabinet && <small>{selEv.cabinet}</small>}</span>{selEv.source === 'recette' && <b className="m-nb">{eur(selEv.montant)}</b>}</div>
              {selEv.notes && <p className="m-rang" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{selEv.notes}</p>}
            </div>
            {selEv.source === 'recette' && (selEv.facturee
              ? <button className="m-principal" onClick={() => telechargerFacture(selEv)}>Télécharger la facture {String(selEv.numero).replace(/^FAC-\d{4}-/, 'n° ')}</button>
              : <button className="m-principal" disabled={occupe} onClick={() => facturer(selEv)}>{occupe ? 'Création…' : 'Créer la facture'}</button>)}
            {selEv.patient_id ? (
              <div className="m-groupe">
                <Link className="m-rang" href={'/dashboard/patients/' + selEv.patient_id}><span className="m-corps"><span>Fiche patient</span></span><Chevron /></Link>
                <Link className="m-rang" href={'/dashboard/bilans/nouveau?patient=' + selEv.patient_id}><span className="m-corps"><span>Nouveau bilan</span></span><Chevron /></Link>
                <Link className="m-rang" href={'/dashboard/ordonnances/nouvelle?patient=' + selEv.patient_id}><span className="m-corps"><span>Attestation de présence</span></span><Chevron /></Link>
              </div>
            ) : <p className="m-etat">Ce rendez-vous n’est relié à aucune fiche patient. Ouvre le Journal pour le relier automatiquement.</p>}
          </>)}
        </Feuille>
      </div>
    )
  }

  return (
    <div className="ag">
      <style>{`
        .ag{padding:22px 28px 50px;max-width:1560px;margin:0 auto;font-family:Inter,sans-serif;color:var(--fg);display:flex;flex-direction:column;gap:14px;box-sizing:border-box;font-size:13.5px}
        .ag *:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
        .ag-tete{display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap}
        .ag-titre{font-family:var(--font-display);font-weight:400;font-size:30px;margin:0}
        .ag-barre{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
        .ag-btn{font:inherit;font-size:13.5px;padding:8px 12px;border-radius:8px;border:1px solid var(--line);background:var(--surface);color:var(--fg);cursor:pointer;text-decoration:none;white-space:nowrap}
        .ag-btn:hover{border-color:var(--accent)}
        .ag-btn-a{background:var(--accent);color:var(--accent-fg);border-color:var(--accent);font-weight:600}
        .ag-seg{display:flex;border:1px solid var(--line);border-radius:8px;overflow:hidden;background:var(--surface)}
        .ag-seg button{font:inherit;font-size:13px;padding:8px 12px;border:none;background:none;color:var(--fg-2);cursor:pointer;border-right:1px solid var(--line)}
        .ag-seg button:last-child{border-right:none}
        .ag-seg button[aria-pressed=true]{background:var(--dark);color:var(--on-dark)}
        .ag-periode{font-size:17px;font-weight:600;text-transform:capitalize;min-width:220px}
        .ag-grille{display:grid;grid-template-columns:minmax(0,1fr) 330px;gap:16px;align-items:start}
        .ag-carte{background:var(--surface);border:1px solid var(--line);border-radius:10px;overflow:hidden}
        .ag-entetes{display:grid;border-bottom:1px solid var(--line)}
        .ag-entete{padding:9px 8px;text-align:center;border-left:1px solid var(--line-2);cursor:pointer;background:none;border-top:none;border-right:none;border-bottom:none;font:inherit;color:var(--fg)}
        .ag-entete:first-child{border-left:none}
        .ag-entete small{display:block;font-size:11.5px;color:var(--fg-3);text-transform:uppercase;letter-spacing:.04em}
        .ag-entete b{font-size:18px;font-weight:600}
        .ag-entete[data-auj=true] b{color:var(--accent-fg);background:var(--accent);border-radius:6px;padding:0 6px}
        .ag-entete span{display:block;font-size:11.5px;color:var(--fg-3);margin-top:2px}
        .ag-corps{display:grid;position:relative}
        .ag-heures{position:relative}
        .ag-heures div{height:${HEURE}px;font-size:11px;color:var(--fg-3);text-align:right;padding-right:8px;transform:translateY(-6px)}
        .ag-col{position:relative;border-left:1px solid var(--line-2)}
        .ag-col[data-auj=true]{background:rgba(240,138,36,.04)}
        .ag-ligne{height:${HEURE}px;border-top:1px solid var(--line-2)}
        .ag-ligne:nth-child(odd){background:transparent}
        .ag-ev{position:absolute;border:none;border-left:3px solid;border-radius:6px;padding:4px 6px;text-align:left;cursor:pointer;overflow:hidden;font:inherit;color:var(--fg);display:flex;flex-direction:column;gap:1px}
        .ag-ev-h{font-size:11px;color:var(--fg-2);display:flex;align-items:center;gap:5px;font-variant-numeric:tabular-nums}
        .ag-ev-h i{width:6px;height:6px;border-radius:50%;display:inline-block}
        .ag-ev-n{font-size:12.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .ag-ev-a{font-size:11.5px;color:var(--fg-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .ag-maint{position:absolute;left:0;right:0;height:2px;background:var(--accent);z-index:2}
        .ag-maint::before{content:'';position:absolute;left:-4px;top:-3px;width:8px;height:8px;border-radius:50%;background:var(--accent)}
        .ag-sans{padding:5px 6px;border-left:1px solid var(--line-2);display:flex;flex-direction:column;gap:3px;min-height:8px}
        .ag-sans button{font:inherit;font-size:11.5px;text-align:left;border:none;border-left:3px solid;border-radius:5px;padding:3px 6px;cursor:pointer;color:var(--fg);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .ag-mois{display:grid;grid-template-columns:repeat(7,minmax(0,1fr))}
        .ag-mois-t{padding:8px;text-align:center;font-size:11.5px;color:var(--fg-3);text-transform:uppercase;letter-spacing:.04em;border-bottom:1px solid var(--line)}
        .ag-case{min-height:104px;border-top:1px solid var(--line-2);border-left:1px solid var(--line-2);padding:8px;text-align:left;font:inherit;background:none;border-right:none;border-bottom:none;cursor:pointer;color:var(--fg);display:flex;flex-direction:column;gap:5px}
        .ag-case:nth-child(7n+1){border-left:none}
        .ag-case:hover{background:var(--surface-2)}
        .ag-case[data-hors=true]{opacity:.4}
        .ag-case[data-auj=true] .ag-num{background:var(--accent);color:var(--accent-fg)}
        .ag-num{align-self:flex-start;font-weight:600;border-radius:6px;padding:0 6px}
        .ag-points{display:flex;flex-wrap:wrap;gap:3px}
        .ag-points i{width:7px;height:7px;border-radius:50%}
        .ag-cote{position:sticky;top:14px;display:flex;flex-direction:column;gap:14px}
        .ag-bloc{background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:14px 16px;display:flex;flex-direction:column;gap:10px}
        .ag-bloc h2{margin:0;font-size:14px;font-weight:600;text-transform:capitalize}
        .ag-chiffres{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
        .ag-chiffres div{background:var(--surface-2);border-radius:8px;padding:8px 10px}
        .ag-chiffres span{display:block;font-size:11.5px;color:var(--fg-3)}
        .ag-chiffres b{font-size:16px;font-weight:600;font-variant-numeric:tabular-nums}
        .ag-liste button{display:grid;grid-template-columns:44px 8px minmax(0,1fr) auto;gap:8px;align-items:center;width:100%;padding:7px 4px;border:none;border-bottom:1px solid var(--line-2);background:none;font:inherit;font-size:13px;color:var(--fg);cursor:pointer;text-align:left}
        .ag-liste button:hover{background:var(--surface-2)}
        .ag-liste button:last-child{border-bottom:none}
        .ag-liste i{width:8px;height:8px;border-radius:50%}
        .ag-action{font:inherit;font-size:13px;padding:8px 11px;border-radius:7px;border:1px solid var(--line);background:var(--surface);color:var(--fg);text-decoration:none;cursor:pointer;text-align:center}
        .ag-action:hover{border-color:var(--accent)}
        .ag-petit{font-size:12.5px;color:var(--fg-3)}
        .ag-legende{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12.5px;color:var(--fg-2)}
        .ag-legende span{display:flex;align-items:center;gap:6px}
        .ag-legende i{width:10px;height:10px;border-radius:3px}
        @media (max-width:1150px){.ag-grille{grid-template-columns:1fr}.ag-cote{position:static}}
        @media (max-width:640px){.ag{padding:14px 10px 90px}.ag-periode{min-width:0;font-size:15px}.ag-case{min-height:64px;padding:5px}}
      `}</style>

      <div className="ag-tete">
        <h1 className="ag-titre">Agenda</h1>
        <div className="ag-barre">
          {cabinets.length > 1 && (
            <div className="ag-seg" role="group" aria-label="Cabinet">
              <button aria-pressed={filtre === 'tous'} onClick={() => setFiltre('tous')}>Tous</button>
              {cabinets.map(c => <button key={c.id} aria-pressed={filtre === c.nom} onClick={() => setFiltre(c.nom)}>{c.nom}</button>)}
            </div>
          )}
          <Link href="/dashboard/comptabilite" className="ag-btn ag-btn-a">Importer depuis Doctolib</Link>
        </div>
      </div>

      <div className="ag-tete">
        <div className="ag-barre">
          <button className="ag-btn" onClick={() => { setRef(iso(new Date())); setSelJour(iso(new Date())); setSelEv(null) }}>Aujourd'hui</button>
          <button className="ag-btn" aria-label="Période précédente" onClick={() => deplacer(-1)}>‹</button>
          <button className="ag-btn" aria-label="Période suivante" onClick={() => deplacer(1)}>›</button>
          <span className="ag-periode">{titre}</span>
        </div>
        <div className="ag-seg" role="group" aria-label="Vue">
          {([['jour', 'Jour'], ['semaine', 'Semaine'], ['mois', 'Mois']] as const).map(([k, l]) => (
            <button key={k} aria-pressed={vue === k} onClick={() => { setVue(k); if (k === 'jour') setRef(selJour) }}>{l}</button>
          ))}
        </div>
      </div>
      {etat && <p className="ag-petit" style={{ margin: 0 }} aria-live="polite">{etat}</p>}

      <div className="ag-grille">
        <section className="ag-carte" aria-label="Calendrier">
          {vue === 'mois' ? (
            <div className="ag-mois">
              {JOURS.map(j => <div key={j} className="ag-mois-t">{j}</div>)}
              {Array.from({ length: Math.round((versDate(fin).getTime() - versDate(debut).getTime()) / 86400000) + 1 }, (_, i) => iso(ajout(versDate(debut), i))).map(j => {
                const l = parJour.get(j) || []
                const ca = l.reduce((t, e) => t + (Number(e.montant) || 0), 0)
                return (
                  <button key={j} className="ag-case" data-hors={versDate(j).getMonth() !== refD.getMonth()} data-auj={j === aujourdhui} onClick={() => ouvrirJour(j)}>
                    <span className="ag-num">{versDate(j).getDate()}</span>
                    {l.length > 0 && (<>
                      <span style={{ fontSize: 12.5 }}><b>{l.length}</b> rdv{ca ? ', ' + eurRond(ca) : ''}</span>
                      <span className="ag-points">{l.slice(0, 14).map(e => <i key={e.cle} style={{ background: e.couleur }} />)}</span>
                    </>)}
                  </button>
                )
              })}
            </div>
          ) : (<>
            <div className="ag-entetes" style={{ gridTemplateColumns: `52px repeat(${jours.length}, minmax(0,1fr))` }}>
              <div />
              {jours.map(j => {
                const l = parJour.get(j) || []
                const ca = l.reduce((t, e) => t + (Number(e.montant) || 0), 0)
                return (
                  <button key={j} className="ag-entete" data-auj={j === aujourdhui} onClick={() => vue === 'semaine' ? ouvrirJour(j) : setSelJour(j)}>
                    <small>{versDate(j).toLocaleDateString('fr-FR', { weekday: 'short' })}</small>
                    <b>{versDate(j).getDate()}</b>
                    <span>{l.length ? l.length + ' rdv' + (ca ? ', ' + eurRond(ca) : '') : '\u00a0'}</span>
                  </button>
                )
              })}
            </div>
            {jours.some(j => (parJour.get(j) || []).some(e => !e.heure)) && (
              <div className="ag-entetes" style={{ gridTemplateColumns: `52px repeat(${jours.length}, minmax(0,1fr))` }}>
                <div className="ag-petit" style={{ padding: '6px 6px', fontSize: 11 }}>Sans heure</div>
                {jours.map(j => (
                  <div key={j} className="ag-sans">
                    {(parJour.get(j) || []).filter(e => !e.heure).map(e => (
                      <button key={e.cle} style={{ background: teinte(e.couleur, 0.16), borderLeftColor: e.couleur }} onClick={() => { setSelEv(e); setSelJour(e.date) }}>{e.nom}</button>
                    ))}
                  </div>
                ))}
              </div>
            )}
            <div className="ag-corps" style={{ gridTemplateColumns: `52px repeat(${jours.length}, minmax(0,1fr))` }}>
              <div className="ag-heures">{heures.map(h => <div key={h}>{h}:00</div>)}</div>
              {jours.map(j => {
                const evs = disposer(parJour.get(j) || [])
                const mn = maintenant.getHours() * 60 + maintenant.getMinutes()
                return (
                  <div key={j} className="ag-col" data-auj={j === aujourdhui}>
                    {heures.map(h => <div key={h} className="ag-ligne" />)}
                    {j === aujourdhui && mn >= hMin * 60 && mn <= hMax * 60 && <div className="ag-maint" style={{ top: (mn - hMin * 60) / 60 * HEURE }} />}
                    {evs.map(bloc)}
                  </div>
                )
              })}
            </div>
            {pret && dansGrille.length === 0 && <p className="ag-petit" style={{ textAlign: 'center', padding: '6px 0 14px', margin: 0 }}>Aucun rendez-vous sur cette période. Importe ta journée depuis Doctolib pour la voir ici.</p>}
          </>)}
        </section>

        <aside className="ag-cote">
          {selEv ? (
            <section className="ag-bloc" aria-label="Rendez-vous">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="ag-petit">{versDate(selEv.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}{selEv.heure ? ', ' + selEv.heure : ''}</span>
                <button className="ag-btn" style={{ padding: '3px 8px' }} aria-label="Fermer" onClick={() => setSelEv(null)}>✕</button>
              </div>
              <div>
                <div style={{ fontSize: 18, fontWeight: 600 }}>{selEv.nom}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4, color: 'var(--fg-2)' }}><i style={{ width: 10, height: 10, borderRadius: 3, background: selEv.couleur, display: 'inline-block' }} />{selEv.acte || 'Acte non précisé'}</div>
              </div>
              {selEv.source === 'recette' && (
                <div className="ag-chiffres" style={{ gridTemplateColumns: '1fr 1fr' }}>
                  <div><span>Montant</span><b>{eur(selEv.montant)}</b></div>
                  <div><span>Statut</span><b style={{ fontSize: 13.5, color: selEv.facturee ? '#23633a' : '#b45309' }}>{selEv.facturee ? 'Facturé' : 'À facturer'}</b></div>
                </div>
              )}
              {selEv.notes && <p style={{ margin: 0, color: 'var(--fg-2)', whiteSpace: 'pre-wrap' }}>{selEv.notes}</p>}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {selEv.patient_id && <Link className="ag-action" href={'/dashboard/patients/' + selEv.patient_id}>Fiche patient</Link>}
                {selEv.source === 'recette' && (selEv.facturee
                  ? <button className="ag-action" onClick={() => telechargerFacture(selEv)}>Facture {String(selEv.numero).replace(/^FAC-\d{4}-/, 'n° ')}</button>
                  : <button className="ag-action" disabled={occupe} onClick={() => facturer(selEv)} style={{ background: 'var(--accent)', color: 'var(--accent-fg)', borderColor: 'var(--accent)', fontWeight: 600 }}>{occupe ? 'Création…' : 'Facturer'}</button>)}
                {selEv.patient_id && <Link className="ag-action" href={'/dashboard/ordonnances/nouvelle?patient=' + selEv.patient_id}>Attestation de présence</Link>}
                {selEv.patient_id && <Link className="ag-action" href={'/dashboard/bilans/nouveau?patient=' + selEv.patient_id}>Nouveau bilan</Link>}
              </div>
              {!selEv.patient_id && <p className="ag-petit" style={{ margin: 0 }}>Ce rendez-vous n'est pas encore relié à une fiche patient : ouvre le Journal pour le relier automatiquement.</p>}
            </section>
          ) : null}

          <section className="ag-bloc" aria-label="Journée">
            <h2>{versDate(selJour).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
            <div className="ag-chiffres">
              <div><span>Rendez-vous</span><b>{evJour.length}</b></div>
              <div><span>Chiffre</span><b>{eurRond(caJour)}</b></div>
              <div><span>À facturer</span><b style={{ color: aFacturerJour ? '#b45309' : undefined }}>{aFacturerJour}</b></div>
            </div>
            <div className="ag-liste">
              {evJour.length === 0 && <p className="ag-petit" style={{ margin: 0 }}>Aucun rendez-vous ce jour-là.</p>}
              {evJour.map(e => (
                <button key={e.cle} onClick={() => setSelEv(e)}>
                  <span className="ag-petit" style={{ fontVariantNumeric: 'tabular-nums' }}>{e.heure || '·'}</span>
                  <i style={{ background: e.couleur }} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.nom}</span>
                  <span className="ag-petit">{e.montant ? eurRond(e.montant) : ''}</span>
                </button>
              ))}
            </div>
            {aFacturerJour > 0 && <Link className="ag-action" href="/dashboard/comptabilite/journal">Préparer les factures du jour dans le Journal</Link>}
          </section>

          {legende.length > 0 && (
            <section className="ag-bloc">
              <span className="ag-petit">Couleurs des actes</span>
              <div className="ag-legende">{legende.map(([l, c]) => <span key={l}><i style={{ background: c }} />{l}</span>)}</div>
            </section>
          )}
        </aside>
      </div>
    </div>
  )
}
