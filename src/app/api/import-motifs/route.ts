import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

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

    const { image, mediaType, cabinetId } = await request.json()
    if (!image || !cabinetId) return NextResponse.json({ error: 'Capture ou cabinet manquant' }, { status: 400 })
    const { data: tarifs } = await supabase.from('tarifs').select('designation').eq('cabinet_id', cabinetId).order('ordre')
    const liste = (tarifs || []).map((t: any) => `- "${t.designation}"`).join('\n') || '(aucun acte enregistré)'

    const prompt = `Cette capture montre la liste des motifs de consultation d'un pédicure-podologue dans les paramètres de Doctolib. Chaque ligne contient une pastille de couleur, le nom du motif et une durée.

Pour chaque motif entièrement lisible, donne :
- "motif" : le nom exact tel qu'il est écrit
- "couleur" : le nom simple de la couleur de la pastille en français, en précisant la nuance quand deux pastilles se ressemblent (exemples : bleu, bleu clair, rouge, gris clair, vert, violet, violet foncé, rose, jaune, orange)
- "hex" : le code couleur hexadécimal le plus proche de la pastille, au format #RRGGBB
- "duree" : la durée telle qu'elle est écrite
- "tarif" : la désignation EXACTE, recopiée à l'identique, de l'acte de la liste ci-dessous qui correspond à ce motif (même acte, même si le nom diffère un peu, par exemple « Soins de pédicurie » correspond à « Soin de pédicurie », un examen clinique avec bilan et semelles correspond à un bilan avec paire de semelles, une remise de semelles correspond à une remise de semelles). Mets "" s'il n'y a pas d'équivalent clair, ne force jamais une correspondance.

Actes enregistrés dans le logiciel :
${liste}

Réponds UNIQUEMENT avec ce JSON, sans aucun texte avant ou après :
{"motifs":[{"motif":"...","couleur":"...","hex":"#000000","duree":"30 min","tarif":""}]}`

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': process.env.ANTHROPIC_VALUE_KEY!, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: MODELE, max_tokens: 3000,
        messages: [{ role: 'user', content: [
          { type: 'image', source: { type: 'base64', media_type: mediaType || 'image/jpeg', data: image } },
          { type: 'text', text: prompt },
        ] }],
      }),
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
    const match = text.match(/\{[\s\S]*\}/)
    let r: any = null
    if (match) { try { r = JSON.parse(match[0]) } catch {} }
    if (!r || !Array.isArray(r.motifs)) return NextResponse.json({ error: 'Capture illisible, essaie avec une capture plus nette' }, { status: 422 })
    const valides = new Set((tarifs || []).map((t: any) => t.designation))
    const motifs = r.motifs
      .filter((m: any) => m && String(m.motif || '').trim())
      .map((m: any) => ({
        motif: String(m.motif).trim(),
        couleur: String(m.couleur || '').trim(),
        hex: /^#[0-9a-f]{6}$/i.test(String(m.hex || '')) ? String(m.hex).toUpperCase() : '',
        duree: String(m.duree || '').trim(),
        tarif: valides.has(m.tarif) ? m.tarif : '',
      }))
    return NextResponse.json({ motifs })
  } catch (error: any) {
    console.error('Import motifs error:', error)
    return NextResponse.json({ error: 'Erreur serveur (' + (error?.message || 'inconnue') + ')' }, { status: 500 })
  }
}
