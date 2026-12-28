'use client'
import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { BandeSemaine, Chevron, Feuille, Puces, jourLong, useMobile } from '@/components/mobile'

type Tarif = { designation: string; prix: number; ordre: number }
type Cabinet = { id: string; nom: string; retrocession: number | null; tarifs: Tarif[] }
type Acte = { designation: string; quantite: number; prix_unitaire: number }
type Facture = {
  id: string; numero: string; date_facture: string; patient_nom: string | null; mode_paiement: string | null
  total: number; cabinet: string | null; statut: string | null; source: string | null; actes: Acte[] | null; patient_id?: string | null; present?: boolean | null
}

const MOIS = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre']
const JOURS = ['dimanche','lundi','mardi','mercredi','jeudi','vendredi','samedi']
const JOURS_COURTS = ['Di','Lu','Ma','Me','Je','Ve','Sa']
const PAIEMENTS = ['Carte bancaire','Espèces','Chèque','Virement','Tiers payant']
const COLONNES = 'id, numero, cle_import, date_facture, patient_nom, mode_paiement, total, cabinet, statut, source, actes, patient_id, present, paiements, parent_id'

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const euros = (n: number) => n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
const eurosRonds = (n: number) => Math.round(n).toLocaleString('fr-FR') + ' €'
const heureDe = (f: any) => { if (f?.parent_id) return ''; const m = String(f?.cle_import || f?.numero || '').match(/^DOC-\d{8}-(\d{2})(\d{2})/); return m && m[1] + m[2] !== '0000' ? m[1] + ':' + m[2] : '' }
const parHeure = (l: any[]) => l.map((f, i) => ({ f, i })).sort((a, b) => (heureDe(a.f) || '99:99').localeCompare(heureDe(b.f) || '99:99') || a.i - b.i).map(x => x.f)

