import { createClient } from '@/lib/supabase'

export const signatureDe = (p: any): string | null => (String(p?.signature || '').startsWith('data:image/') ? p.signature : null)
export const nomDe = (p: any) => [p?.prenom, p?.nom].filter(Boolean).join(' ')
/* « Monsieur Untel » sur les factures ; le nom seul tant que la civilité n'est pas renseignée. */
export const nomCivil = (p: any) => (p?.civilite === 'M.' ? 'Monsieur ' : p?.civilite === 'Mme' ? 'Madame ' : '') + nomDe(p)
export const adresseDe = (p: any) => [p?.adresse, p?.code_postal, p?.ville].filter(Boolean).join(' ')
/* jsPDF a besoin du format réel de l'image, pas de celui annoncé. */
export const formatImage = (data: string) => (data.split(',')[1]?.startsWith('/9j/') ? 'JPEG' : 'PNG')

export async function chargerPraticien() {
  const supabase = createClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return null
  const { data } = await supabase.from('praticiens').select('*, cabinets(id, nom, adresse, telephone)').eq('id', session.user.id).single()
  return data
}

/* Envoi au patient : par la boîte du cabinet si le compte y a droit, sinon depuis la messagerie du praticien. */
export async function envoyerDocument({ route, corps, doc, fichier, to, sujet, texte }: { route: string; corps: any; doc: any; fichier: string; to: string; sujet: string; texte: string }): Promise<'envoye' | 'messagerie'> {
  const supabase = createClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) throw new Error('Session expirée, reconnecte-toi')
  const { data: acces } = await supabase.from('acces').select('envoi_email').eq('praticien_id', session.user.id).maybeSingle()
  if (acces?.envoi_email) {
    const res = await fetch(route, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
      body: JSON.stringify({ ...corps, to, pdfBase64: doc.output('datauristring').split(',')[1] }),
    })
    if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error((d as any).error || 'échec') }
    return 'envoye'
  }
  doc.save(fichier)
  window.location.href = 'mailto:' + encodeURIComponent(to) + '?subject=' + encodeURIComponent(sujet) + '&body=' + encodeURIComponent(texte)
  return 'messagerie'
}
