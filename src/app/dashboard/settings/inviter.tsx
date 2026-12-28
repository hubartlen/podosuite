'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'

const lien = (code: string) => window.location.origin + '/auth/register?invitation=' + code
const date = (d: string) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })

/* Visible seulement pour l'administrateur : un lien par confrère, valable 14 jours et une seule fois. */
export default function Inviter({ style, titre }: { style: React.CSSProperties; titre: React.CSSProperties }) {
  const [admin, setAdmin] = useState(false)
  const [liste, setListe] = useState<any[]>([])
  const [pour, setPour] = useState('')
  const [message, setMessage] = useState('')
  const bouton: React.CSSProperties = { minHeight: 44, padding: '0 16px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--fg)', font: 'inherit', fontSize: 14, fontWeight: 500, cursor: 'pointer' }

  const charger = async () => {
    const { data } = await createClient().from('invitations').select('id, code, pour, expire_le, utilisee_le').order('cree_le', { ascending: false }).limit(20)
    setListe(data || [])
  }
  useEffect(() => {
    (async () => {
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return
      const { data } = await supabase.from('acces').select('admin').eq('praticien_id', session.user.id).maybeSingle()
      if (data?.admin) { setAdmin(true); charger() }
    })()
  }, [])
  if (!admin) return null

  const partager = async (code: string) => {
    const url = lien(code)
    if (navigator.share && window.matchMedia('(max-width: 767px)').matches) {
      try { await navigator.share({ title: 'Invitation PODian', text: 'Voici ton lien pour créer ton compte PODian :', url }) } catch {}
      return
    }
    try { await navigator.clipboard.writeText(url); setMessage('Lien copié. Colle‑le dans un message à ton confrère.') } catch { setMessage(url) }
  }
  const creer = async () => {
    const { data, error } = await createClient().rpc('creer_invitation', { p_pour: pour })
    if (error || !data) { setMessage('Le lien n’a pas pu être créé : ' + (error?.message || 'réessaie')); return }
    setPour(''); setMessage('Lien créé.'); charger()
  }
  const annuler = async (id: string) => {
    if (!confirm('Annuler ce lien ? Il ne fonctionnera plus.')) return
    await createClient().from('invitations').delete().eq('id', id); setMessage('Lien annulé.'); charger()
  }

  return (
    <div style={style}>
      <h2 style={titre}>Inviter un confrère</h2>
      <p style={{ margin: '0 0 14px', fontSize: 14, color: 'var(--fg-2)', lineHeight: 1.5 }}>Il crée son propre compte, avec ses patients, ses tarifs et sa signature. Ni lui ni toi ne voyez les données de l’autre.</p>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <input value={pour} onChange={e => setPour(e.target.value)} placeholder="Nom du confrère" aria-label="Nom du confrère" style={{ flex: '1 1 200px', minHeight: 44, padding: '0 14px', border: '1px solid var(--line)', borderRadius: 8, font: 'inherit', background: 'var(--surface)', color: 'var(--fg)' }} />
        <button type="button" onClick={creer} style={{ ...bouton, background: 'var(--dark)', color: 'var(--on-dark)', borderColor: 'var(--dark)' }}>Créer un lien</button>
      </div>
      <p aria-live="polite" style={{ margin: '10px 0 0', fontSize: 14, color: 'var(--fg-2)', overflowWrap: 'anywhere' }}>{message}</p>
      {liste.map(i => {
        const expiree = !i.utilisee_le && new Date(i.expire_le) < new Date()
        return (
          <div key={i.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, padding: '12px 0', borderTop: '1px solid var(--line-2)', marginTop: 10 }}>
            <span style={{ flex: '1 1 160px', fontSize: 15 }}>{i.pour || 'Sans nom'}<small style={{ display: 'block', fontSize: 13, color: 'var(--fg-3)' }}>{i.utilisee_le ? 'Compte créé le ' + date(i.utilisee_le) : expiree ? 'Expiré' : 'Valable jusqu’au ' + date(i.expire_le)}</small></span>
            {!i.utilisee_le && !expiree && <button type="button" style={bouton} onClick={() => partager(i.code)}>Envoyer le lien</button>}
            {!i.utilisee_le && <button type="button" style={bouton} onClick={() => annuler(i.id)}>{expiree ? 'Retirer' : 'Annuler'}</button>}
          </div>
        )
      })}
    </div>
  )
}
