'use client'
import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase'

const champ: React.CSSProperties = { width: '100%', minHeight: 48, padding: '0 14px', background: '#fff', border: '1px solid #d9dae5', borderRadius: 10, fontSize: 16, color: '#1b1d2e', fontFamily: 'inherit' }
const etiquette: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14, fontWeight: 500, color: '#3b3f5c' }

function Inscription() {
  const router = useRouter()
  const sp = useSearchParams()
  const [f, setF] = useState({ code: sp.get('invitation') || '', rpps: '', civilite: '', prenom: '', nom: '', email: '', motDePasse: '' })
  const [invitation, setInvitation] = useState<boolean | null>(null)
  const [rppsOk, setRppsOk] = useState<boolean | null>(null)
  const [voir, setVoir] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState('')
  const maj = (k: string, v: string) => setF(x => ({ ...x, [k]: v }))

  useEffect(() => {
    const code = f.code.trim()
    if (code.length < 20) { setInvitation(null); return }
    let actif = true
    createClient().rpc('invitation_valide', { p_code: code }).then(({ data }) => { if (actif) setInvitation(!!data) })
    return () => { actif = false }
  }, [f.code])

  useEffect(() => {
    const n = f.rpps.replace(/\D/g, '')
    if (n.length !== 11) { setRppsOk(null); return }
    let actif = true
    createClient().from('rpps_podologues').select('rpps').eq('rpps', n).maybeSingle().then(({ data }) => { if (actif) setRppsOk(!!data) })
    return () => { actif = false }
  }, [f.rpps])

  const creer = async (e: React.FormEvent) => {
    e.preventDefault()
    if (f.motDePasse.length < 10) { setErreur('Choisis un mot de passe d’au moins 10 caractères.'); return }
    setEnvoi(true); setErreur('')
    const supabase = createClient()
    const { data, error } = await supabase.functions.invoke('inscription', { body: { ...f, code: f.code.trim(), rpps: f.rpps.replace(/\D/g, '') } })
    if (error || data?.erreur) { setErreur(data?.erreur || 'Le compte n’a pas pu être créé. Vérifie ta connexion et réessaie.'); setEnvoi(false); return }
    const { error: connexion } = await supabase.auth.signInWithPassword({ email: f.email.trim(), password: f.motDePasse })
    router.push(connexion ? '/auth/login' : '/dashboard/settings?welcome=1')
  }

  const pret = invitation && rppsOk && f.civilite && f.nom && f.prenom && f.email && f.motDePasse && !envoi
  return (
    <main style={{ ['--font-display' as any]: '-apple-system, system-ui, Inter, sans-serif', minHeight: '100dvh', background: '#f4f4f7', color: '#1b1d2e', padding: '32px 16px 48px', fontFamily: '-apple-system, system-ui, Inter, sans-serif' }}>
      <form onSubmit={creer} style={{ width: '100%', maxWidth: 440, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div>
          <Link href="/" style={{ fontWeight: 700, color: '#1c1f3f', textDecoration: 'none', fontSize: 17 }}>PODian</Link>
          <h1 style={{ margin: '18px 0 6px', fontSize: 30, fontWeight: 700, letterSpacing: '-.02em', lineHeight: 1.15 }}>Créer ton compte</h1>
          <p style={{ margin: 0, fontSize: 16, lineHeight: 1.45, color: '#676b8a' }}>PODian est ouvert sur invitation aux pédicures‑podologues.</p>
        </div>

        {invitation ? <p style={{ margin: 0, padding: '12px 14px', borderRadius: 10, background: '#e3f1e7', color: '#1f5e37', fontSize: 15 }}>Invitation valable.</p> : (
          <label style={etiquette}>Code d’invitation
            <input style={champ} value={f.code} onChange={e => maj('code', e.target.value)} autoComplete="off" required />
            {invitation === false && <span role="alert" style={{ color: '#b3261e' }}>Ce code a déjà servi ou a expiré. Demandes‑en un nouveau à la personne qui t’a invité.</span>}
          </label>
        )}

        <label style={etiquette}>Numéro RPPS
          <input style={champ} value={f.rpps} onChange={e => maj('rpps', e.target.value)} inputMode="numeric" placeholder="11 chiffres" autoComplete="off" required />
          {rppsOk === true && <span style={{ color: '#1f5e37' }}>Numéro reconnu.</span>}
          {rppsOk === false && <span role="alert" style={{ color: '#b3261e' }}>Ce numéro n’est pas dans la liste des pédicures‑podologues.</span>}
        </label>
        <label style={etiquette}>Civilité
          <select style={champ} value={f.civilite} onChange={e => maj('civilite', e.target.value)} required><option value="">Choisir</option><option value="Mme">Madame</option><option value="M.">Monsieur</option></select>
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 12 }}>
          <label style={etiquette}>Prénom<input style={champ} value={f.prenom} onChange={e => maj('prenom', e.target.value)} autoComplete="given-name" required /></label>
          <label style={etiquette}>Nom<input style={champ} value={f.nom} onChange={e => maj('nom', e.target.value)} autoComplete="family-name" required /></label>
        </div>
        <label style={etiquette}>E‑mail professionnel<input type="email" style={champ} value={f.email} onChange={e => maj('email', e.target.value)} autoComplete="email" required /></label>
        <label style={etiquette}>Mot de passe
          <input type={voir ? 'text' : 'password'} style={champ} value={f.motDePasse} onChange={e => maj('motDePasse', e.target.value)} autoComplete="new-password" minLength={10} required />
          <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 400, color: '#676b8a' }}>10 caractères minimum
            <button type="button" onClick={() => setVoir(v => !v)} style={{ minHeight: 40, border: 'none', background: 'none', font: 'inherit', fontWeight: 600, color: '#1c1f3f', cursor: 'pointer' }}>{voir ? 'Masquer' : 'Afficher'}</button>
          </span>
        </label>

        <p style={{ margin: 0, padding: '12px 14px', borderRadius: 10, background: '#fdebd6', color: '#6b3a00', fontSize: 14, lineHeight: 1.45 }}>Version d’essai : utilise des patients fictifs. L’hébergement n’est pas encore certifié pour les données de santé (HDS).</p>
        {erreur && <p role="alert" style={{ margin: 0, color: '#b3261e', fontSize: 15 }}>{erreur}</p>}
        <button type="submit" disabled={!pret} style={{ minHeight: 50, border: 'none', borderRadius: 12, background: '#1c1f3f', color: '#fff', font: 'inherit', fontSize: 17, fontWeight: 600, cursor: 'pointer', opacity: pret ? 1 : .45 }}>{envoi ? 'Création…' : 'Créer mon compte'}</button>
        <p style={{ margin: 0, textAlign: 'center', fontSize: 15, color: '#676b8a' }}>Déjà un compte ? <Link href="/auth/login" style={{ color: '#1c1f3f', fontWeight: 600 }}>Se connecter</Link></p>
      </form>
    </main>
  )
}
export default function Page() { return <Suspense><Inscription /></Suspense> }