export default function JournalRecettes() {
  const mobile = useMobile()
  const [ficheId, setFicheId] = useState<string | null>(null)
  const aujourdhui = iso(new Date())
  const [jour, setJour] = useState(aujourdhui)
  useEffect(() => { const p = new URLSearchParams(window.location.search).get('jour'); if (p && /^\d{4}-\d{2}-\d{2}$/.test(p)) setJour(p) }, [])
  const [factures, setFactures] = useState<Facture[]>([])
  const [cabinets, setCabinets] = useState<Cabinet[]>([])
  const [partDefaut, setPartDefaut] = useState(100)
  const [filtre, setFiltre] = useState('tous')
  const [userId, setUserId] = useState('')
  const [loading, setLoading] = useState(true)
  const [etat, setEtat] = useState('')
  const [patientsListe, setPatientsListe] = useState<any[]>([])
  const [praticienComplet, setPraticienComplet] = useState<any>(null)

  const d = new Date(`${jour}T12:00:00`)
  const annee = d.getFullYear()
  const mois = d.getMonth()
  const cleMois = jour.slice(0, 7)
  const nbJours = new Date(annee, mois + 1, 0).getDate()

  useEffect(() => {
    (async () => {
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { window.location.href = '/auth/login'; return }
      setUserId(session.user.id)
      const [{ data: cabs }, { data: prat }] = await Promise.all([
        supabase.from('cabinets').select('id, nom, retrocession, tarifs(designation, prix, ordre)').eq('praticien_id', session.user.id).order('created_at'),
        supabase.from('praticiens').select('retrocession').eq('id', session.user.id).single(),
      ])
      setCabinets((cabs || []).map((c: any) => ({ ...c, tarifs: (c.tarifs || []).sort((a: Tarif, b: Tarif) => a.ordre - b.ordre) })))
      setPartDefaut(prat?.retrocession ?? 100)
      const [{ data: pts }, { data: prc }] = await Promise.all([
        supabase.from('patients').select('*').eq('praticien_id', session.user.id).range(0, 4999),
        supabase.from('praticiens').select('*, cabinets(id, nom, adresse, telephone)').eq('id', session.user.id).single(),
      ])
      setPatientsListe(pts || []); setPraticienComplet(prc)
      import('@/lib/factures').then(async ({ relierRecettes }) => {
        const res = await relierRecettes(supabase, session.user.id)
        if (!res.relies.length) return
        res.relies.forEach(([fid, pid]) => modifierLocal(fid, { patient_id: pid }))
        const { data: pts2 } = await supabase.from('patients').select('*').eq('praticien_id', session.user.id).range(0, 4999)
        setPatientsListe(pts2 || [])
        setEtat(res.relies.length + ' recette' + (res.relies.length > 1 ? 's reliées' : ' reliée') + ' aux fiches patients' + (res.crees ? ', dont ' + res.crees + ' nouvelle' + (res.crees > 1 ? 's fiches' : ' fiche') : ''))
      })
    })()
  }, [])

  useEffect(() => {
    (async () => {
      setLoading(true)
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return
      const fin = iso(new Date(annee, mois + 1, 0))
      const { data } = await supabase.from('factures').select(COLONNES).eq('praticien_id', session.user.id)
        .gte('date_facture', `${cleMois}-01`).lte('date_facture', fin).order('created_at')
      setFactures((data || []) as Facture[])
      setLoading(false)
    })()
  }, [cleMois])

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName)) return
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      const n = new Date(`${jour}T12:00:00`)
      n.setDate(n.getDate() + (e.key === 'ArrowRight' ? 1 : -1))
      setJour(iso(n))
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [jour])

  useEffect(() => {
    const reduit = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    document.getElementById(`jr-${jour}`)?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: reduit ? 'auto' : 'smooth' })
  }, [jour, loading])

  const dansFiltre = (f: Facture) => filtre === 'tous' || f.cabinet === filtre
  const cabinetDe = (f: Facture) => cabinets.find(c => c.nom === f.cabinet)
  const partDe = (f: Facture) => cabinetDe(f)?.retrocession ?? partDefaut

  const totauxJours = useMemo(() => {
    const t: Record<string, number> = {}
    for (const f of factures) {
      if (f.statut === 'annulee' || !(filtre === 'tous' || f.cabinet === filtre)) continue
      t[f.date_facture] = (t[f.date_facture] || 0) + Number(f.total || 0)
    }
    return t
  }, [factures, filtre])
  const maxJour = Math.max(1, ...Object.values(totauxJours))
  const totalMois = Object.values(totauxJours).reduce((a, b) => a + b, 0)
  const activesMois = factures.filter(f => f.statut !== 'annulee' && dansFiltre(f))
  const partMois = activesMois.reduce((s, f) => s + Number(f.total || 0) * partDe(f) / 100, 0)
  const joursTravailles = Object.values(totauxJours).filter(v => v > 0).length
  const moyenne = joursTravailles ? totalMois / joursTravailles : 0

  const lignesJour = factures.filter(f => f.date_facture === jour && dansFiltre(f))
  const actives = lignesJour.filter(f => f.statut !== 'annulee')
  const brut = actives.reduce((s, f) => s + Number(f.total || 0), 0)
  const part = actives.reduce((s, f) => s + Number(f.total || 0) * partDe(f) / 100, 0)
  const comptes: Record<string, number> = {}
  const paiementsJour: Record<string, number> = {}
  for (const f of actives) {
    if (!f.actes || f.actes.length === 0) comptes['Sans acte'] = (comptes['Sans acte'] || 0) + 1
    else for (const a of f.actes) comptes[a.designation] = (comptes[a.designation] || 0) + (a.quantite || 1)
    const m = f.mode_paiement || 'Non précisé'
    paiementsJour[m] = (paiementsJour[m] || 0) + Number(f.total || 0)
  }
  const nbActes = Object.values(comptes).reduce((a, b) => a + b, 0)

  const titre = `${JOURS[d.getDay()]} ${d.getDate()} ${MOIS[mois].toLowerCase()}`
  const titreJour = titre.charAt(0).toUpperCase() + titre.slice(1)

  const modifierLocal = (id: string, champs: Partial<Facture>) => setFactures(fs => fs.map(f => f.id === id ? { ...f, ...champs } : f))

  const enregistrer = async (id: string, champs: Partial<Facture>) => {
    modifierLocal(id, champs)
    setEtat('Enregistrement…')
    const { error } = await createClient().from('factures').update(champs).eq('id', id)
    if (error) { setEtat('Erreur : ' + error.message); return }
    setEtat('Enregistré')
    setTimeout(() => setEtat(''), 1500)
  }

  const changerActe = (f: Facture, designation: string) => {
    const prix = cabinetDe(f)?.tarifs.find(t => t.designation === designation)?.prix ?? Number(f.total || 0)
    enregistrer(f.id, { actes: designation ? [{ designation, quantite: 1, prix_unitaire: prix }] : [], total: prix })
  }

  const changerCabinet = (f: Facture, nom: string) => {
    const cab = cabinets.find(c => c.nom === nom)
    const designation = f.actes?.length === 1 ? f.actes[0].designation : null
    const t = designation ? cab?.tarifs.find(x => x.designation === designation) : undefined
    enregistrer(f.id, t
      ? { cabinet: nom || null, total: t.prix, actes: [{ designation: designation!, quantite: 1, prix_unitaire: t.prix }] }
      : { cabinet: nom || null })
  }

  const enregistrerMontant = (f: Facture) => {
    const total = Number(f.total || 0)
    enregistrer(f.id, f.actes?.length === 1 ? { total, actes: [{ ...f.actes[0], prix_unitaire: total }] } : { total })
  }

  const ajouter = async () => {
    const cab = filtre !== 'tous' ? cabinets.find(c => c.nom === filtre) : cabinets[0]
    const t = cab?.tarifs[0]
    const row = {
      praticien_id: userId,
      numero: `MAN-${jour.replace(/-/g, '')}-${Date.now().toString().slice(-6)}`,
      date_facture: jour,
      patient_nom: '',
      mode_paiement: 'Carte bancaire',
      total: t?.prix ?? 0,
      cabinet: cab?.nom ?? null,
      actes: t ? [{ designation: t.designation, quantite: 1, prix_unitaire: t.prix }] : [],
      statut: 'payee',
      source: 'manuel',
    }
    const { data, error } = await createClient().from('factures').insert(row).select(COLONNES).single()
    if (error) { setEtat('Erreur : ' + error.message); return }
    setFactures(fs => [...fs, data as Facture])
    if (mobile) setFicheId((data as Facture).id)
  }

  const supprimer = async (f: Facture) => {
    if (!confirm(`Supprimer définitivement la recette de ${f.patient_nom || f.numero} ?`)) return
    const { error } = await createClient().from('factures').delete().eq('id', f.id)
    if (error) { setEtat('Erreur : ' + error.message); return }
    setFactures(fs => fs.filter(x => x.id !== f.id))
  }

  const basculerPresence = async (f: any) => {
    const v = f.present === true ? null : true
    const racine = f.parent_id || f.id
    const ids = lignesJour.filter((x: any) => x.id === racine || x.parent_id === racine).map((x: any) => x.id)
    if (!ids.includes(f.id)) ids.push(f.id)
    ids.forEach((id: string) => modifierLocal(id, { present: v } as any))
    const { error } = await createClient().from('factures').update({ present: v }).in('id', ids)
    if (error) { ids.forEach((id: string) => modifierLocal(id, { present: f.present } as any)); setEtat('Erreur : ' + error.message) }
  }
  const fmtEur = (n: number) => (Number(n) || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
  const decompte = () => {
    const actives = lignesJour.filter((f: any) => f.statut !== 'annulee')
    const venus = actives.filter((f: any) => f.present)
    const somme = (l: any[]) => l.reduce((t: number, f: any) => t + (Number(f.total) || 0), 0)
    const modes: Record<string, number> = {}
    venus.forEach((f: any) => { const rep = Array.isArray(f.paiements) && f.paiements.length ? f.paiements : [{ mode: f.mode_paiement || 'Non précisé', montant: f.total }]; rep.forEach((x: any) => { modes[x.mode] = (modes[x.mode] || 0) + (Number(x.montant) || 0) }) })
    return { nb: venus.length, total: actives.length, valide: somme(venus), prevu: somme(actives), modes }
  }

  const [repartition, setRepartition] = useState<any>(null)
  const MODES_PAIEMENT = ['Carte bancaire', 'Espèces', 'Chèque', 'Virement', 'C2S', 'Tiers payant', 'Mutuelle']
  const groupeDe = (f: any) => { const racine = f.parent_id || f.id; return lignesJour.filter((x: any) => x.id === racine || x.parent_id === racine) }
  const regrouper = (l: any[]) => {
    const enfants = l.filter((x: any) => x.parent_id && l.some((y: any) => y.id === x.parent_id))
    const res: any[] = []
    l.forEach((x: any) => { if (enfants.includes(x)) return; res.push(x); enfants.filter((e: any) => e.parent_id === x.id).forEach((e: any) => res.push(e)) })
    return res
  }
  const pourPdf = (l: any) => {
    const enfants = lignesJour.filter((x: any) => x.parent_id === l.id && x.statut !== 'annulee')
    if (!enfants.length) return l
    const total = [l, ...enfants].reduce((t: number, x: any) => t + (Number(x.total) || 0), 0)
    const actes = Array.isArray(l.actes) && l.actes.length === 1 ? [{ ...l.actes[0], quantite: 1, prix_unitaire: total }] : l.actes
    const paiements = [l, ...enfants].map((x: any) => ({ mode: x.mode_paiement, montant: Number(x.total) || 0 }))
    return { ...l, total, actes, paiements, mode_paiement: Array.from(new Set(paiements.map(x => x.mode))).join(' + ') }
  }
  const ouvrirRepartition = (f: any) => {
    const g = groupeDe(f)
    const racine: any = g.find((x: any) => !x.parent_id) || f
    const lignes = [racine, ...g.filter((x: any) => x.parent_id)]
    const total = lignes.reduce((t: number, x: any) => t + (Number(x.total) || 0), 0)
    setRepartition({ f: { ...racine, total }, lignes: lignes.map((x: any) => ({ mode: x.mode_paiement && !String(x.mode_paiement).includes(' + ') ? x.mode_paiement : 'Carte bancaire', montant: String(x.total ?? '') })) })
  }
  const majRepartition = (i: number, champs: any) => setRepartition((r: any) => ({ ...r, lignes: r.lignes.map((l: any, j: number) => (j === i ? { ...l, ...champs } : l)) }))
  const resteRepartition = () => !repartition ? 0 : Math.round(((Number(repartition.f.total) || 0) - repartition.lignes.reduce((t: number, l: any) => t + (parseFloat(String(l.montant).replace(',', '.')) || 0), 0)) * 100) / 100
  const enregistrerRepartition = async () => {
    const r = repartition.f
    const lignes = repartition.lignes.map((l: any) => ({ mode: l.mode, montant: Math.round((parseFloat(String(l.montant).replace(',', '.')) || 0) * 100) / 100 })).filter((l: any, i: number) => i === 0 || l.montant > 0)
    const premier = lignes[0]
    const actes = Array.isArray(r.actes) && r.actes.length === 1 ? [{ ...r.actes[0], quantite: 1, prix_unitaire: premier.montant }] : r.actes
    const champs: any = { mode_paiement: premier.mode, total: premier.montant, actes, paiements: null }
    const supabase = createClient()
    const sup = await supabase.from('factures').delete().eq('parent_id', r.id)
    if (sup.error) { setEtat('Erreur : ' + sup.error.message); return }
    const maj = await supabase.from('factures').update(champs).eq('id', r.id)
    if (maj.error) { setEtat('Erreur : ' + maj.error.message); return }
    let enfants: any[] = []
    if (lignes.length > 1) {
      const ins = await supabase.from('factures').insert(lignes.slice(1).map((l: any, k: number) => ({
        praticien_id: userId, patient_id: r.patient_id || null, patient_nom: r.patient_nom,
        numero: 'REP-' + String(r.id).slice(0, 8) + '-' + (k + 2) + '-' + Date.now().toString(36),
        date_facture: r.date_facture, actes: [{ designation: 'Part ' + l.mode, quantite: 1, prix_unitaire: l.montant }],
        mode_paiement: l.mode, total: l.montant, cabinet: r.cabinet, statut: r.statut || 'payee', source: 'repartition', present: r.present ?? null, parent_id: r.id,
      }))).select('*')
      if (ins.error) { setEtat('Erreur : ' + ins.error.message); return }
      enfants = ins.data || []
    }
    modifierLocal(r.id, champs)
    setFactures((xs: any[]) => [...xs.filter((x: any) => x.parent_id !== r.id).map((x: any) => (x.id === r.id ? { ...x, ...champs } : x)), ...enfants])
    setRepartition(null)
    setEtat(lignes.length > 1 ? 'Paiement de ' + (r.patient_nom || 'ce patient') + ' réparti sur ' + lignes.length + ' lignes' : 'Paiement de ' + (r.patient_nom || 'ce patient') + ' sur une seule ligne')
  }


  const toutValider = async () => {
    const ids = lignesJour.filter((f: any) => f.statut !== 'annulee' && f.present !== true).map((f: any) => f.id)
    if (!ids.length) return
    ids.forEach((id: string) => modifierLocal(id, { present: true } as any))
    const { error } = await createClient().from('factures').update({ present: true }).in('id', ids)
    setEtat(error ? 'Erreur : ' + error.message : ids.length + (ids.length > 1 ? ' présences validées' : ' présence validée'))
  }

  const facturer = async (liste: Facture[]) => {
    const aFaire = Array.from(new Map(liste.map((f: any) => { const r = f.parent_id ? (lignesJour.find((x: any) => x.id === f.parent_id) || f) : f; return [r.id, r] })).values()).filter((f: any) => f.statut !== 'annulee')
    if (!aFaire.length) return
    setEtat('Préparation des factures…')
    const supabase = createClient()
    const { prochainNumero, trouverPatient, patientDepuisNom } = await import('@/lib/factures')
    const { genererPDFFacture } = await import('@/lib/pdf-facture')
    let doc: any = null
    let premier: any = null
    for (const f of aFaire) {
      let ligne: any = f
      const patient = (ligne.patient_id && patientsListe.find(p => p.id === ligne.patient_id)) || trouverPatient(patientsListe, ligne.patient_nom || '') || patientDepuisNom(ligne.patient_nom || '')
      if (!String(ligne.numero).startsWith('FAC-')) {
        const numero = await prochainNumero(supabase, userId, ligne.date_facture.slice(0, 4))
        const champs: any = { numero }
        if (patient && patient.id) champs.patient_id = patient.id
        const { error } = await supabase.from('factures').update(champs).eq('id', ligne.id)
        if (error) { setEtat('Erreur : ' + error.message); return }
        ligne = { ...ligne, ...champs }
        modifierLocal(ligne.id, champs)
      }
      if (!premier) premier = { ligne, patient }
      doc = genererPDFFacture(pourPdf(ligne), patient, praticienComplet, doc || undefined)
    }
    doc.save(aFaire.length === 1 ? 'Facture_' + premier.ligne.numero + '_' + (premier.patient.nom || '') + '.pdf' : 'Factures_' + jour + '.pdf')
    setEtat(aFaire.length + ' facture' + (aFaire.length > 1 ? 's prêtes' : ' prête'))
  }

  const changerMois = (delta: number) => setJour(iso(new Date(annee, mois + delta, 1)))

  const dialogueRepartition = repartition && (
              <div role="dialog" aria-modal="true" aria-label="Répartir le paiement" onClick={() => setRepartition(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(20,22,40,.45)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
                <div onClick={e => e.stopPropagation()} style={{ background: 'var(--surface)', color: 'var(--fg)', borderRadius: 12, padding: 22, width: 460, maxWidth: '100%', display: 'flex', flexDirection: 'column', gap: 12, textAlign: 'left', fontSize: 14, fontWeight: 400 }}>
                  <b style={{ fontSize: 17 }}>Répartir le paiement</b>
                  <span style={{ color: 'var(--fg-3)', fontSize: 13 }}>{repartition.f.patient_nom}, total {fmtEur(repartition.f.total)}</span>
                  {repartition.lignes.map((l: any, i: number) => (
                    <div key={i} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 110px 34px', gap: 8 }}>
                      <select value={l.mode} onChange={e => majRepartition(i, { mode: e.target.value })} aria-label="Moyen de paiement" style={{ font: 'inherit', padding: '8px 10px', border: '1px solid var(--line)', borderRadius: 8, background: 'var(--surface)', color: 'var(--fg)' }}>
                        {Array.from(new Set([...MODES_PAIEMENT, l.mode])).map(m => <option key={m} value={m}>{m}</option>)}
                      </select>
                      <input inputMode="decimal" value={l.montant} onChange={e => majRepartition(i, { montant: e.target.value })} aria-label="Montant" style={{ font: 'inherit', padding: '8px 10px', border: '1px solid var(--line)', borderRadius: 8, textAlign: 'right', background: 'var(--surface)', color: 'var(--fg)' }} />
                      <button type="button" aria-label="Retirer" disabled={repartition.lignes.length === 1} onClick={() => setRepartition((r: any) => ({ ...r, lignes: r.lignes.filter((_: any, j: number) => j !== i) }))} style={{ border: '1px solid var(--line)', borderRadius: 8, background: 'var(--surface)', cursor: 'pointer', color: 'var(--fg-2)' }}>✕</button>
                    </div>
                  ))}
                  <button type="button" onClick={() => setRepartition((r: any) => ({ ...r, lignes: [...r.lignes, { mode: r.lignes.some((x: any) => x.mode === 'C2S') ? 'Carte bancaire' : 'C2S', montant: String(Math.max(0, resteRepartition())) }] }))} style={{ alignSelf: 'flex-start', font: 'inherit', fontSize: 13.5, padding: '7px 11px', border: '1px dashed var(--line)', borderRadius: 8, background: 'none', cursor: 'pointer', color: 'var(--fg-2)' }}>+ Ajouter un moyen de paiement</button>
                  <span style={{ fontSize: 13, fontWeight: 600, color: Math.abs(resteRepartition()) < 0.01 ? '#23633a' : '#b45309' }}>{Math.abs(resteRepartition()) < 0.01 ? 'Le total est entièrement réparti' : (resteRepartition() > 0 ? 'Reste à répartir : ' : 'Dépassement de ') + fmtEur(Math.abs(resteRepartition()))}</span>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                    <button type="button" onClick={() => setRepartition(null)} style={{ font: 'inherit', padding: '9px 14px', border: '1px solid var(--line)', borderRadius: 8, background: 'var(--surface)', cursor: 'pointer', color: 'var(--fg)' }}>Annuler</button>
                    <button type="button" disabled={Math.abs(resteRepartition()) >= 0.01} onClick={enregistrerRepartition} style={{ font: 'inherit', fontWeight: 600, padding: '9px 14px', border: 'none', borderRadius: 8, background: 'var(--dark)', color: 'var(--on-dark)', cursor: 'pointer', opacity: Math.abs(resteRepartition()) >= 0.01 ? 0.5 : 1 }}>Enregistrer</button>
                  </div>
                </div>
              </div>
            )

  if (mobile) {
    const dc = decompte()
    const lignes = regrouper(parHeure(lignesJour))
    const f: any = factures.find(x => x.id === ficheId)
    const rdvParJour: Record<string, number> = {}
    factures.forEach((x: any) => { if (x.statut !== 'annulee' && !x.parent_id && dansFiltre(x)) rdvParJour[x.date_facture] = (rdvParJour[x.date_facture] || 0) + 1 })
    const cab = f && cabinetDe(f)
    const designation = f?.actes?.[0]?.designation ?? ''
    const options: string[] = [...(cab?.tarifs.map((t: Tarif) => t.designation) ?? [])]
    if (designation && !options.includes(designation)) options.unshift(designation)
    const mode = f?.mode_paiement || ''
    const annulee = f?.statut === 'annulee'
    return (
      <div className="m-page" style={{ gap: 16 }}>
        <BandeSemaine jour={jour} onJour={setJour} nombre={j => rdvParJour[j] || 0} />
        {cabinets.length > 1 && <Puces label="Cabinet" valeur={filtre} onChange={setFiltre} options={[['tous', 'Tous les cabinets'], ...cabinets.map(c => [c.nom, c.nom] as [string, string])]} />}

        <section className="m-section">
          <header><h2>{jourLong(jour)}</h2></header>
          <div className="m-encaisse">
            <div><strong>{fmtEur(dc.valide)}</strong><span className="m-doux m-nb">sur {fmtEur(dc.prevu)}</span></div>
            <div className="m-piste"><i style={{ width: (dc.prevu ? Math.min(100, dc.valide / dc.prevu * 100) : 0) + '%' }} /></div>
            <span className="m-doux">{dc.total ? dc.nb + ' venu' + (dc.nb > 1 ? 's' : '') + ' sur ' + dc.total + ', ma part prévue ' + euros(part) : 'Rien à encaisser'}</span>
          </div>
          <p className="m-etat" aria-live="polite" style={{ minHeight: 19 }}>{etat}</p>
        </section>

        <section className="m-section" style={{ marginTop: -14 }}>
          <header><h2>Patients du jour</h2><button className="m-texte" onClick={ajouter} disabled={!userId}>Ajouter</button></header>
          <div className="m-groupe">
            {loading ? <p className="m-vide" style={{ margin: 0 }}>Chargement…</p> : lignes.length === 0 ? <p className="m-vide" style={{ margin: 0 }}>Aucune recette ce jour. Touche « Ajouter » pour en saisir une.</p> : lignes.map((x: any) => (
              <div key={x.id} className="m-prise" data-annulee={x.statut === 'annulee'}>
                <button className="m-coche" aria-pressed={!!x.present} disabled={x.statut === 'annulee'} aria-label={(x.present ? 'Présence validée, ' : 'Valider la présence de ') + (x.patient_nom || 'ce patient')} onClick={() => basculerPresence(x)}>
                  <i><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></i>
                </button>
                <button className="m-rang" onClick={() => setFicheId(x.id)}>
                  <span className="m-corps"><b>{x.patient_nom || 'Patient à préciser'}</b><small>{[heureDe(x), x.actes?.map((a: Acte) => a.designation).join(', ') || 'Acte à choisir', x.mode_paiement].filter(Boolean).join(', ')}</small></span>
                  <b className={'m-nb' + (Number(x.total) ? '' : ' m-ambre')}>{euros(Number(x.total || 0))}</b><Chevron />
                </button>
              </div>
            ))}
          </div>
          {lignes.length > 0 && (
            <div className="m-deux">
              <button className="m-principal" onClick={toutValider} disabled={!lignesJour.some((x: any) => x.statut !== 'annulee' && !x.present)}>Tout valider</button>
              <button className="m-second" onClick={() => facturer(lignesJour)}>Factures du jour</button>
            </div>
          )}
        </section>

        {Object.keys(paiementsJour).length > 0 && (
          <section className="m-section">
            <h2>Règlements du jour</h2>
            <div className="m-groupe">{Object.entries(paiementsJour).sort((a, b) => b[1] - a[1]).map(([m, v]) => <div key={m} className="m-rang"><span className="m-corps"><span>{m}</span></span><b className="m-nb">{euros(v)}</b></div>)}</div>
          </section>
        )}
        <section className="m-section">
          <h2>{MOIS[mois]} {annee}</h2>
          <div className="m-groupe">
            <div className="m-rang"><span className="m-corps"><span>Total</span></span><b className="m-nb">{eurosRonds(totalMois)}</b></div>
            <div className="m-rang"><span className="m-corps"><span>Ma part</span></span><b className="m-nb">{eurosRonds(partMois)}</b></div>
            <div className="m-rang"><span className="m-corps"><span>Moyenne par jour</span><small>{joursTravailles} jours travaillés</small></span><b className="m-nb">{eurosRonds(moyenne)}</b></div>
          </div>
        </section>

        <Feuille ouvert={!!f} onFermer={() => setFicheId(null)} titre={f?.patient_nom || 'Recette'}>
          {f && (<>
            <div className="m-groupe">
              <label className="m-ligne-champ"><span>Patient</span><input value={f.patient_nom ?? ''} placeholder="Nom et prénom" autoComplete="off" onChange={e => modifierLocal(f.id, { patient_nom: e.target.value })} onBlur={e => enregistrer(f.id, { patient_nom: e.target.value })} /></label>
              <label className="m-ligne-champ"><span>Cabinet</span><select value={f.cabinet ?? ''} onChange={e => changerCabinet(f, e.target.value)}><option value="">Non précisé</option>{cabinets.map(c => <option key={c.id} value={c.nom}>{c.nom}</option>)}</select></label>
              {(f.actes?.length ?? 0) <= 1
                ? <label className="m-ligne-champ"><span>Acte</span><select value={designation} onChange={e => changerActe(f, e.target.value)}><option value="">Choisir un acte</option>{options.map(o => <option key={o} value={o}>{o}</option>)}</select></label>
                : <div className="m-ligne-champ"><span>Actes</span><span className="m-doux" style={{ marginLeft: 'auto', textAlign: 'right' }}>{f.actes.map((a: Acte) => a.designation).join(', ')}</span></div>}
              <label className="m-ligne-champ"><span>Paiement</span><select value={mode} onChange={e => enregistrer(f.id, { mode_paiement: e.target.value })}>{!mode && <option value="">Non précisé</option>}{(!mode || PAIEMENTS.includes(mode) ? PAIEMENTS : [mode, ...PAIEMENTS]).map(m => <option key={m} value={m}>{m}</option>)}</select></label>
              <label className="m-ligne-champ"><span>Montant en euros</span><input type="number" inputMode="decimal" step="0.01" value={f.total ?? 0} onFocus={e => e.target.select()} onChange={e => modifierLocal(f.id, { total: parseFloat(e.target.value) || 0 })} onBlur={() => enregistrerMontant(f)} /></label>
            </div>
            <button className="m-principal" disabled={annulee} onClick={() => facturer([f])}>{String(f.numero).startsWith('FAC-') ? 'Télécharger la facture' : 'Créer la facture'}</button>
            <div className="m-groupe">
              {f.patient_id && <a className="m-rang" href={'/dashboard/patients/' + f.patient_id}><span className="m-corps"><span>Fiche patient</span></span><Chevron /></a>}
              <button className="m-rang" disabled={annulee} onClick={() => { setFicheId(null); ouvrirRepartition(f) }}><span className="m-corps"><span>Répartir le paiement</span><small>C2S, tiers payant, carte…</small></span><Chevron /></button>
              <button className="m-rang" onClick={() => enregistrer(f.id, { statut: annulee ? 'payee' : 'annulee' })}>{annulee ? 'Rétablir la recette' : 'Annuler la recette'}</button>
              <button className="m-rang m-danger" onClick={() => supprimer(f)}>Supprimer la recette</button>
            </div>
          </>)}
        </Feuille>
        {dialogueRepartition}
      </div>
    )
  }

  return (
    <div className="jr">
      <style>{`
        .jr{--ink:var(--dark);--sable:var(--accent);--lin:var(--bg);--grege:var(--line);--taupe:var(--fg-3);--brun:var(--fg-2);--ambre:#b45309;
          padding:36px 40px 48px;width:100%;max-width:1320px;margin:0 auto;font-family:Inter,sans-serif;color:var(--ink)}
        .jr *:focus-visible{outline:2px solid var(--sable);outline-offset:2px}
        .jr-tete{display:flex;justify-content:space-between;align-items:flex-end;gap:20px;flex-wrap:wrap;margin-bottom:28px}
        .jr-titre{font-family:'Playfair Display',serif;font-size:32px;font-weight:400;margin:0;letter-spacing:-.01em}
        .jr-sous{font-size:13px;color:var(--taupe);margin-top:6px}
        .jr-sous a{color:var(--brun);text-decoration:none;border-bottom:1px solid var(--grege)}
        .jr-controles{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
        .jr-mois{display:flex;align-items:center;background:#fff;border:1px solid var(--grege);border-radius:8px;padding:3px}
        .jr-mois button{border:none;background:none;width:32px;height:32px;border-radius:9px;cursor:pointer;color:var(--brun);font-size:17px}
        .jr-mois button:hover{background:var(--lin)}
        .jr-mois span{font-size:14px;min-width:130px;text-align:center}
        .jr-segment{display:flex;background:var(--lin);border:1px solid var(--grege);border-radius:8px;padding:3px}
        .jr-segment button{border:none;background:none;padding:8px 14px;border-radius:9px;font-size:13px;color:var(--brun);cursor:pointer;font-family:inherit}
        .jr-segment button[aria-pressed=true]{background:#fff;color:var(--ink);box-shadow:0 1px 2px rgba(26,20,16,.08)}
        .jr-lien{border:1px solid var(--grege);background:#fff;border-radius:8px;padding:9px 14px;font-family:inherit;font-size:13px;color:var(--brun);cursor:pointer}
        .jr-lien:hover{border-color:var(--sable)}

        .jr-ruban{display:grid;grid-template-columns:repeat(var(--nb),minmax(40px,1fr));gap:5px;overflow-x:auto;padding:2px 2px 8px;margin-bottom:28px}
        .jr-jour{position:relative;overflow:hidden;border:1px solid var(--grege);background:#fff;border-radius:8px;height:104px;padding:10px 2px 8px;
          display:flex;flex-direction:column;align-items:center;cursor:pointer;font-family:inherit;color:var(--ink)}
        .jr-jour::before{content:'';position:absolute;left:0;right:0;bottom:0;height:var(--h);background:rgba(200,184,154,.32);transition:height .25s ease}
        .jr-jour > *{position:relative}
        .jr-jour:hover{border-color:var(--sable)}
        .jr-jour[data-weekend=true]{background:transparent;color:var(--taupe);border-style:dashed}
        .jr-jour[aria-current=date]{background:var(--ink);border-color:var(--ink);color:var(--lin)}
        .jr-jour[aria-current=date]::before{background:rgba(200,184,154,.28)}
        .jr-j{font-size:10px;opacity:.65}
        .jr-n{font-family:'Playfair Display',serif;font-size:21px;line-height:1.1;margin-top:2px}
        .jr-m{margin-top:auto;font-size:10px;font-variant-numeric:tabular-nums;white-space:nowrap}
        .jr-point{position:absolute;top:7px;right:7px;width:5px;height:5px;border-radius:50%;background:var(--sable)}
        @media (prefers-reduced-motion:reduce){.jr-jour::before{transition:none}}

        .jr-corps{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:24px;align-items:start}
        .jr-panneau{background:#fff;border:1px solid var(--grege);border-radius:8px;padding:26px 28px}
        .jr-entete{display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap;margin-bottom:18px}
        .jr-date{font-family:'Playfair Display',serif;font-size:26px;font-weight:400;margin:0}
        .jr-etat{font-size:12px;color:var(--taupe);min-height:16px;margin-top:4px}
        .jr-principal{border:none;background:var(--ink);color:var(--lin);border-radius:8px;padding:11px 18px;font-family:inherit;font-size:13px;font-weight:500;cursor:pointer}
        .jr-principal:hover{background:var(--brun)}

        .jr-ligne{display:grid;grid-template-columns:52px minmax(0,1.6fr) minmax(0,1fr) minmax(0,1.4fr) minmax(0,1.1fr) 92px 160px;gap:6px;align-items:center;padding:5px 6px;border-radius:6px}
        .jr-ligne + .jr-ligne{margin-top:2px}
        .jr-heure{font-size:13.5px;font-weight:600;font-variant-numeric:tabular-nums;color:var(--fg);padding-left:10px}
        .jr-ligne:not(.jr-titres):hover{background:var(--lin)}
        .jr-titres{font-size:12px;color:var(--taupe);padding-bottom:8px;border-bottom:1px solid var(--lin);border-radius:0;margin-bottom:6px}
        .jr-titres span{padding-left:10px}
        .jr-ligne[data-annulee=true]{opacity:.45}
        .jr-ligne[data-annulee=true] .jr-patient{text-decoration:line-through}
        .jr-champ{appearance:none;-webkit-appearance:none;width:100%;padding:9px 10px;border:1px solid transparent;border-radius:9px;background-color:transparent;
          font-family:inherit;font-size:14px;color:var(--ink);text-overflow:ellipsis}
        select.jr-champ{padding-right:26px;cursor:pointer;background-repeat:no-repeat;background-position:right 9px center;background-size:10px 10px}
        .jr-champ:hover{border-color:var(--grege);background-color:#fff}
        select.jr-champ:hover,select.jr-champ:focus{background-image:url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Cpath d='M2 4l3 3 3-3' fill='none' stroke='%239b8f7e' stroke-width='1.4'/%3E%3C/svg%3E")}
        .jr-champ:focus{outline:none;border-color:var(--sable);background-color:#fff}
        .jr-patient{font-weight:500}
        .jr-euro{position:relative}
        .jr-euro span{position:absolute;right:10px;top:50%;transform:translateY(-50%);font-size:13px;color:var(--taupe);pointer-events:none}
        .jr-montant{text-align:right;padding-right:24px;font-variant-numeric:tabular-nums;-moz-appearance:textfield}
        .jr-montant::-webkit-outer-spin-button,.jr-montant::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}
        .jr-ligne[data-zero=true] .jr-montant{color:var(--ambre);font-weight:600}
        .jr-multi{font-size:13px;color:var(--brun);padding:0 10px}
        .jr-actions{display:flex;gap:4px;justify-content:flex-end;align-items:center}
        .jr-actions .jr-icone:not(.jr-presence){opacity:.4}
        .jr-ligne:hover .jr-actions .jr-icone,.jr-actions .jr-icone:focus-visible{opacity:1}
        .jr-icone{border:none;background:none;width:28px;height:28px;padding:0;flex-shrink:0;display:inline-flex;align-items:center;justify-content:center;line-height:1;border-radius:8px;cursor:pointer;color:var(--brun);font-size:13px}
        .jr-icone:disabled{cursor:default}
        .jr-presence{width:26px;height:26px;margin-right:6px;border-radius:7px;border:1.5px solid #c9ccd8;color:#9aa0b4;font-weight:700;font-size:14px;background:transparent}
        .jr-presence:hover{border-color:#2f9e62;color:#2f9e62;background:#fff}
        .jr-presence[aria-pressed=true],.jr-presence[aria-pressed=true]:hover{background:#2f9e62;border-color:#2f9e62;color:#fff}
        .jr-icone:hover{background:#fff;color:var(--ink)}
        .jr-vide{padding:40px 0 24px;text-align:center;color:var(--taupe);font-size:14px;line-height:1.6}

        .jr-cote{display:flex;flex-direction:column;gap:16px;position:sticky;top:24px}
        .jr-carte{background:#fff;border:1px solid var(--grege);border-radius:8px;padding:22px}
        .jr-carte h3{font-size:13px;font-weight:500;color:var(--taupe);margin:0 0 14px}
        .jr-grand{font-family:'Playfair Display',serif;font-size:34px;font-weight:400;line-height:1.1;font-variant-numeric:tabular-nums}
        .jr-ligne-stat{display:flex;justify-content:space-between;align-items:baseline;padding:8px 0;border-top:1px solid var(--lin);font-size:14px}
        .jr-ligne-stat:first-of-type{border-top:none}
        .jr-ligne-stat b{font-weight:500;font-variant-numeric:tabular-nums}
        .jr-ligne-stat span{color:var(--brun)}
        .jr-actes{display:flex;gap:6px;flex-wrap:wrap;margin:14px 0 6px}
        .jr-actes span{font-size:12px;background:var(--lin);color:var(--brun);border-radius:6px;padding:5px 10px}
        .jr-sombre{background:var(--ink);border-color:var(--ink);color:var(--lin)}
        .jr-sombre h3{color:var(--sable)}
        .jr-sombre .jr-ligne-stat{border-top-color:rgba(245,242,238,.1)}
        .jr-sombre .jr-ligne-stat span{color:rgba(245,242,238,.7)}

        @media (max-width:1100px){
          .jr-corps{grid-template-columns:1fr}
          .jr-cote{position:static;display:grid;grid-template-columns:1fr 1fr}
        }
        @media (max-width:760px){
          .jr{padding:20px 16px 40px}
          .jr-ruban{grid-template-columns:repeat(var(--nb),52px)}
          .jr-cote{grid-template-columns:1fr}
          .jr-titres{display:none!important}
          .jr-panneau{padding:20px 16px}
          .jr-ligne{grid-template-columns:1fr 1fr;padding:12px 4px;border-bottom:1px solid var(--lin);border-radius:0}
          .jr-patient-cell,.jr-actions{grid-column:1/-1}
          .jr-heure{grid-column:1/-1;padding-left:4px}
          .jr-heure:empty{display:none}
          .jr-actions{opacity:1}
        }
      `}</style>

      <header className="jr-tete">
        <div>
          <h1 className="jr-titre">Journal des recettes</h1>
          <p className="jr-sous"><a href="/dashboard/comptabilite">Retour à la compta</a> ; flèches ← → du clavier pour changer de jour.</p>
        </div>
        <div className="jr-controles">
          <div className="jr-mois">
            <button onClick={() => changerMois(-1)} aria-label="Mois précédent">‹</button>
            <span>{MOIS[mois]} {annee}</span>
            <button onClick={() => changerMois(1)} aria-label="Mois suivant">›</button>
          </div>
          <div className="jr-segment" role="group" aria-label="Cabinet">
            <button aria-pressed={filtre === 'tous'} onClick={() => setFiltre('tous')}>Tous</button>
            {cabinets.map(c => <button key={c.id} aria-pressed={filtre === c.nom} onClick={() => setFiltre(c.nom)}>{c.nom}</button>)}
          </div>
          <button className="jr-lien" onClick={() => setJour(aujourdhui)}>Aujourd'hui</button>
        </div>
      </header>

      <div className="jr-ruban" style={{ ['--nb' as any]: nbJours }}>
        {Array.from({ length: nbJours }, (_, i) => {
          const date = `${cleMois}-${String(i + 1).padStart(2, '0')}`
          const jd = new Date(`${date}T12:00:00`)
          const total = totauxJours[date] || 0
          const weekend = jd.getDay() === 0 || jd.getDay() === 6
          return (
            <button key={date} id={`jr-${date}`} className="jr-jour" aria-current={date === jour ? 'date' : undefined}
              data-weekend={weekend && total === 0} style={{ ['--h' as any]: `${Math.round(total / maxJour * 100)}%` }}
              onClick={() => setJour(date)} aria-label={`${JOURS[jd.getDay()]} ${i + 1}, ${euros(total)}`}>
              {date === aujourdhui && <span className="jr-point" />}
              <span className="jr-j">{JOURS_COURTS[jd.getDay()]}</span>
              <span className="jr-n">{i + 1}</span>
              <span className="jr-m">{total ? eurosRonds(total) : ''}</span>
            </button>
          )
        })}
      </div>

      <div className="jr-corps">
        <section className="jr-panneau">
          <div className="jr-entete">
            <div>
              <h2 className="jr-date">{titreJour}</h2>
              <div className="jr-etat" aria-live="polite">{etat}</div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>{lignesJour.some((f: any) => f.statut !== 'annulee') && <span style={{ fontSize: 13, color: lignesJour.every((f: any) => f.statut === 'annulee' || f.present) ? '#23633a' : '#b45309', fontWeight: 600 }}>{lignesJour.filter((f: any) => f.statut !== 'annulee' && f.present).length} / {lignesJour.filter((f: any) => f.statut !== 'annulee').length} venus, {fmtEur(decompte().valide)}</span>}{dialogueRepartition}
            <button className="jr-lien" onClick={toutValider} disabled={!lignesJour.some((f: any) => f.statut !== 'annulee' && !f.present)}>Tout valider</button><button className="jr-lien" onClick={() => facturer(lignesJour)} disabled={!lignesJour.length}>Factures du jour (PDF)</button><button className="jr-principal" onClick={ajouter} disabled={!userId}>+ Ajouter une recette</button></div>
          </div>

          {loading ? (
            <p className="jr-vide">Chargement…</p>
          ) : lignesJour.length === 0 ? (
            <p className="jr-vide">Aucune recette ce jour.<br />Importe ta capture Doctolib depuis la page Compta, ou ajoute une recette à la main.</p>
          ) : (
            <>
              <div className="jr-ligne jr-titres">
                <span>Heure</span><span>Patient</span><span>Cabinet</span><span>Acte</span><span>Paiement</span><span style={{ textAlign: 'right', paddingRight: 24 }}>Montant</span><span />
              </div>
              {regrouper(parHeure(lignesJour)).map(f => {
                const cab = cabinetDe(f)
                const unActe = (f.actes?.length ?? 0) <= 1
                const designation = f.actes?.[0]?.designation ?? ''
                const options = [...(cab?.tarifs.map(t => t.designation) ?? [])]
                if (designation && !options.includes(designation)) options.unshift(designation)
                const mode = f.mode_paiement || ''
                const modes = !mode || PAIEMENTS.includes(mode) ? PAIEMENTS : [mode, ...PAIEMENTS]
                const annulee = f.statut === 'annulee'
                return (
                  <div key={f.id} className="jr-ligne" data-annulee={annulee} data-zero={!annulee && Number(f.total || 0) === 0}>
                    <span className="jr-heure">{heureDe(f)}</span>
                    <div className="jr-patient-cell">
                      <input className="jr-champ jr-patient" value={f.patient_nom ?? ''} placeholder={f.numero} aria-label="Patient"
                        onChange={e => modifierLocal(f.id, { patient_nom: e.target.value })}
                        onBlur={e => enregistrer(f.id, { patient_nom: e.target.value })} />
                    </div>
                    <select className="jr-champ" value={f.cabinet ?? ''} onChange={e => changerCabinet(f, e.target.value)} aria-label="Cabinet">
                      <option value="">Non précisé</option>
                      {cabinets.map(c => <option key={c.id} value={c.nom}>{c.nom}</option>)}
                    </select>
                    {unActe ? (
                      <select className="jr-champ" value={designation} onChange={e => changerActe(f, e.target.value)} aria-label="Acte">
                        <option value="">Choisir un acte</option>
                        {options.map(o => <option key={o} value={o}>{o}</option>)}
                      </select>
                    ) : (
                      <span className="jr-multi">{f.actes!.map((a: Acte) => a.designation).join(', ')}</span>
                    )}
                    <select className="jr-champ" value={mode} onChange={e => enregistrer(f.id, { mode_paiement: e.target.value })} aria-label="Paiement">
                      {!mode && <option value="">Non précisé</option>}
                      {modes.map(m => <option key={m} value={m}>{m}</option>)}
                    </select>
                    <div className="jr-euro">
                      <input className="jr-champ jr-montant" type="number" step="0.01" value={f.total ?? 0} aria-label="Montant en euros"
                        onChange={e => modifierLocal(f.id, { total: parseFloat(e.target.value) || 0 })}
                        onBlur={() => enregistrerMontant(f)} />
                      <span>€</span>
                    </div>
                    <div className="jr-actions">
                      <button className="jr-icone jr-presence" title={(f as any).present ? 'Venu (cliquer pour annuler)' : 'Valider la présence'} aria-label={(f as any).present ? 'Présence validée' : 'Valider la présence'} aria-pressed={!!(f as any).present} disabled={annulee} onClick={() => basculerPresence(f)}>✓</button>
                      <button className="jr-icone" title="Répartir le paiement (C2S, tiers payant, carte…)" aria-label="Répartir le paiement" disabled={annulee} onClick={() => ouvrirRepartition(f)} style={{ fontWeight: 700, color: (f as any).parent_id || lignesJour.some((x: any) => x.parent_id === f.id) ? '#1d4a80' : undefined }}>€</button>
                      <button className="jr-icone" title={String(f.numero).startsWith('FAC-') ? 'Facture ' + f.numero : 'Éditer la facture'} aria-label="Facture" onClick={() => facturer([f])}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" /><path d="M14 2v6h6M9 13h6M9 17h4" /></svg></button>
                      <button className="jr-icone" title={annulee ? 'Rétablir' : 'Annuler'} aria-label={annulee ? 'Rétablir' : 'Annuler'}
                        onClick={() => enregistrer(f.id, { statut: annulee ? 'payee' : 'annulee' })}>{annulee ? '↺' : '⊘'}</button>
                      <button className="jr-icone" title="Supprimer" aria-label="Supprimer" onClick={() => supprimer(f)}>✕</button>
                    </div>
                  </div>
                )
              })}
            </>
          )}
        </section>

        <aside className="jr-cote">
          <section className="jr-carte">
            <h3>Ce jour</h3>
            {(() => { const d = decompte(); if (!d.total) return null; const fini = d.nb === d.total; const pct = d.prevu ? Math.round(d.valide / d.prevu * 100) : 0; return (
              <div style={{ margin: '10px 0 14px', padding: '12px 14px', borderRadius: 8, background: fini ? '#e3f1e7' : '#fdf1d6' }} aria-live="polite">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}><span style={{ fontSize: 12.5, color: '#4a4f66' }}>Encaissé, patients venus</span><span style={{ fontSize: 12, color: '#4a4f66' }}>{d.nb} / {d.total}</span></div>
                <div style={{ fontSize: 24, fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: fini ? '#1f5e37' : '#8a4f00' }}>{fmtEur(d.valide)}</div>
                <div style={{ height: 5, borderRadius: 3, background: 'rgba(0,0,0,.08)', margin: '6px 0' }}><div style={{ width: pct + '%', height: '100%', borderRadius: 3, background: fini ? '#2f9e62' : '#e0903a', transition: 'width .2s' }} /></div>
                <div style={{ fontSize: 12, color: '#4a4f66' }}>sur {fmtEur(d.prevu)} prévus{d.prevu - d.valide > 0 ? ', reste ' + fmtEur(d.prevu - d.valide) + ' à valider' : ''}</div>
                {Object.entries(d.modes).map(([m, v]) => <div key={m} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginTop: 5 }}><span>{m}</span><b style={{ fontVariantNumeric: 'tabular-nums' }}>{fmtEur(v as number)}</b></div>)}
              </div>
            ) })()}
            <div className="jr-grand">{euros(brut)}</div>
            <div className="jr-actes">
              {Object.entries(comptes).map(([k, v]) => <span key={k}>{k} × {v}</span>)}
            </div>
            <div className="jr-ligne-stat"><span>Ma part</span><b>{euros(part)}</b></div>
            <div className="jr-ligne-stat"><span>Actes</span><b>{nbActes}</b></div>
            {Object.entries(paiementsJour).sort((a, b) => b[1] - a[1]).map(([m, v]) => (
              <div key={m} className="jr-ligne-stat"><span>{m}</span><b>{euros(v)}</b></div>
            ))}
          </section>

          <section className="jr-carte jr-sombre">
            <h3>{MOIS[mois]} {annee}</h3>
            <div className="jr-grand">{eurosRonds(totalMois)}</div>
            <div style={{ height: 12 }} />
            <div className="jr-ligne-stat"><span>Ma part</span><b>{eurosRonds(partMois)}</b></div>
            <div className="jr-ligne-stat"><span>Jours travaillés</span><b>{joursTravailles}</b></div>
            <div className="jr-ligne-stat"><span>Moyenne par jour</span><b>{eurosRonds(moyenne)}</b></div>
          </section>
        </aside>
      </div>
    </div>
  )
}
