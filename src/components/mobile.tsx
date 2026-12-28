'use client'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

/* Briques communes de la version téléphone. Les styles sont dans src/app/mobile.css. */

const REQUETE = '(max-width: 767px)'
const abonner = (f: () => void) => {
  const m = window.matchMedia(REQUETE)
  m.addEventListener('change', f)
  return () => m.removeEventListener('change', f)
}
export const useMobile = () => useSyncExternalStore(abonner, () => window.matchMedia(REQUETE).matches, () => false)

export const isoJour = (d: Date) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
const versDate = (s: string) => new Date(s + 'T12:00:00')
const plus = (s: string, n: number) => { const d = versDate(s); d.setDate(d.getDate() + n); return isoJour(d) }
const majuscule = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export const jourLong = (s: string) => {
  const auj = isoJour(new Date())
  const texte = versDate(s).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
  if (s === auj) return 'Aujourd’hui, ' + texte
  return majuscule(texte)
}

export function Feuille({ ouvert, onFermer, titre, children, pied }: { ouvert: boolean; onFermer: () => void; titre: string; children: React.ReactNode; pied?: React.ReactNode }) {
  const boite = useRef<HTMLDivElement>(null)
  const depart = useRef<number | null>(null)
  const fermerRef = useRef(onFermer)
  useEffect(() => { fermerRef.current = onFermer })

  // Quitter le champ actif d'abord : c'est la sortie du champ qui enregistre la saisie.
  const fermer = () => {
    (document.activeElement as HTMLElement | null)?.blur?.()
    fermerRef.current()
  }

  useEffect(() => {
    if (!ouvert) return
    const avant = document.activeElement as HTMLElement | null
    const defilement = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    boite.current?.focus()
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') fermer() }
    window.addEventListener('keydown', h)
    return () => {
      document.body.style.overflow = defilement
      window.removeEventListener('keydown', h)
      avant?.focus?.({ preventScroll: true })
    }
  }, [ouvert])

  if (!ouvert) return null
  const glisser = (y: number) => {
    if (depart.current === null || !boite.current) return
    boite.current.style.transform = `translateY(${Math.max(0, y - depart.current)}px)`
  }
  const lacher = (y: number) => {
    if (depart.current === null || !boite.current) return
    const d = y - depart.current
    depart.current = null
    boite.current.style.transform = ''
    if (d > 90) fermer()
  }
  return (
    <div className="m-voile" onClick={fermer}>
      <div ref={boite} className="m-feuille" role="dialog" aria-modal="true" aria-label={titre} tabIndex={-1} onClick={e => e.stopPropagation()}>
        <div className="m-feuille-tete"
          onTouchStart={e => { depart.current = e.touches[0].clientY }}
          onTouchMove={e => glisser(e.touches[0].clientY)}
          onTouchEnd={e => lacher(e.changedTouches[0].clientY)}>
          <i className="m-poignee" />
          <h2>{titre}</h2>
          <button className="m-ok" onClick={fermer}>Fermer</button>
        </div>
        <div className="m-feuille-corps">{children}</div>
        {pied && <div className="m-feuille-pied">{pied}</div>}
      </div>
    </div>
  )
}

export function Segments<T extends string>({ valeur, options, onChange, label }: { valeur: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="m-seg" role="group" aria-label={label}>
      {options.map(([k, l]) => <button key={k} aria-pressed={valeur === k} onClick={() => onChange(k)}>{l}</button>)}
    </div>
  )
}

export function Puces({ valeur, options, onChange, label }: { valeur: string; options: [string, string][]; onChange: (v: string) => void; label: string }) {
  return (
    <div className="m-puces" role="group" aria-label={label}>
      {options.map(([k, l]) => <button key={k} aria-pressed={valeur === k} onClick={() => onChange(k)}>{l}</button>)}
    </div>
  )
}

/* La semaine en haut de l'Agenda et du Journal : on touche un jour, on balaie pour changer de semaine. */
export function BandeSemaine({ jour, onJour, nombre }: { jour: string; onJour: (j: string) => void; nombre: (j: string) => number }) {
  const x0 = useRef<number | null>(null)
  const auj = isoJour(new Date())
  const lundi = plus(jour, -((versDate(jour).getDay() + 6) % 7))
  const jours = Array.from({ length: 7 }, (_, i) => plus(lundi, i))
  return (
    <div className="m-bande">
      <div className="m-bande-tete">
        <b>{majuscule(versDate(jour).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }))}</b>
        {jour !== auj && <button className="m-texte" onClick={() => onJour(auj)}>Aujourd’hui</button>}
        <button className="m-rond" aria-label="Semaine précédente" onClick={() => onJour(plus(jour, -7))}><Chevron sens="gauche" /></button>
        <button className="m-rond" aria-label="Semaine suivante" onClick={() => onJour(plus(jour, 7))}><Chevron /></button>
      </div>
      <div className="m-jours"
        onTouchStart={e => { x0.current = e.touches[0].clientX }}
        onTouchEnd={e => {
          if (x0.current === null) return
          const d = e.changedTouches[0].clientX - x0.current
          x0.current = null
          if (Math.abs(d) > 60) onJour(plus(jour, d < 0 ? 7 : -7))
        }}>
        {jours.map(j => {
          const n = nombre(j)
          const d = versDate(j)
          return (
            <button key={j} aria-current={j === jour ? 'date' : undefined} data-auj={j === auj} onClick={() => onJour(j)}
              aria-label={d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) + (n ? ', ' + n + ' rendez-vous' : '')}>
              <span>{d.toLocaleDateString('fr-FR', { weekday: 'short' }).slice(0, 3)}</span>
              <b>{d.getDate()}</b>
              <small>{n || ''}</small>
            </button>
          )
        })}
      </div>
    </div>
  )
}

export const Chevron = ({ sens = 'droite' }: { sens?: 'droite' | 'gauche' }) => (
  <svg className="m-chevron" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={sens === 'droite' ? 'M9 6l6 6-6 6' : 'M15 6l-6 6 6 6'} /></svg>
)

/* Document A4 mis à la largeur de l'écran, dans une feuille. */
export function FeuilleApercu({ ouvert, onFermer, children }: { ouvert: boolean; onFermer: () => void; children: React.ReactNode }) {
  const [echelle, setEchelle] = useState(0.42)
  useEffect(() => {
    const f = () => setEchelle((Math.min(window.innerWidth, 767) - 32) / 794)
    f()
    window.addEventListener('resize', f)
    return () => window.removeEventListener('resize', f)
  }, [])
  return <Feuille ouvert={ouvert} onFermer={onFermer} titre="Aperçu"><div className="m-doc" style={{ zoom: echelle }}>{children}</div></Feuille>
}

/* Bouton « Aperçu » flottant pour les pages dont l'aperçu latéral est masqué sur téléphone. */
export function BoutonApercu({ children }: { children: React.ReactNode }) {
  const mobile = useMobile()
  const [ouvert, setOuvert] = useState(false)
  if (!mobile) return null
  return (<>
    <button className="m-flottant" onClick={() => setOuvert(true)}>Aperçu</button>
    <FeuilleApercu ouvert={ouvert} onFermer={() => setOuvert(false)}>{children}</FeuilleApercu>
  </>)
}
