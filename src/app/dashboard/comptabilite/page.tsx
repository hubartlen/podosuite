'use client'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import * as XLSX from 'xlsx'
import { createClient } from '@/lib/supabase'
import ImportDoctolibRecettes from './import-doctolib-recettes'

const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre']
const MOIS_COURTS = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc']
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']
const PAIEMENTS = ['Carte bancaire', 'Espèces', 'Chèque', 'Virement', 'C2S', 'Tiers payant', 'Mutuelle']
const COULEURS: Record<string, string> = {
  'Carte bancaire': '#1c1f3f', 'Espèces': '#3f9d6b', 'Chèque': '#8a5ad6', 'Virement': '#3b6fd6',
  'C2S': '#e0703a', 'Tiers payant': '#d4a017', 'Mutuelle': '#1f9fb4',
}
const COLONNES = 'id, numero, cle_import, date_facture, patient_nom, patient_id, mode_paiement, total, cabinet, statut, source, actes, present, parent_id'

const iso = (d: Date) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
const eur = (n: any) => (Number(n) || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
const eurRond = (n: any) => Math.round(Number(n) || 0).toLocaleString('fr-FR') + ' €'
const norm = (s: any) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const estFacturee = (f: any) => String(f?.numero || '').startsWith('FAC-')
const acteDe = (f: any) => (f?.actes || []).map((a: any) => a.designation).filter(Boolean).join(', ')
const heureDe = (f: any) => { const m = String(f.cle_import || f.numero || '').match(/^DOC-\d{8}-(\d{2})(\d{2})/); return m && m[1] + m[2] !== '0000' ? m[1] + ':' + m[2] : '' }
const somme = (l: any[]) => l.reduce((t, f) => t + (Number(f.total) || 0), 0)

export default function Recettes() {
  const router = useRouter()
  const fileRef = useRef<HTMLInputElement>(null)
  const [uid, setUid] = useState('')
  const [cabinets, setCabinets] = useState<any[]>([])
  const [partDefaut, setPartDefaut] = useState(100)
  const [cle, setCle] = useState(iso(new Date()).slice(0, 7))
  const [filtre, setFiltre] = useState('tous')
  const [factures, setFactures] = useState<any[]>([])
  const [charges, setCharges] = useState<any[]>([])
  const [pret, setPret] = useState(false)
  const [q, setQ] = useState('')
  const [mode, setMode] = useState('tous')
  const [vue, setVue] = useState<'toutes' | 'afacturer' | 'zero' | 'annulees'>('toutes')
  const [edition, setEdition] = useState<any>(null)
  const [etat, setEtat] = useState('')
  const [menu, setMenu] = useState(false)
  const [excel, setExcel] = useState<any[] | null>(null)
  const [cabExcel, setCabExcel] = useState('')
  const [importExcel, setImportExcel] = useState(false)

  const annee = Number(cle.slice(0, 4))
  const moisIdx = Number(cle.slice(5, 7)) - 1
  const debutMois = cle + '-01'
  const finMois = iso(new Date(annee, moisIdx + 1, 0))
  const prec = iso(new Date(annee, moisIdx - 1, 1)).slice(0, 7)
  const aujourdhui = iso(new Date())

  useEffect(() => {
    (async () => {
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { router.push('/auth/login'); return }
      const [{ data: c }, { data: p }] = await Promise.all([
        supabase.from('cabinets').select('id, nom, retrocession').eq('praticien_id', session.user.id).order('created_at'),
        supabase.from('praticiens').select('retrocession').eq('id', session.user.id).single(),
      ])
      setCabinets(c || []); setPartDefaut(p?.retrocession ?? 100)
      setUid(session.user.id)
    })()
  }, [])

  const charger = async () => {
    if (!uid) return
    setPret(false)
    const supabase = createClient()
    const de = (annee - 1) + '-12-01'
    const a = annee + '-12-31'
    const tout: any[] = []
    for (let i = 0; i < 30000; i += 1000) {
      const { data, error } = await supabase.from('factures').select(COLONNES).eq('praticien_id', uid)
        .gte('date_facture', de).lte('date_facture', a).order('date_facture').order('id').range(i, i + 999)
      if (error || !data) break
      tout.push(...data)
      if (data.length < 1000) break
    }
    const { data: ch } = await supabase.from('charges').select('date_charge, montant, cabinet_id').eq('praticien_id', uid)
      .gte('date_charge', annee + '-01-01').lte('date_charge', a).range(0, 4999)
    setFactures(tout); setCharges(ch || []); setPret(true)
  }
  useEffect(() => { charger() }, [uid, annee])

  useEffect(() => {
    if (!menu) return
    const fermer = () => setMenu(false)
    window.addEventListener('click', fermer)
    return () => window.removeEventListener('click', fermer)
  }, [menu])

  const dansCab = (f: any) => filtre === 'tous' || f.cabinet === filtre
  const actif = (f: any) => f.statut !== 'annulee'
  const partDe = (f: any) => cabinets.find(c => c.nom === f.cabinet)?.retrocession ?? partDefaut
  const sommePart = (l: any[]) => l.reduce((t, f) => t + (Number(f.total) || 0) * partDe(f) / 100, 0)
  const duMoisCle = (k: string) => factures.filter(f => String(f.date_facture).slice(0, 7) === k && dansCab(f))

  const duMois = duMoisCle(cle)
  const actifsMois = duMois.filter(actif)
  const consultations = actifsMois.filter(f => !f.parent_id)
  const ca = somme(actifsMois)
  const part = sommePart(actifsMois)
  const caPrec = somme(duMoisCle(prec).filter(actif))
  const evolution = caPrec > 0 ? Math.round((ca - caPrec) / caPrec * 100) : null
  const cabId = filtre === 'tous' ? null : cabinets.find(c => c.nom === filtre)?.id
  const chargesMois = charges.filter(c => String(c.date_charge).slice(0, 7) === cle && (filtre === 'tous' || c.cabinet_id === cabId))
    .reduce((t, c) => t + (Number(c.montant) || 0), 0)
  const resultat = part - chargesMois
  const deLAnnee = factures.filter(f => String(f.date_facture).slice(0, 4) === String(annee) && dansCab(f) && actif(f))
  const caAnnee = somme(deLAnnee)
  const partAnnee = sommePart(deLAnnee)

  const parMois = MOIS.map((_, i) => somme(duMoisCle(annee + '-' + String(i + 1).padStart(2, '0')).filter(actif)))
  const maxMois = Math.max(1, ...parMois)

  const modes: Record<string, number> = {}
  actifsMois.forEach(f => { const m = f.mode_paiement || 'Non précisé'; modes[m] = (modes[m] || 0) + (Number(f.total) || 0) })
  const listeModes = Object.entries(modes).sort((a, b) => b[1] - a[1])

  const parCab = cabinets.map(c => {
    const l = actifsMois.filter(f => f.cabinet === c.nom)
    return { nom: c.nom, brut: somme(l), part: sommePart(l), nb: l.filter(f => !f.parent_id).length, taux: c.retrocession ?? partDefaut }
  }).filter(x => x.brut > 0 || x.nb > 0)

  const actes: Record<string, { nb: number; total: number }> = {}
  const acteParId: Record<string, string> = {}
  actifsMois.filter(f => !f.parent_id).forEach(f => {
    const a = acteDe(f) || 'Sans acte'
    acteParId[f.id] = a
    if (!actes[a]) actes[a] = { nb: 0, total: 0 }
    actes[a].nb += 1
    actes[a].total += Number(f.total) || 0
  })
  actifsMois.filter(f => f.parent_id).forEach(f => { const a = acteParId[f.parent_id]; if (a && actes[a]) actes[a].total += Number(f.total) || 0 })
  const listeActes = Object.entries(actes).sort((a, b) => b[1].total - a[1].total)

  const nbZero = consultations.filter(f => Number(f.total) === 0).length
  const nbAFacturer = consultations.filter(f => !estFacturee(f) && Number(f.total) > 0).length
  const nbAValider = consultations.filter(f => f.date_facture <= aujourdhui && f.present !== true).length

  const tq = norm(q.trim())
  const visibles = duMois.filter(f => {
    if (mode !== 'tous' && (f.mode_paiement || '') !== mode) return false
    if (vue === 'annulees' && actif(f)) return false
    if (vue === 'afacturer' && (!actif(f) || estFacturee(f) || f.parent_id || Number(f.total) === 0)) return false
    if (vue === 'zero' && (!actif(f) || f.parent_id || Number(f.total) !== 0)) return false
    if (tq && !norm((f.patient_nom || '') + ' ' + (f.numero || '') + ' ' + acteDe(f)).includes(tq)) return false
    return true
  })
  const jours = Array.from(new Set(visibles.map(f => f.date_facture))).sort().reverse()
  const lignesDu = (j: string) => {
    const l = visibles.filter(f => f.date_facture === j)
    const tetes = l.filter(f => !f.parent_id || !l.some(x => x.id === f.parent_id))
      .sort((a, b) => (heureDe(a) || '99').localeCompare(heureDe(b) || '99') || String(a.patient_nom || '').localeCompare(String(b.patient_nom || '')))
    const res: any[] = []
    tetes.forEach(t => { res.push(t); l.filter(x => x.parent_id === t.id).forEach(x => res.push(x)) })
    return res
  }

  const changerMois = (d: number) => { setCle(iso(new Date(annee, moisIdx + d, 1)).slice(0, 7)); setEdition(null) }
  const majLocal = (id: string, ch: any) => setFactures(fs => fs.map(f => (f.id === id ? { ...f, ...ch } : f)))

  const basculerStatut = async (f: any) => {
    const statut = actif(f) ? 'annulee' : 'payee'
    const ids = [f.id, ...factures.filter(x => x.parent_id === f.id).map(x => x.id)]
    ids.forEach(id => majLocal(id, { statut }))
    const { error } = await createClient().from('factures').update({ statut }).in('id', ids)
    setEtat(error ? 'Erreur : ' + error.message : statut === 'annulee' ? 'Recette annulée, elle ne compte plus dans le chiffre' : 'Recette rétablie')
  }
  const supprimer = async (f: any) => {
    if (!confirm('Supprimer définitivement la recette de ' + (f.patient_nom || f.numero) + ' ?')) return
    const { error } = await createClient().from('factures').delete().eq('id', f.id)
    if (error) { setEtat('Erreur : ' + error.message); return }
    setFactures(fs => fs.filter(x => x.id !== f.id && x.parent_id !== f.id))
    setEtat('Recette supprimée')
  }
  const enregistrerEdition = async () => {
    const e = edition
    const f = factures.find(x => x.id === e.id)
    const total = parseFloat(String(e.total).replace(',', '.')) || 0
    const ch: any = { date_facture: e.date_facture, patient_nom: e.patient_nom, mode_paiement: e.mode_paiement, total }
    if (Array.isArray(f?.actes) && f.actes.length === 1) ch.actes = [{ ...f.actes[0], quantite: 1, prix_unitaire: total }]
    const { error } = await createClient().from('factures').update(ch).eq('id', e.id)
    if (error) { setEtat('Erreur : ' + error.message); return }
    majLocal(e.id, ch); setEdition(null); setEtat('Recette modifiée')
  }

  const lireExcel = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const reader = new FileReader()
    reader.onload = ev => {
      const wb = XLSX.read(ev.target?.result, { type: 'binary', cellDates: true })
      const ws = wb.Sheets[wb.SheetNames[0]]
      const rows: any[] = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false })
      const lignes: any[] = []
      let dateCourante = ''
      const modeMap: Record<string, string> = { CHEQUE: 'Chèque', ESPECE: 'Espèces', POD: 'Tiers payant', VIREMENT: 'Virement', CARTE: 'Carte bancaire' }
      rows.forEach((row: any[]) => {
        if (!row || row.length < 4) return
        const col0 = row[0]?.toString().trim()
        const patient = row[1]?.toString().trim()
        const paiement = row[2]?.toString().trim().toUpperCase()
        const montant = parseFloat(row[3])
        if (col0) {
          const num = parseFloat(col0)
          if (!isNaN(num) && num > 40000 && num < 50000) dateCourante = new Date(Math.round((num - 25569) * 86400 * 1000)).toISOString().slice(0, 10)
          else if (!isNaN(Date.parse(col0))) dateCourante = new Date(col0).toISOString().slice(0, 10)
        }
        if (patient && paiement && !isNaN(montant) && montant > 0 && dateCourante && Object.keys(modeMap).includes(paiement)) {
          lignes.push({ date: dateCourante, patient: patient.charAt(0).toUpperCase() + patient.slice(1).toLowerCase(), mode_paiement: modeMap[paiement], montant })
        }
      })
      setCabExcel(filtre !== 'tous' ? filtre : (cabinets.find(c => /livry/i.test(c.nom))?.nom || cabinets[0]?.nom || ''))
      setExcel(lignes)
    }
    reader.readAsBinaryString(file)
  }
  const confirmerExcel = async () => {
    if (!excel) return
    setImportExcel(true)
    try {
      const supabase = createClient()
      const { data: existants } = await supabase.from('factures').select('numero').eq('praticien_id', uid)
      const nums = new Set((existants || []).map((f: any) => f.numero))
      let seq = Date.now()
      const rows = excel.map(l => {
        let numero = 'IMP-' + l.date.slice(0, 4) + '-' + String(seq++).slice(-6)
        while (nums.has(numero)) numero = 'IMP-' + l.date.slice(0, 4) + '-' + String(seq++).slice(-6)
        nums.add(numero)
        return {
          praticien_id: uid, numero, date_facture: l.date, patient_nom: l.patient, mode_paiement: l.mode_paiement, total: l.montant,
          cabinet: cabExcel || null, actes: [{ designation: 'Soin de pédicurie', quantite: 1, prix_unitaire: l.montant }], statut: 'payee', source: 'import_excel',
        }
      })
      const { error } = await supabase.from('factures').insert(rows)
      if (error) { alert('Erreur import : ' + error.message); setImportExcel(false); return }
      setEtat(rows.length + ' recettes importées depuis le fichier Excel')
      setExcel(null)
      await charger()
    } catch (e: any) { alert('Erreur inattendue : ' + (e?.message || '')) }
    setImportExcel(false)
  }

  const exportCSV = () => {
    const l = [...duMois].sort((a, b) => String(a.date_facture).localeCompare(String(b.date_facture)))
    const rows = [['Date', 'Patient', 'N°', 'Cabinet', 'Acte', 'Mode de paiement', 'Montant (€)', 'Statut']]
    l.forEach(f => rows.push([f.date_facture, f.patient_nom || '', f.numero || '', f.cabinet || '', acteDe(f), f.mode_paiement || '', (Number(f.total) || 0).toFixed(2).replace('.', ','), actif(f) ? 'payée' : 'annulée']))
    rows.push(['', '', '', '', '', 'TOTAL', ca.toFixed(2).replace('.', ','), ''])
    const csv = rows.map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(';')).join('\n')
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' }))
    const a = document.createElement('a'); a.href = url; a.download = 'PODian_recettes_' + MOIS[moisIdx] + '_' + annee + (filtre !== 'tous' ? '_' + filtre : '') + '.csv'; a.click()
  }
  const exportPDF = async () => {
    const { jsPDF } = await import('jspdf')
    const doc = new jsPDF({ unit: 'mm', format: 'a4' })
    const ml = 18, W = 210
    const l = [...duMois].sort((a, b) => String(a.date_facture).localeCompare(String(b.date_facture)))
    doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.setTextColor(20, 20, 20)
    doc.text('Recettes ' + MOIS[moisIdx].toLowerCase() + ' ' + annee, ml, 22)
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(120, 120, 120)
    doc.text(filtre === 'tous' ? 'Tous les cabinets' : 'Cabinet ' + filtre, ml, 29)
    doc.setTextColor(20, 20, 20); doc.setFontSize(11)
    doc.text('Chiffre d\'affaires : ' + eur(ca) + '    Ma part : ' + eur(part) + '    Recettes : ' + consultations.length, ml, 38)
    let y = 50
    doc.setFontSize(8); doc.setTextColor(120, 120, 120)
    doc.text('Date', ml, y); doc.text('Patient', ml + 22, y); doc.text('Cabinet', ml + 82, y); doc.text('Paiement', ml + 112, y); doc.text('Montant', W - ml, y, { align: 'right' })
    y += 3; doc.setDrawColor(210, 210, 210); doc.setLineWidth(0.3); doc.line(ml, y, W - ml, y); y += 5
    l.forEach(f => {
      if (y > 275) { doc.addPage(); y = 20 }
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5)
      doc.setTextColor(actif(f) ? 20 : 150, actif(f) ? 20 : 150, actif(f) ? 20 : 150)
      doc.text(new Date(f.date_facture + 'T12:00:00').toLocaleDateString('fr-FR'), ml, y)
      doc.text(String(f.patient_nom || f.numero || '').substring(0, 32), ml + 22, y)
      doc.text(String(f.cabinet || '').substring(0, 16), ml + 82, y)
      doc.text(String(f.mode_paiement || '').substring(0, 22), ml + 112, y)
      doc.text(eur(f.total) + (actif(f) ? '' : ' (annulée)'), W - ml, y, { align: 'right' })
      y += 6
    })
    y += 4; doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(20, 20, 20)
    doc.text('Total', ml + 112, y); doc.text(eur(ca), W - ml, y, { align: 'right' })
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(170, 170, 170)
    doc.text('Généré par PODian', W / 2, 288, { align: 'center' })
    doc.save('PODian_recettes_' + MOIS[moisIdx] + '_' + annee + '.pdf')
  }

  const etiquette = (f: any) => {
    if (!actif(f)) return <span className="rc-badge" style={{ background: 'var(--surface-3)', color: 'var(--fg-3)' }}>Annulée</span>
    if (f.parent_id) return null
    if (Number(f.total) === 0) return <span className="rc-badge" style={{ background: '#fdecd3', color: '#8a4f00' }}>À 0 €</span>
    if (estFacturee(f)) return <span className="rc-badge" style={{ background: '#e3f1e7', color: '#23633a' }} title={f.numero}>{String(f.numero).replace(/^FAC-\d{4}-/, 'Facture n° ')}</span>
    return <span className="rc-badge" style={{ background: '#fdf1d6', color: '#8a5a00' }}>À facturer</span>
  }

  return (
    <div className="rc">
      <style>{`
        .rc{padding:26px 32px 60px;max-width:1360px;margin:0 auto;font-family:Inter,sans-serif;color:var(--fg);display:flex;flex-direction:column;gap:16px;box-sizing:border-box;font-size:13.5px}
        .rc *:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
        .rc-tete{display:flex;justify-content:space-between;align-items:flex-end;gap:14px;flex-wrap:wrap}
        .rc-titre{font-family:var(--font-display);font-weight:400;font-size:30px;margin:0}
        .rc-petit{font-size:12.5px;color:var(--fg-3)}
        .rc-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
        .rc-btn{font:inherit;font-size:13.5px;padding:9px 13px;border-radius:8px;border:1px solid var(--line);background:var(--surface);color:var(--fg);cursor:pointer;white-space:nowrap;text-decoration:none;display:inline-flex;align-items:center;gap:6px}
        .rc-btn:hover{border-color:var(--accent)}
        .rc-btn:disabled{opacity:.55;cursor:default}
        .rc-btn-p{background:var(--dark);border-color:var(--dark);color:var(--on-dark);font-weight:600}
        .rc-menu{position:absolute;right:0;top:calc(100% + 6px);background:var(--surface);border:1px solid var(--line);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.12);display:flex;flex-direction:column;min-width:220px;z-index:20;overflow:hidden}
        .rc-menu button{font:inherit;font-size:13.5px;text-align:left;padding:10px 14px;border:none;background:none;color:var(--fg);cursor:pointer}
        .rc-menu button:hover{background:var(--surface-2)}
        .rc-menu small{display:block;font-size:12px;color:var(--fg-3)}
        .rc-barre{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
        .rc-mois{display:flex;align-items:center;border:1px solid var(--line);border-radius:8px;background:var(--surface)}
        .rc-mois button{border:none;background:none;width:36px;height:36px;cursor:pointer;color:var(--fg-2);font-size:17px}
        .rc-mois span{min-width:150px;text-align:center;font-weight:600}
        .rc-seg{display:flex;border:1px solid var(--line);border-radius:8px;overflow:hidden;background:var(--surface)}
        .rc-seg button{font:inherit;font-size:13px;padding:8px 12px;border:none;border-right:1px solid var(--line);background:none;color:var(--fg-2);cursor:pointer;white-space:nowrap}
        .rc-seg button:last-child{border-right:none}
        .rc-seg button[aria-pressed=true]{background:var(--dark);color:var(--on-dark)}
        .rc-chiffres{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));background:var(--surface);border:1px solid var(--line);border-radius:10px}
        .rc-chiffres>div{padding:14px 18px;border-right:1px solid var(--line-2);min-width:0}
        .rc-chiffres>div:last-child{border-right:none}
        .rc-chiffres span{display:block;font-size:12px;color:var(--fg-3)}
        .rc-chiffres b{display:block;font-size:22px;font-weight:600;margin-top:3px;font-variant-numeric:tabular-nums;white-space:nowrap}
        .rc-chiffres small{display:block;font-size:12px;color:var(--fg-3);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .rc-chiffres small a{color:var(--fg-2)}
        .rc-alertes{display:flex;gap:8px;flex-wrap:wrap}
        .rc-alerte{font:inherit;font-size:13px;padding:7px 11px;border-radius:8px;border:1px solid #f0dca8;background:#fdf6e3;color:#7a4b00;cursor:pointer;text-decoration:none}
        .rc-alerte:hover{border-color:#d9a640}
        .rc-carte{background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:16px 18px;min-width:0}
        .rc-carte h2{margin:0 0 12px;font-size:14px;font-weight:600}
        .rc-graph{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:8px;align-items:end;height:150px}
        .rc-bm{display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:5px;height:100%;border:none;background:none;cursor:pointer;font:inherit;padding:0;color:var(--fg-3);font-size:12px}
        .rc-bm i{display:block;width:100%;max-width:48px;border-radius:4px 4px 0 0;background:var(--surface-3)}
        .rc-bm:hover i{background:var(--line)}
        .rc-bm[aria-pressed=true]{color:var(--fg);font-weight:600}
        .rc-bm[aria-pressed=true] i{background:var(--dark)}
        .rc-bm small{font-size:11px;font-variant-numeric:tabular-nums;min-height:14px;white-space:nowrap}
        .rc-trois{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
        .rc-rep{display:flex;flex-direction:column;gap:10px}
        .rc-rep-l{display:grid;grid-template-columns:minmax(0,1fr) auto 40px;gap:10px;align-items:baseline}
        .rc-rep-l>span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .rc-rep-l b{font-variant-numeric:tabular-nums;font-weight:600}
        .rc-rep-l em{font-style:normal;color:var(--fg-3);font-size:12px;text-align:right}
        .rc-piste{grid-column:1/-1;height:5px;border-radius:3px;background:var(--surface-3);overflow:hidden;margin-top:-5px}
        .rc-piste i{display:block;height:100%;border-radius:3px}
        .rc-filtres{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:6px}
        .rc-champ{font:inherit;font-size:13.5px;padding:8px 11px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--fg);box-sizing:border-box}
        .rc-jour{display:flex;justify-content:space-between;align-items:baseline;gap:10px;padding:16px 8px 8px;border-bottom:1px solid var(--line)}
        .rc-jour b{font-size:14px;text-transform:capitalize}
        .rc-jour a{font-size:12.5px;color:var(--fg-2)}
        .rc-ligne{display:grid;grid-template-columns:48px minmax(0,1.5fr) minmax(0,1.3fr) 110px 130px 96px 132px 92px;gap:10px;align-items:center;padding:8px;border-bottom:1px solid var(--line-2)}
        .rc-ligne:hover{background:var(--surface-2)}
        .rc-ligne[data-annulee=true]{opacity:.45}
        .rc-ligne[data-annulee=true] .rc-nom{text-decoration:line-through}
        .rc-ligne[data-enfant=true] .rc-nom{padding-left:14px;color:var(--fg-2);font-weight:400}
        .rc-trunc{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .rc-nom{font-weight:600;color:var(--fg);text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        a.rc-nom:hover{text-decoration:underline}
        .rc-num{text-align:right;font-variant-numeric:tabular-nums;font-weight:600}
        .rc-badge{font-size:11.5px;font-weight:600;border-radius:5px;padding:2px 7px;white-space:nowrap}
        .rc-icones{display:flex;gap:2px;justify-content:flex-end;opacity:.35}
        .rc-ligne:hover .rc-icones,.rc-icones:focus-within{opacity:1}
        .rc-icone{border:none;background:none;width:28px;height:28px;border-radius:6px;cursor:pointer;color:var(--fg-2);font-size:13px;display:inline-flex;align-items:center;justify-content:center}
        .rc-icone:hover{background:var(--surface-3);color:var(--fg)}
        .rc-edition{display:grid;grid-template-columns:140px minmax(0,1fr) 160px 110px auto;gap:8px;align-items:center;padding:10px 8px;background:var(--surface-2);border-bottom:1px solid var(--line-2)}
        .rc-total{display:flex;justify-content:flex-end;align-items:baseline;gap:14px;padding:14px 8px 2px;font-size:14px}
        .rc-vide{padding:30px 0;text-align:center;color:var(--fg-3)}
        .rc-voile{position:fixed;inset:0;background:rgba(20,22,40,.45);z-index:100;display:flex;align-items:center;justify-content:center;padding:16px}
        .rc-modal{background:var(--surface);color:var(--fg);border-radius:12px;padding:22px;width:640px;max-width:100%;max-height:85vh;overflow:auto;display:flex;flex-direction:column;gap:12px}
        @media (max-width:1150px){.rc-chiffres{grid-template-columns:repeat(3,minmax(0,1fr))}.rc-chiffres>div:nth-child(3){border-right:none}.rc-chiffres>div:nth-child(n+4){border-top:1px solid var(--line-2)}.rc-trois{grid-template-columns:1fr 1fr}.rc-ligne{grid-template-columns:48px minmax(0,1.5fr) minmax(0,1fr) 120px 96px 120px 92px}.rc-cab{display:none}}
        @media (max-width:760px){.rc{padding:16px 12px 90px}.rc-chiffres{grid-template-columns:1fr 1fr}.rc-chiffres>div{border-right:none;border-top:1px solid var(--line-2)}.rc-trois{grid-template-columns:1fr}.rc-graph{gap:3px}.rc-bm small{display:none}.rc-ligne{grid-template-columns:minmax(0,1fr) auto}.rc-cache{display:none}.rc-icones{opacity:1}.rc-edition{grid-template-columns:1fr}}
      `}</style>

      <input ref={fileRef} type="file" accept=".xlsx,.xls" style={{ display: 'none' }} onChange={lireExcel} />

      <header className="rc-tete">
        <div>
          <h1 className="rc-titre">Recettes</h1>
          <p className="rc-petit" style={{ margin: '4px 0 0' }}>
            {pret ? consultations.length + ' consultation' + (consultations.length > 1 ? 's' : '') + ' en ' + MOIS[moisIdx].toLowerCase() + ' ' + annee + (filtre !== 'tous' ? ', ' + filtre : '') : 'Chargement…'}
          </p>
        </div>
        <div className="rc-actions">
          <ImportDoctolibRecettes onImported={charger} principal libelle="Importer depuis Doctolib" />
          <button className="rc-btn" onClick={() => fileRef.current?.click()}>Importer un fichier Excel</button>
          <div style={{ position: 'relative' }}>
            <button className="rc-btn" aria-expanded={menu} aria-haspopup="menu" onClick={e => { e.stopPropagation(); setMenu(m => !m) }}>Exporter <span aria-hidden="true">▾</span></button>
            {menu && (
              <div className="rc-menu" role="menu">
                <button role="menuitem" onClick={exportCSV}>Tableau CSV<small>Pour ton comptable ou Excel</small></button>
                <button role="menuitem" onClick={exportPDF}>Récapitulatif PDF<small>Liste des recettes du mois</small></button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="rc-barre">
        <div className="rc-mois">
          <button onClick={() => changerMois(-1)} aria-label="Mois précédent">‹</button>
          <span>{MOIS[moisIdx]} {annee}</span>
          <button onClick={() => changerMois(1)} aria-label="Mois suivant">›</button>
        </div>
        {cle !== aujourdhui.slice(0, 7) && <button className="rc-btn" onClick={() => setCle(aujourdhui.slice(0, 7))}>Ce mois-ci</button>}
        {cabinets.length > 1 && (
          <div className="rc-seg" role="group" aria-label="Cabinet">
            <button aria-pressed={filtre === 'tous'} onClick={() => setFiltre('tous')}>Tous les cabinets</button>
            {cabinets.map(c => <button key={c.id} aria-pressed={filtre === c.nom} onClick={() => setFiltre(c.nom)}>{c.nom}</button>)}
          </div>
        )}
        {etat && <span className="rc-petit" aria-live="polite" style={{ marginLeft: 'auto' }}>{etat}</span>}
      </div>

      <section className="rc-chiffres" aria-label="Chiffres du mois">
        <div>
          <span>Chiffre d'affaires</span>
          <b>{eurRond(ca)}</b>
          <small>{evolution === null ? consultations.length + ' consultations' : (evolution >= 0 ? '+' : '') + evolution + ' % par rapport à ' + MOIS[(moisIdx + 11) % 12].toLowerCase()}</small>
        </div>
        <div>
          <span>Ma part</span>
          <b>{eurRond(part)}</b>
          <small>{filtre !== 'tous' ? (cabinets.find(c => c.nom === filtre)?.retrocession ?? partDefaut) + ' % du chiffre' : 'calculée cabinet par cabinet'}</small>
        </div>
        <div>
          <span>Charges</span>
          <b>{eurRond(chargesMois)}</b>
          <small><Link href="/dashboard/comptabilite/charges">Voir les charges</Link></small>
        </div>
        <div>
          <span>Résultat</span>
          <b style={{ color: resultat >= 0 ? '#23633a' : '#9a3b16' }}>{eurRond(resultat)}</b>
          <small>ma part moins les charges</small>
        </div>
        <div>
          <span>Année {annee}</span>
          <b>{eurRond(caAnnee)}</b>
          <small>ma part {eurRond(partAnnee)}</small>
        </div>
      </section>

      {pret && (nbZero > 0 || nbAFacturer > 0 || nbAValider > 0) && (
        <div className="rc-alertes">
          {nbZero > 0 && <button className="rc-alerte" onClick={() => setVue('zero')}>{nbZero} recette{nbZero > 1 ? 's' : ''} à 0 € à corriger</button>}
          {nbAFacturer > 0 && <button className="rc-alerte" style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--fg-2)' }} onClick={() => setVue('afacturer')}>{nbAFacturer} sans facture éditée</button>}
          {nbAValider > 0 && <Link className="rc-alerte" style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--fg-2)' }} href="/dashboard/comptabilite/journal">{nbAValider} présence{nbAValider > 1 ? 's' : ''} à valider dans le Journal</Link>}
        </div>
      )}

      <section className="rc-carte" aria-label={'Chiffre d\'affaires ' + annee}>
        <h2>Chiffre d'affaires {annee}</h2>
        <div className="rc-graph">
          {parMois.map((v, i) => {
            const k = annee + '-' + String(i + 1).padStart(2, '0')
            return (
              <button key={k} className="rc-bm" aria-pressed={k === cle} onClick={() => setCle(k)} title={MOIS[i] + ' : ' + eur(v)}>
                <small>{v > 0 ? eurRond(v) : ''}</small>
                <i style={{ height: v > 0 ? Math.max(3, Math.round(v / maxMois * 100)) + 'px' : '0px' }} />
                <span>{MOIS_COURTS[i]}</span>
              </button>
            )
          })}
        </div>
      </section>

      <div className="rc-trois">
        <section className="rc-carte">
          <h2>Moyens de paiement</h2>
          <div className="rc-rep">
            {listeModes.length === 0 && <span className="rc-petit">Aucune recette ce mois-ci.</span>}
            {listeModes.map(([m, v]) => (
              <div key={m} className="rc-rep-l">
                <span>{m}</span><b>{eur(v)}</b><em>{ca ? Math.round(v / ca * 100) : 0} %</em>
                <div className="rc-piste"><i style={{ width: (ca ? v / ca * 100 : 0) + '%', background: COULEURS[m] || '#8a8fa8' }} /></div>
              </div>
            ))}
          </div>
        </section>
        <section className="rc-carte">
          <h2>{filtre === 'tous' && parCab.length > 1 ? 'Par cabinet' : 'Ma part'}</h2>
          <div className="rc-rep">
            {parCab.length === 0 && <span className="rc-petit">Aucune recette ce mois-ci.</span>}
            {parCab.map(c => (
              <div key={c.nom} className="rc-rep-l">
                <span>{c.nom}<span className="rc-petit">, {c.nb} consultation{c.nb > 1 ? 's' : ''}</span></span><b>{eur(c.brut)}</b><em>{ca ? Math.round(c.brut / ca * 100) : 0} %</em>
                <div className="rc-piste"><i style={{ width: (ca ? c.brut / ca * 100 : 0) + '%', background: 'var(--dark)' }} /></div>
                <span className="rc-petit" style={{ gridColumn: '1/-1', marginTop: -4 }}>Ma part ({c.taux} %) : {eur(c.part)}</span>
              </div>
            ))}
          </div>
        </section>
        <section className="rc-carte">
          <h2>Par acte</h2>
          <div className="rc-rep">
            {listeActes.length === 0 && <span className="rc-petit">Aucune recette ce mois-ci.</span>}
            {listeActes.slice(0, 7).map(([a, x]) => (
              <div key={a} className="rc-rep-l">
                <span title={a}>{a}<span className="rc-petit"> × {x.nb}</span></span><b>{eur(x.total)}</b><em>{ca ? Math.round(x.total / ca * 100) : 0} %</em>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="rc-carte" aria-label="Détail des recettes">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
          <h2 style={{ margin: 0 }}>Détail de {MOIS[moisIdx].toLowerCase()}</h2>
          <Link className="rc-btn" href="/dashboard/comptabilite/journal">Ouvrir le Journal</Link>
        </div>
        <div className="rc-filtres">
          <input className="rc-champ" style={{ width: 240, maxWidth: '100%' }} value={q} onChange={e => setQ(e.target.value)} placeholder="Patient, acte ou numéro…" aria-label="Rechercher une recette" />
          <select className="rc-champ" value={mode} onChange={e => setMode(e.target.value)} aria-label="Moyen de paiement">
            <option value="tous">Tous les paiements</option>
            {Array.from(new Set([...PAIEMENTS, ...Object.keys(modes)])).map(m => <option key={m} value={m}>{m}</option>)}
          </select>
          <div className="rc-seg" role="group" aria-label="Afficher">
            {([['toutes', 'Toutes'], ['afacturer', 'Sans facture'], ['zero', 'À 0 €'], ['annulees', 'Annulées']] as const).map(([k, l]) => (
              <button key={k} aria-pressed={vue === k} onClick={() => setVue(k)}>{l}</button>
            ))}
          </div>
        </div>

        {!pret && <p className="rc-vide">Chargement des recettes…</p>}
        {pret && jours.length === 0 && <p className="rc-vide">{duMois.length ? 'Aucune recette ne correspond à ces filtres.' : 'Aucune recette ce mois-ci. Importe ta journée depuis Doctolib pour commencer.'}</p>}
        {jours.map(j => {
          const lignes = lignesDu(j)
          const d = new Date(j + 'T12:00:00')
          const actifs = lignes.filter(actif)
          return (
            <div key={j}>
              <div className="rc-jour">
                <b>{JOURS[d.getDay()]} {d.getDate()} {MOIS[d.getMonth()].toLowerCase()}</b>
                <span style={{ display: 'flex', gap: 14, alignItems: 'baseline' }}>
                  <span className="rc-petit">{actifs.filter(f => !f.parent_id).length} recette{actifs.filter(f => !f.parent_id).length > 1 ? 's' : ''}, <b style={{ color: 'var(--fg)', textTransform: 'none', fontSize: 13.5 }}>{eur(somme(actifs))}</b></span>
                  <Link href={'/dashboard/comptabilite/journal?jour=' + j}>Journal du jour</Link>
                </span>
              </div>
              {lignes.map(f => edition?.id === f.id ? (
                <div key={f.id} className="rc-edition">
                  <input className="rc-champ" type="date" value={edition.date_facture} onChange={e => setEdition({ ...edition, date_facture: e.target.value })} aria-label="Date" />
                  <input className="rc-champ" value={edition.patient_nom} onChange={e => setEdition({ ...edition, patient_nom: e.target.value })} aria-label="Patient" />
                  <select className="rc-champ" value={edition.mode_paiement} onChange={e => setEdition({ ...edition, mode_paiement: e.target.value })} aria-label="Paiement">
                    {Array.from(new Set([...PAIEMENTS, edition.mode_paiement].filter(Boolean))).map(m => <option key={m} value={m}>{m}</option>)}
                  </select>
                  <input className="rc-champ" inputMode="decimal" style={{ textAlign: 'right' }} value={edition.total} onChange={e => setEdition({ ...edition, total: e.target.value })} aria-label="Montant" />
                  <span style={{ display: 'flex', gap: 6 }}>
                    <button className="rc-btn rc-btn-p" style={{ padding: '7px 11px' }} onClick={enregistrerEdition}>Enregistrer</button>
                    <button className="rc-btn" style={{ padding: '7px 11px' }} onClick={() => setEdition(null)}>Annuler</button>
                  </span>
                </div>
              ) : (
                <div key={f.id} className="rc-ligne" data-annulee={!actif(f)} data-enfant={!!f.parent_id}>
                  <span className="rc-petit rc-cache" style={{ fontVariantNumeric: 'tabular-nums' }}>{heureDe(f)}</span>
                  {f.patient_id && !f.parent_id
                    ? <Link className="rc-nom" href={'/dashboard/patients/' + f.patient_id}>{f.patient_nom || f.numero}</Link>
                    : <span className="rc-nom">{f.parent_id ? 'Part ' + (f.mode_paiement || '') : (f.patient_nom || f.numero)}</span>}
                  <span className="rc-trunc rc-cache" style={{ color: 'var(--fg-2)' }}>{f.parent_id ? '' : acteDe(f)}</span>
                  <span className="rc-trunc rc-cache rc-cab" style={{ color: 'var(--fg-2)' }}>{f.cabinet || ''}</span>
                  <span className="rc-trunc rc-cache" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                    <i aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: COULEURS[f.mode_paiement] || '#8a8fa8', flexShrink: 0 }} />{f.mode_paiement || 'Non précisé'}
                  </span>
                  <span className="rc-num" style={{ color: actif(f) && Number(f.total) === 0 && !f.parent_id ? '#b45309' : undefined }}>{eur(f.total)}</span>
                  <span className="rc-cache" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {f.present && actif(f) && <span title="Présence validée" aria-label="Présence validée" style={{ color: '#2f9e62', fontWeight: 700 }}>✓</span>}
                    {etiquette(f)}
                  </span>
                  <span className="rc-icones">
                    {actif(f) && !f.parent_id && (
                      <button className="rc-icone" title="Modifier" aria-label="Modifier la recette" onClick={() => setEdition({ id: f.id, date_facture: f.date_facture, patient_nom: f.patient_nom || '', mode_paiement: f.mode_paiement || 'Carte bancaire', total: String(f.total ?? 0) })}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z" /></svg>
                      </button>
                    )}
                    {!f.parent_id && <button className="rc-icone" title={actif(f) ? 'Annuler (le patient n\'est pas venu)' : 'Rétablir'} aria-label={actif(f) ? 'Annuler la recette' : 'Rétablir la recette'} onClick={() => basculerStatut(f)}>{actif(f) ? '⊘' : '↺'}</button>}
                    {!f.parent_id && <button className="rc-icone" title="Supprimer" aria-label="Supprimer la recette" onClick={() => supprimer(f)}>✕</button>}
                  </span>
                </div>
              ))}
            </div>
          )
        })}
        {pret && jours.length > 0 && (
          <div className="rc-total">
            <span className="rc-petit">{visibles.filter(f => actif(f) && !f.parent_id).length} recettes affichées</span>
            <b style={{ fontSize: 16, fontVariantNumeric: 'tabular-nums' }}>{eur(somme(visibles.filter(actif)))}</b>
          </div>
        )}
      </section>

      {excel && (
        <div className="rc-voile" role="dialog" aria-modal="true" aria-label="Import Excel" onClick={() => setExcel(null)}>
          <div className="rc-modal" onClick={e => e.stopPropagation()}>
            <b style={{ fontSize: 17 }}>Import Excel, {excel.length} ligne{excel.length > 1 ? 's' : ''}</b>
            <span className="rc-petit">Vérifie les données avant d'importer. Les lignes seront enregistrées en « Soin de pédicurie ».</span>
            <label className="rc-petit" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>Cabinet
              <select className="rc-champ" value={cabExcel} onChange={e => setCabExcel(e.target.value)}>
                {cabinets.map(c => <option key={c.id} value={c.nom}>{c.nom}</option>)}
              </select>
            </label>
            <div style={{ border: '1px solid var(--line)', borderRadius: 8, overflow: 'hidden' }}>
              {excel.length === 0 && <p className="rc-vide">Aucune ligne reconnue dans ce fichier.</p>}
              {excel.map((l, i) => (
                <div key={i} style={{ display: 'grid', gridTemplateColumns: '100px minmax(0,1fr) 120px 80px', gap: 8, padding: '8px 12px', borderBottom: '1px solid var(--line-2)', fontSize: 13 }}>
                  <span className="rc-petit">{new Date(l.date + 'T12:00:00').toLocaleDateString('fr-FR')}</span>
                  <span className="rc-trunc" style={{ fontWeight: 600 }}>{l.patient}</span>
                  <span>{l.mode_paiement}</span>
                  <span className="rc-num">{eur(l.montant)}</span>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button className="rc-btn" onClick={() => setExcel(null)}>Annuler</button>
              <button className="rc-btn rc-btn-p" disabled={importExcel || excel.length === 0} onClick={confirmerExcel}>{importExcel ? 'Import…' : 'Importer ' + excel.length + ' ligne' + (excel.length > 1 ? 's' : '')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
