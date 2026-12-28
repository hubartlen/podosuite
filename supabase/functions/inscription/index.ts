// Crée le compte d'un confrère invité, sans dépendre d'un e-mail de confirmation.
// La base revérifie l'invitation et le RPPS (fonction handle_new_user) : ces contrôles servent aux messages.
import { createClient } from 'jsr:@supabase/supabase-js@2'

const entetes = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
}
const rep = (corps: unknown) => new Response(JSON.stringify(corps), { headers: entetes })
const erreur = (message: string) => rep({ erreur: message })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: entetes })
  try {
    const f = await req.json()
    const t = (v: unknown) => String(v ?? '').trim()
    const code = t(f.code), rpps = t(f.rpps), nom = t(f.nom).slice(0, 80), prenom = t(f.prenom).slice(0, 80), email = t(f.email).toLowerCase()
    const civilite = ['M.', 'Mme'].includes(t(f.civilite)) ? t(f.civilite) : ''
    const motDePasse = String(f.motDePasse ?? '')
    if (!nom || !prenom || !/^\S+@\S+\.\S+$/.test(email)) return erreur('Renseigne ton nom, ton prénom et un e-mail valide.')
    if (motDePasse.length < 10) return erreur('Choisis un mot de passe d’au moins 10 caractères.')

    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
    const { data: valable } = await admin.rpc('invitation_valide', { p_code: code })
    if (!valable) return erreur('Ce lien d’invitation a déjà servi ou a expiré. Demandes‑en un nouveau.')
    const { data: connu } = await admin.from('rpps_podologues').select('rpps').eq('rpps', rpps).maybeSingle()
    if (!connu) return erreur('Ce numéro RPPS n’est pas dans la liste des pédicures‑podologues.')

    const { error } = await admin.auth.admin.createUser({
      email, password: motDePasse, email_confirm: true,
      user_metadata: { nom, prenom, rpps, civilite, invitation: code },
    })
    if (error) {
      console.error('inscription', error.status, error.code)
      if (error.code === 'email_exists') return erreur('Un compte existe déjà avec cet e-mail. Connecte‑toi.')
      if (error.code === 'weak_password') return erreur('Ce mot de passe est trop simple. Choisis‑en un plus long.')
      return erreur('Le compte n’a pas pu être créé. Réessaie dans un instant.')
    }
    return rep({ ok: true })
  } catch {
    return erreur('Demande illisible. Recharge la page et réessaie.')
  }
})
