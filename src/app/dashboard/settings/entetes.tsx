'use client'
import { useEffect, useRef, useState } from 'react'
import { DOCUMENTS, REGLAGE_DEFAUT, Entetes, Reglage, TypeDocument, enteteDe } from '@/lib/entete'
import { donneesVides } from '@/lib/bilan-v2'
import ApercuFacture from '../factures/new/apercu'
import DocumentOrdonnance from '../ordonnances/document-ordonnance'
import DocumentDevis from '../devis/document-devis'
import DocumentCourrier from '../courriers/document-courrier'
import DocumentBilan from '../bilans/document-bilan'

const PATIENT = { id: 'exemple', nom: 'DUPONT', prenom: 'Jeanne', sexe: 'F', date_naissance: '1962-04-18' }
const CASES: [keyof Reglage, string, string][] = [['adresse', 'Adresse', 'adresse'], ['telephone', 'Téléphone', 'telephone'], ['email', 'E‑mail', 'email'], ['rpps', 'N° RPPS', 'rpps'], ['am', 'N° AM', 'am'], ['siret', 'SIRET', 'siret']]

function Exemple({ type, praticien, cabinet }: { type: TypeDocument; praticien: any; cabinet: any }) {
  const date = new Date().toISOString().slice(0, 10)
  const acte = { designation: 'Soin de pédicurie', quantite: 1, prix_unitaire: 40 }
  const commun = { patient: PATIENT, praticien, cabinet }
  if (type === 'facture') return <ApercuFacture {...commun} facture={{ numero: 'FAC-0001', date_facture: date, actes: [acte], total: 40, mode_paiement: 'Carte bancaire', cabinet: cabinet?.nom }} />
  if (type === 'devis') return <DocumentDevis {...commun} devis={{ numero: 'DEV-0001', date_devis: date, validite_jours: 90, lignes: [{ designation: 'Paire de semelles orthopédiques', quantite: 1, prix_unitaire: 180 }], total: 180 }} />
  if (type === 'courrier') return <DocumentCourrier {...commun} c={{ date_courrier: date, destinataire: 'Docteur Martin\nMédecin généraliste', objet: 'Compte rendu', appel: 'Cher confrère,', corps: 'Je vous remercie de m’avoir adressé votre patiente.', politesse: 'Confraternellement,' }} />
  if (type === 'bilan') return <DocumentBilan {...commun} date={date} photos={[]} d={{ ...donneesVides(), synthese: 'Exemple de synthèse.' }} />
  return <DocumentOrdonnance {...commun} o={{ date_ordonnance: date, format: 'simple', lignes: [{ produit: 'Crème hydratante pour les pieds', posologie: 'Une application le soir pendant un mois.' }], lignes_hors: [], mentions: '' }} />
}

function reduire(fichier: File): Promise<string> {
  return new Promise((ok, ko) => {
    const img = new Image()
    img.onload = () => {
      const r = Math.min(1, 480 / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.max(1, Math.round(img.width * r)); c.height = Math.max(1, Math.round(img.height * r))
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(img.src)
      const png = c.toDataURL('image/png')
      if (png.length < 250000) { ok(png); return }
      const x = c.getContext('2d')!
      x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height)
      ok(c.toDataURL('image/jpeg', 0.85))
    }
    img.onerror = () => ko(new Error('illisible'))
    img.src = URL.createObjectURL(fichier)
  })
}

