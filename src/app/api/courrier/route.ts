import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { resumeBilan } from '@/lib/bilan-resume'
import { typeDe } from '@/lib/courriers'

export const maxDuration = 60
const MODELE = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5'

export async function POST(request: Request) {
  try {
    const token = request.headers.get('authorization')?.replace('Bearer ', '')
    if (!token) return NextResponse.json({ error: 'Non connecté' }, { status: 401 })
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false },
    })
    const { data: { user } } = await supabase.auth.getUser(token)
    if (!user) return NextResponse.json({ error: 'Session expirée, reconnecte-toi' }, { status: 401 })

    const { type, donnees, remarques, date_bilan, age, sexe, destinataire, consignes } = await request.json()
    const t = typeDe(type)
    const contexte: string[] = []
    if (donnees && typeof donnees === 'object' && Object.keys(donnees).length) contexte.push(resumeBilan(donnees, age ?? null, sexe ?? null))
    else contexte.push(`Patient : ${sexe === 'F' ? 'femme' : sexe === 'M' ? 'homme' : 'sexe non précisé'}${age !== null && age !== undefined ? `, ${age} ans` : ''}`)
    if (date_bilan) contexte.push(`Date du bilan : ${date_bilan}`)
    if (remarques && String(remarques).trim()) contexte.push(`Notes du bilan : ${remarques}`)
    if (destinataire && String(destinataire).trim()) contexte.push(`Destinataire : ${String(destinataire).replace(/\n+/g, ', ')}`)

    const prompt = `Tu es pédicure-podologue diplômé d'État et tu rédiges ${t.consigne}

Données disponibles :
${contexte.join('\n')}
${consignes && String(consignes).trim() ? `\nConsignes du praticien pour ce courrier (prioritaires) :\n${String(consignes).trim()}\n` : ''}
Style : courrier professionnel entre soignants, écrit à la première personne par le praticien (par exemple « J'ai reçu ce jour… », « Lors de mon examen, j'ai pu observer… », « Je lui ai réalisé… »), phrases claires, vocabulaire clinique précis sans jargon inutile, ton courtois et prudent. Désigne le patient une première fois par {patient} (exactement ce texte entre accolades, il sera remplacé par son nom), puis par « il » ou « elle » selon son sexe, ou par « le patient » si le sexe n'est pas précisé. Écris 3 à 6 paragraphes courts, séparés par une ligne vide. N'écris ni la formule d'appel (« Docteur, »), ni la formule de politesse finale, ni la signature : elles sont ajoutées automatiquement.

Règles : n'invente aucun constat absent des données ou des consignes, ne pose pas de diagnostic médical hors du champ podologique (formule les hypothèses avec prudence et laisse l'appréciation au médecin), ne cite aucun nom de médicament, ne prescris aucun examen toi-même.

Réponds UNIQUEMENT avec ce JSON, sans aucun texte avant ou après : {"objet":"…","corps":"…"}
L'objet fait moins de 80 caractères.`

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': process.env.ANTHROPIC_VALUE_KEY!, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: MODELE, max_tokens: 3000, messages: [{ role: 'user', content: prompt }] }),
    })
    if (!response.ok) {
      const detail = await response.text()
      console.error('Anthropic error:', detail)
      let message = ''
      try { message = JSON.parse(detail)?.error?.message || '' } catch {}
      return NextResponse.json({ error: 'Claude a refusé la demande (' + response.status + (message ? ', ' + message : '') + ')' }, { status: 502 })
    }
    const data = await response.json()
    const text = (data.content || []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('').replace(/```json|```/g, '').trim()
    let r: any = null
    const match = text.match(/\{[\s\S]*\}/)
    if (match) { try { r = JSON.parse(match[0]) } catch {} }
    if (!r) r = { objet: t.objet, corps: text }
    const corps = String(r.corps || '').trim()
      .replace(/^\s*(Docteur|Chère? confrère[^,\n]*|Madame, Monsieur)\s*,\s*\n+/i, '')
    if (!corps) return NextResponse.json({ error: 'Aucun texte proposé, ajoute des consignes et réessaie' }, { status: 422 })
    return NextResponse.json({ objet: String(r.objet || t.objet || '').trim(), corps })
  } catch (error: any) {
    console.error('Courrier error:', error)
    return NextResponse.json({ error: 'Erreur serveur (' + (error?.message || 'inconnue') + ')' }, { status: 500 })
  }
}
