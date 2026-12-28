import { nomCivil, nomDe } from '@/lib/praticien'

export type TypeDocument = 'facture' | 'ordonnance' | 'devis' | 'courrier' | 'bilan'
export const DOCUMENTS: [TypeDocument, string][] = [['facture', 'Factures'], ['ordonnance', 'Ordonnances'], ['devis', 'Devis'], ['courrier', 'Courriers'], ['bilan', 'Bilans']]

export type Reglage = {
  nom: string; titre: string; adresseLibre: string; complement: string; logo: string
  adresse: boolean; telephone: boolean; email: boolean; rpps: boolean; am: boolean; siret: boolean
}
export const REGLAGE_DEFAUT: Reglage = { nom: '', titre: '', adresseLibre: '', complement: '', logo: '', adresse: true, telephone: true, email: true, rpps: true, am: true, siret: false }
/* entetes = { commun, facture?, ordonnance?, … } : un document sans réglage propre suit « commun ». */
export type Entetes = Partial<Record<'commun' | TypeDocument, Partial<Reglage>>>

const memeNom = (a: any, b: any) => String(a || '').toLowerCase().replace(/[^a-z]/g, '') === String(b || '').toLowerCase().replace(/[^a-z]/g, '')

/* L'en-tête d'un document : réglages du praticien, complétés par son profil et par le cabinet concerné. */
export function enteteDe(praticien: any, type: TypeDocument, cabinet?: any) {
  const entetes: Entetes = praticien?.entetes || {}
  const r: Reglage = { ...REGLAGE_DEFAUT, ...(entetes[type] || entetes.commun || {}) }
  const nomCabinet = typeof cabinet === 'string' ? cabinet : cabinet?.nom
  const cab = (praticien?.cabinets || []).find((c: any) => (cabinet?.id && c.id === cabinet.id) || (nomCabinet && memeNom(c.nom, nomCabinet))) || (typeof cabinet === 'object' ? cabinet : null)
  const profil = [praticien?.adresse, [praticien?.code_postal, praticien?.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ')
  const nom = r.nom.trim() || (type === 'facture' ? nomCivil(praticien) : nomDe(praticien))
  const titre = r.titre.trim() || praticien?.titre || 'Pédicure-Podologue D.E.'
  const adresse = r.adresse ? r.adresseLibre.trim() || cab?.adresse || profil : ''
  const telephone = r.telephone ? cab?.telephone || praticien?.telephone || '' : ''
  const email = r.email ? praticien?.email || '' : ''
  const numeros = [
    r.rpps && praticien?.rpps && 'N° RPPS : ' + praticien.rpps,
    r.am && praticien?.am && 'N° AM : ' + praticien.am,
    r.siret && praticien?.siret && 'SIRET : ' + praticien.siret,
  ].filter(Boolean) as string[]
  const complement = r.complement.split('\n').map(x => x.trim()).filter(Boolean).slice(0, 4)
  return { nom, titre, adresse, telephone, email, numeros, complement, logo: r.logo.startsWith('data:image/') ? r.logo : '', lignes: [titre, adresse, telephone, email, ...numeros, ...complement].filter(Boolean), ville: nomCabinet || praticien?.ville || '' }
}