export default function ReglageEntetes({ praticien, cabinets, onChange }: { praticien: any; cabinets: any[]; onChange: (e: Entetes) => void }) {
  const [choix, setChoix] = useState<'commun' | TypeDocument>('commun')
  const [cab, setCab] = useState(0)
  const [erreur, setErreur] = useState('')
  const cadre = useRef<HTMLDivElement>(null)
  const [echelle, setEchelle] = useState(0.5)
  useEffect(() => {
    if (!cadre.current) return
    const o = new ResizeObserver(([e]) => setEchelle(e.contentRect.width / 794))
    o.observe(cadre.current)
    return () => o.disconnect()
  }, [])

  const entetes: Entetes = praticien.entetes || {}
  const suitCommun = choix !== 'commun' && !entetes[choix]
  const r: Reglage = { ...REGLAGE_DEFAUT, ...(entetes[choix] || entetes.commun || {}) }
  const maj = (champs: Partial<Reglage>) => onChange({ ...entetes, [choix]: { ...r, ...champs } })
  const basculer = () => {
    if (choix === 'commun') return
    if (suitCommun) onChange({ ...entetes, [choix]: { ...r } })
    else { const { [choix]: _, ...reste } = entetes; onChange(reste) }
  }
  const type: TypeDocument = choix === 'commun' ? 'ordonnance' : choix
  const avecCabinets = { ...praticien, cabinets }
  const cabinet = cabinets[cab]
  const auto = enteteDe({ ...avecCabinets, entetes: {} }, type, cabinet)
  const vide = (cle: string) => cle === 'adresse' ? !(auto.adresse || r.adresseLibre) : cle === 'telephone' ? !auto.telephone : !praticien[cle]
  const champ: React.CSSProperties = { width: '100%', minHeight: 44, padding: '10px 14px', border: '1px solid var(--line)', borderRadius: 8, background: 'var(--surface)', color: 'var(--fg)', font: 'inherit', fontSize: 14 }
  const etiquette: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14, fontWeight: 500, color: 'var(--fg-2)' }
  const bouton: React.CSSProperties = { minHeight: 44, padding: '0 16px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--fg)', fontSize: 14, fontWeight: 500, cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }

  return (
    <div>
      <div role="group" aria-label="Document à régler" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>
        {([['commun', 'Tous les documents'], ...DOCUMENTS] as [typeof choix, string][]).map(([k, l]) => (
          <button key={k} type="button" aria-pressed={choix === k} onClick={() => setChoix(k)} style={{ ...bouton, ...(choix === k ? { background: 'var(--dark)', color: 'var(--on-dark)', border: '1px solid var(--dark)' } : {}) }}>{l}</button>
        ))}
      </div>
      <div className="m-empile" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 24, alignItems: 'start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18, background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 8, padding: 20 }}>
          {choix === 'commun'
            ? <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: 'var(--fg-2)' }}>Cet en‑tête s’applique à tous tes documents, sauf ceux que tu personnalises un par un.</p>
            : (
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 15, minHeight: 44 }}>
                <input type="checkbox" checked={suitCommun} onChange={basculer} style={{ width: 20, height: 20, accentColor: 'var(--dark)' }} />
                Utiliser l’en‑tête de tous les documents
              </label>
            )}
          <fieldset disabled={suitCommun} style={{ border: 'none', padding: 0, margin: 0, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 18, opacity: suitCommun ? .45 : 1 }}>
            <label style={etiquette}>Nom affiché<input style={champ} value={r.nom} onChange={e => maj({ nom: e.target.value })} placeholder={auto.nom || 'Prénom Nom'} maxLength={90} /></label>
            <label style={etiquette}>Titre<input style={champ} value={r.titre} onChange={e => maj({ titre: e.target.value })} placeholder={auto.titre} maxLength={90} /></label>
            <div style={etiquette}>Lignes à afficher
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))' }}>
                {CASES.map(([cle, lib, source]) => (
                  <label key={cle} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, fontWeight: 400, color: 'var(--fg)' }}>
                    <input type="checkbox" checked={!!r[cle]} onChange={e => maj({ [cle]: e.target.checked })} style={{ width: 20, height: 20, accentColor: 'var(--dark)' }} />
                    <span>{lib}{r[cle] && vide(source) && <small style={{ display: 'block', fontSize: 12.5, color: '#a34a06' }}>À remplir dans Profil</small>}</span>
                  </label>
                ))}
              </div>
            </div>
            {r.adresse && <label style={etiquette}>Adresse<input style={champ} value={r.adresseLibre} onChange={e => maj({ adresseLibre: e.target.value })} placeholder={auto.adresse || 'Adresse du cabinet'} maxLength={140} /><small style={{ fontSize: 13, fontWeight: 400, color: 'var(--fg-3)' }}>Laisse vide pour afficher l’adresse du cabinet concerné par le document.</small></label>}
            <label style={etiquette}>Lignes en plus<textarea style={{ ...champ, resize: 'vertical' }} rows={3} value={r.complement} onChange={e => maj({ complement: e.target.value })} placeholder={'Podologie du sport\nSur rendez‑vous uniquement'} maxLength={300} /></label>
            <div style={etiquette}>Logo
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                {r.logo && <img src={r.logo} alt="Ton logo" style={{ maxHeight: 48, maxWidth: 120, border: '1px solid var(--line)', borderRadius: 6, padding: 4, background: '#fff' }} />}
                <label style={bouton}>{r.logo ? 'Changer' : 'Ajouter un logo'}
                  <input type="file" accept="image/*" style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} onChange={async e => {
                    const f = e.target.files?.[0]; e.target.value = ''
                    if (!f) return
                    try { maj({ logo: await reduire(f) }); setErreur('') } catch { setErreur('Cette image ne s’ouvre pas. Essaie un fichier PNG ou JPG.') }
                  }} />
                </label>
                {r.logo && <button type="button" style={bouton} onClick={() => maj({ logo: '' })}>Retirer</button>}
              </div>
              {erreur && <span role="alert" style={{ color: '#b3261e', fontWeight: 400 }}>{erreur}</span>}
            </div>
          </fieldset>
        </div>
        <div style={{ position: 'sticky', top: 16, display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', minHeight: 44 }}>
            <b style={{ fontSize: 15 }}>Aperçu {DOCUMENTS.find(d => d[0] === type)![1].toLowerCase()}</b>
            {cabinets.length > 1 && <select aria-label="Cabinet de l’aperçu" value={cab} onChange={e => setCab(Number(e.target.value))} style={{ ...champ, width: 'auto' }}>{cabinets.map((c, i) => <option key={i} value={i}>{c.nom || 'Cabinet ' + (i + 1)}</option>)}</select>}
          </div>
          <div ref={cadre} style={{ maxHeight: '70vh', overflow: 'auto', border: '1px solid var(--line)', borderRadius: 8, background: '#fff' }}>
            <div style={{ zoom: echelle }}><Exemple type={type} praticien={avecCabinets} cabinet={cabinet} /></div>
          </div>
        </div>
      </div>
    </div>
  )
}
