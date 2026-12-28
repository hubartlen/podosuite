import { NextResponse } from 'next/server'
import { compteConnecte, echapper as e } from '@/lib/serveur'
import { envoyer, peutEnvoyer } from '@/lib/courriel'

export async function POST(request: Request) {
  try {
    const c = await compteConnecte(request)
    if (!c) return NextResponse.json({ error: 'Session expirée, reconnecte-toi' }, { status: 401 })
    if (!await peutEnvoyer(c)) return NextResponse.json({ error: 'Envoi non autorisé pour ce compte' }, { status: 403 })
    const { to, bilan, patient, pdfBase64 } = await request.json()
    const { data: praticien } = await c.supabase.from('praticiens').select('*').eq('id', c.user.id).single()
    const date = new Date(bilan.date_bilan).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })
    await envoyer({
      praticien, to, sujet: `Bilan podologique du ${date}`,
      corps: `<p style="color:#1a1410;font-size:15px;margin:0 0 14px;">Bonjour ${e(patient.prenom)} ${e(patient.nom)},</p>
        <p style="color:#4a3f35;font-size:15px;line-height:1.5;margin:0 0 24px;">Veuillez trouver ci-joint votre bilan podologique du <strong>${e(date)}</strong>. N'hésitez pas à me contacter pour toute question concernant votre suivi.</p>`,
      piece: pdfBase64 ? { filename: `Bilan_${patient.nom}_${patient.prenom}_${bilan.date_bilan}.pdf`, content: pdfBase64 } : undefined,
    })
    return NextResponse.json({ success: true })
  } catch (err: any) {
    console.error('send-bilan error:', err?.message)
    return NextResponse.json({ error: 'L’e-mail n’a pas pu partir' }, { status: 500 })
  }
}
