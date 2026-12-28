'use client'
import { useState } from 'react'

/* Réduit la photo de la signature et la garde en PNG, prête pour tous les documents. */
function preparer(fichier: File): Promise<string> {
  return new Promise((ok, ko) => {
    const img = new Image()
    img.onload = () => {
      const r = Math.min(1, 700 / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.max(1, Math.round(img.width * r)); c.height = Math.max(1, Math.round(img.height * r))
      const x = c.getContext('2d')!
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(img.src)
      const png = c.toDataURL('image/png')
      ok(png.length < 450000 ? png : c.toDataURL('image/jpeg', 0.85))
    }
    img.onerror = () => ko(new Error('Image illisible'))
    img.src = URL.createObjectURL(fichier)
  })
}

export default function ChampSignature({ valeur, onChange }: { valeur: string; onChange: (v: string) => void }) {
  const [erreur, setErreur] = useState('')
  const bouton: React.CSSProperties = { minHeight: 44, padding: '0 16px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--fg)', fontSize: 14, fontWeight: 500, cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 14, marginTop: 20 }}>
      <div style={{ width: 160, height: 80, border: '1px solid var(--line)', borderRadius: 8, background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, color: 'var(--fg-3)' }}>
        {valeur ? <img src={valeur} alt="Ta signature" style={{ maxWidth: '90%', maxHeight: '90%' }} /> : 'Pas de signature'}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <label style={bouton}>{valeur ? 'Changer la signature' : 'Ajouter ma signature'}
            <input type="file" accept="image/*" style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} onChange={async e => {
              const f = e.target.files?.[0]; e.target.value = ''
              if (!f) return
              try { onChange(await preparer(f)); setErreur('') } catch { setErreur('Cette image ne s’ouvre pas. Essaie une photo JPG ou PNG.') }
            }} />
          </label>
          {valeur && <button type="button" style={bouton} onClick={() => onChange('')}>Retirer</button>}
        </div>
        <span style={{ fontSize: 13, color: erreur ? '#b3261e' : 'var(--fg-3)' }}>{erreur || 'Signe sur une feuille blanche, puis prends‑la en photo de près. Pense à enregistrer.'}</span>
      </div>
    </div>
  )
}
