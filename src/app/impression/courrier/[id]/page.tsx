'use client'
import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import DocumentCourrier from '@/app/dashboard/courriers/document-courrier'

const un = (x: any) => (Array.isArray(x) ? x[0] : x)

export default function ImpressionCourrier() {
  const { id } = useParams() as { id: string }
  const router = useRouter()
  const [v, setV] = useState<any>(null)

  useEffect(() => {
    (async () => {
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { router.push('/auth/login'); return }
      const { data: co } = await supabase.from('courriers').select('*, patient:patients(*), cabinet:cabinets(id, nom, adresse)').eq('id', id).eq('praticien_id', session.user.id).single()
      if (!co) { router.push('/dashboard/courriers'); return }
      const { data: prat } = await supabase.from('praticiens').select('*, cabinets(id, nom, adresse, telephone)').eq('id', session.user.id).single()
      const patient = un(co.patient)
      setV({ co, prat, patient, cabinet: un(co.cabinet) })
      document.title = 'Courrier ' + (patient?.nom || '') + ' ' + co.date_courrier
    })()
  }, [id, router])

  if (!v) return <div style={{ padding: 40, color: '#6b6255', fontFamily: 'Inter, sans-serif' }}>Préparation du courrier…</div>
  const bouton: React.CSSProperties = { font: 'inherit', fontSize: 13.5, padding: '10px 16px', borderRadius: 10, border: '1px solid #e2dbd0', background: '#fff', color: '#4a3f35', textDecoration: 'none', cursor: 'pointer' }

  return (
    <div className="zone-impression" style={{ background: '#ece6dc', minHeight: '100vh', padding: '24px 16px 60px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, fontFamily: 'Inter, sans-serif' }}>
      <style>{`
        .zone-impression button:focus-visible,.zone-impression a:focus-visible{outline:2px solid #1a1410;outline-offset:2px}
        @media print {
          @page { size: A4; margin: 0 }
          html, body { margin: 0 !important; padding: 0 !important; background: #fff !important }
          .no-print { display: none !important }
          .zone-impression { padding: 0 !important; background: #fff !important; min-height: 0 !important; display: block !important }
          .cadre-feuille { box-shadow: none !important }
        }
      `}</style>
      <div className="no-print" style={{ width: 794, maxWidth: '100%', display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <a href={'/dashboard/courriers/' + id} style={bouton}>← Modifier</a>
        <button type="button" onClick={() => window.print()} style={{ ...bouton, background: '#1a1410', color: '#f5f2ee', border: 'none', fontWeight: 600 }}>Imprimer ou enregistrer en PDF</button>
      </div>
      <div className="cadre-feuille" style={{ boxShadow: '0 2px 14px rgba(26,20,16,.18)', maxWidth: '100%', overflowX: 'auto' }}>
        <DocumentCourrier c={v.co} patient={v.patient} praticien={v.prat} cabinet={v.cabinet} />
      </div>
    </div>
  )
}
