import { EXAMEN, POSTURE, MARCHE } from '@/lib/bilan-v2'

const plein = (v: any) => typeof v === 'string' && v.trim() !== ''

export function resumeBilan(d: any, age: number | null, sexe: string | null) {
  const L: string[] = []
  L.push(`Patient : ${sexe === 'F' ? 'femme' : sexe === 'M' ? 'homme' : 'sexe non précisé'}${age !== null && age !== undefined ? `, ${age} ans` : ''}`)
  const c = d.contexte || {}
  if (plein(c.profession)) L.push(`Profession : ${c.profession}`)
  if (plein(c.activite)) L.push(`Activité physique : ${c.activite}`)
  if (plein(c.chaussage)) L.push(`Chaussage habituel : ${c.chaussage}`)
  if (plein(c.pointure)) L.push(`Pointure : ${c.pointure}`)
  const m = d.motif || {}
  if (plein(m.texte)) L.push(`Motif de consultation : ${m.texte}`)
  if (plein(m.anciennete)) L.push(`Ancienneté : ${m.anciennete}`)
  if (plein(m.antecedents)) L.push(`Antécédents : ${m.antecedents}`)
  if (plein(m.suivis)) L.push(`Suivis en cours : ${m.suivis}`)
  if (plein(m.traitements)) L.push(`Traitements : ${m.traitements}`)
  if (plein(m.semelles_anterieures)) L.push(`Semelles antérieures : ${m.semelles_anterieures}`)
  ;(m.douleurs || []).forEach((p: any, i: number) => {
    L.push(`Douleur ${i + 1} : pied ${p.pied === 'G' ? 'gauche' : 'droit'}${plein(p.zone) ? `, ${p.zone}` : ''}${plein(p.moment) ? `, ${p.moment}` : ''}${p.eva !== '' && p.eva !== undefined ? `, EVA ${p.eva}/10` : ''}`)
  })
  const ex = d.examen || {}
  const lignesEx = EXAMEN.filter((k: any) => plein(ex[k.cle]?.G) || plein(ex[k.cle]?.D)).map((k: any) => {
    const e = ex[k.cle]
    const g = plein(e.G) ? `${e.G}${plein(e.precG) ? ` (${e.precG})` : ''}` : 'non évalué'
    const dr = plein(e.D) ? `${e.D}${plein(e.precD) ? ` (${e.precD})` : ''}` : 'non évalué'
    return `  ${k.libelle} : gauche ${g}, droit ${dr}`
  })
  if (lignesEx.length) L.push('Examen clinique :', ...lignesEx)
  if (plein(d.examen_remarques)) L.push(`Remarques d'examen : ${d.examen_remarques}`)
  const po = POSTURE.filter((k: any) => plein(d.posture?.[k.cle])).map((k: any) => `  ${k.libelle} : ${d.posture[k.cle]}`)
  if (po.length) L.push('Posture :', ...po)
  if (plein(d.posture_remarques)) L.push(`Remarques posturales : ${d.posture_remarques}`)
  const ma = MARCHE.filter((k: any) => plein(d.marche?.[k.cle])).map((k: any) => `  ${k.libelle} : ${d.marche[k.cle]}`)
  if (ma.length) L.push('Marche :', ...ma)
  if (plein(d.marche_remarques)) L.push(`Remarques sur la marche : ${d.marche_remarques}`)
  const s = d.semelles || {}
  const el = (s.elements || []).filter((e: any) => e.G || e.D).map((e: any) => `  ${e.libelle} : ${e.G && e.D ? 'des deux côtés' : e.G ? 'à gauche' : 'à droite'}${plein(e.valeur) ? `, ${e.valeur}` : ''}`)
  if (el.length) L.push('Orthèses plantaires réalisées :', ...el)
  if (plein(s.type)) L.push(`Type de semelle : ${s.type}`)
  if (plein(s.recouvrement)) L.push(`Recouvrement : ${s.recouvrement}`)
  if (plein(s.conseils)) L.push(`Conseils donnés au patient : ${s.conseils}`)
  if (plein(d.synthese)) L.push(`Synthèse du bilan : ${d.synthese}`)
  return L.join('\n')
}
