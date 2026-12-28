/* En-tête commun aux ordonnances, devis, courriers et bilans. Les factures ont leur propre mise en page. */
export default function EnTeteDocument({ e, taille = 20 }: { e: any; taille?: number }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 12.5, color: '#4a3f35', minWidth: 0 }}>
      {e.logo && <img src={e.logo} alt="" style={{ maxHeight: 64, maxWidth: 220, objectFit: 'contain', alignSelf: 'flex-start', marginBottom: 8 }} />}
      <div style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: taille, color: '#1a1410' }}>{e.nom}</div>
      {e.lignes.map((l: string, i: number) => <div key={i}>{l}</div>)}
    </div>
  )
}
