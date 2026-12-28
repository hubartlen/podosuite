import { NextResponse } from 'next/server'
import { compteConnecte } from '@/lib/serveur'
import { SIGNATURE_B64 } from '@/lib/signature'

/* Reprise unique : range la signature d'origine dans le profil de l'administrateur.
   À supprimer, avec src/lib/signature.ts, une fois la reprise faite. */
export async function POST(request: Request) {
  const c = await compteConnecte(request)
  if (!c) return NextResponse.json({ error: 'Non connecté' }, { status: 401 })
  const { data: acces } = await c.supabase.from('acces').select('admin').eq('praticien_id', c.user.id).maybeSingle()
  if (!acces?.admin) return NextResponse.json({ error: 'Non autorisé' }, { status: 403 })
  const { error } = await c.supabase.from('praticiens').update({ signature: SIGNATURE_B64 }).eq('id', c.user.id).is('signature', null)
  return error ? NextResponse.json({ error: error.message }, { status: 500 }) : NextResponse.json({ ok: true })
}
