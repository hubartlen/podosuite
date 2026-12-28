import jsPDF from 'jspdf'
import { Facture, Patient } from '@/types'
import { enteteDe } from './entete'
import { formatImage, nomDe, signatureDe } from './praticien'

export function genererPDFFacture(facture: Facture, patient: Patient, praticien?: any, docExistant?: jsPDF): jsPDF {
  const doc = docExistant ? docExistant : new jsPDF({ unit: 'mm', format: 'a4' })
  if (docExistant) doc.addPage()
  const W = 210
  const ml = 20
  const mr = 20

  const e = enteteDe(praticien, 'facture', (facture as any).cabinet)
  const cabinetVille = String(e.ville).replace(/-/g, ' ').toUpperCase()

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.setTextColor(30, 30, 30)
  let y = 20
  for (const ligne of [e.nom, ...e.lignes]) { doc.text(ligne, ml, y); y += 5 }
  if (e.logo) {
    try {
      const { width, height } = doc.getImageProperties(e.logo)
      const k = Math.min(50 / width, 25 / height)
      doc.addImage(e.logo, formatImage(e.logo), W - mr - width * k, 16, width * k, height * k)
    } catch (err) { console.error('Logo :', err) }
  }

  y = 80
  const dateFmt = new Date(facture.date_facture).toLocaleDateString('fr-FR', {
    day: '2-digit', month: '2-digit', year: 'numeric'
  })
  doc.setFontSize(12)
  doc.text((cabinetVille ? cabinetVille + ', le ' : 'Le ') + dateFmt, W / 2, y, { align: 'center' })

  y = 105
  doc.setFontSize(20)
  doc.setFont('helvetica', 'bold')
  doc.text('FACTURE', W / 2, y, { align: 'center' })

  y = 125
  const civilite = patient.sexe === 'M' ? 'M.' : patient.sexe === 'F' ? 'Mme' : ''
  const ddnFmt = patient.date_naissance
    ? new Date(patient.date_naissance).toLocaleDateString('fr-FR')
    : null
  const neLe = ddnFmt ? (patient.sexe === 'M' ? `né le ${ddnFmt}` : `née le ${ddnFmt}`) : ''

  doc.setFontSize(13)
  doc.setFont('helvetica', 'bold')
  const patientLine = `${[civilite, patient.nom, patient.prenom].filter(Boolean).join(' ')}${neLe ? ' ' : ''}`
  const nameWidth = doc.getTextWidth(patientLine + neLe)
  doc.text(patientLine, ml, y)
  if (neLe) {
    const nameOnlyWidth = doc.getTextWidth(patientLine)
    doc.setFont('helvetica', 'normal')
    doc.text(neLe, ml + nameOnlyWidth, y)
  }
  doc.setDrawColor(30, 30, 30)
  doc.setLineWidth(0.3)
  doc.line(ml, y + 1, ml + nameWidth, y + 1)

  y = 145
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(12)
  facture.actes.forEach(acte => {
    const prix = (acte.quantite * acte.prix_unitaire).toFixed(0) + '€'
    doc.text(acte.designation, ml, y)
    doc.text(prix, W - mr, y, { align: 'right' })
    y += 7
  })

  y += 5
  if (facture.mention) {
    doc.text(facture.mention, ml, y)
  } else {
    const modeSimple = ['Espèces', 'Carte bancaire', 'Chèque'].includes(facture.mode_paiement)
    const rep = Array.isArray((facture as any).paiements) && (facture as any).paiements.length > 1 ? 'Réglé : ' + (facture as any).paiements.map((x: any) => x.mode + ' ' + Number(x.montant).toFixed(2).replace('.', ',') + ' €').join(' + ') : null
    doc.text(rep || (modeSimple ? 'Réglé ce jour' : facture.mode_paiement), ml, y)
  }

  // Signature
  const signature = signatureDe(praticien)
  if (signature) {
    try { doc.addImage(signature, formatImage(signature), W - mr - 50, 210, 40, 18) } catch (err) { console.error('Signature :', err) }
  }

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(11)
  doc.setTextColor(30, 30, 30)
  doc.text(nomDe(praticien), W - mr - 30, 232, { align: 'center' })

  doc.setDrawColor(200, 200, 200)
  doc.setLineWidth(0.2)
  doc.line(ml, 278, W - mr, 278)
  doc.setFontSize(7)
  doc.setTextColor(180, 180, 180)
  doc.text('Pédicure Podologue conventionné  ·  Dispensé de TVA — Art. 261-4-1° du CGI', W / 2, 283, { align: 'center' })

  return doc
}
