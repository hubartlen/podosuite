export type TypeCourrier = { cle: string; lib: string; desc: string; destinataire: string; appel: string; objet: string; politesse: string; consigne: string }

const POL_MED = "Je vous remercie de l'attention que vous porterez à ce courrier et vous prie d'agréer, Docteur, l'expression de mes salutations distinguées."
const POL_CONF = "Je vous remercie par avance pour votre prise en charge et vous prie de croire, cher confrère, à l'expression de mes salutations confraternelles."

export const TYPES_COURRIER: TypeCourrier[] = [
  { cle: 'medecin_bilan', lib: 'Compte rendu au médecin', desc: 'Après un bilan : constats, semelles réalisées, conseils et suivi.', destinataire: 'Docteur\nMédecin traitant', appel: 'Docteur,', objet: 'Compte rendu de bilan podologique', politesse: POL_MED,
    consigne: "un courrier de compte rendu adressé au médecin traitant après un bilan podologique : motif de consultation, constats de l'examen clinique, de la posture et de la marche, orthèses plantaires réalisées et objectif de chaque élément, conseils donnés au patient et suivi prévu." },
  { cle: 'avis', lib: "Demande d'avis médical", desc: 'Un constat à faire explorer : inégalité de longueur, attitude scoliotique, trouble vasculaire…', destinataire: 'Docteur\nMédecin traitant', appel: 'Docteur,', objet: "Demande d'avis", politesse: POL_MED,
    consigne: "un courrier demandant l'avis du médecin sur un constat qui dépasse le champ podologique ou mérite d'être exploré (par exemple une suspicion d'inégalité de longueur des membres inférieurs, une attitude scoliotique, un trouble vasculaire ou neurologique) : exposer les éléments observés, formuler l'hypothèse avec prudence, préciser ce qui a déjà été fait au cabinet et terminer par une question ouverte au médecin." },
  { cle: 'examen', lib: "Proposition d'examen", desc: 'Suggérer au médecin une radiographie, un mycogramme, un écho-doppler…', destinataire: 'Docteur\nMédecin traitant', appel: 'Docteur,', objet: "Proposition d'examen complémentaire", politesse: POL_MED,
    consigne: "un courrier au médecin expliquant pourquoi un examen complémentaire paraît utile (par exemple une radiographie, un mycogramme, un écho-doppler), à partir des constats faits au cabinet, en précisant clairement que la prescription relève de son appréciation." },
  { cle: 'adressage', lib: "Lettre d'adressage", desc: 'Recommander le patient à un confrère : kiné, dermatologue, diabétologue, orthopédiste…', destinataire: '', appel: 'Cher confrère,', objet: 'Adressage de patient', politesse: POL_CONF,
    consigne: "une lettre d'adressage recommandant le patient à un autre professionnel de santé (kinésithérapeute, médecin du sport, dermatologue, diabétologue, chirurgien orthopédiste…) : motif de l'adressage, éléments utiles du bilan, prise en charge déjà réalisée et ce qui est attendu du confrère." },
  { cle: 'diabete', lib: 'Compte rendu pied diabétique', desc: 'Grade de risque, constats, soins et séances de prévention.', destinataire: 'Docteur\nMédecin traitant', appel: 'Docteur,', objet: 'Bilan podologique, patient diabétique', politesse: POL_MED,
    consigne: "un compte rendu au médecin traitant ou au diabétologue après un bilan du pied diabétique : grade de risque podologique, constats (sensibilité, pouls, déformations, hyperkératoses, troubles unguéaux, plaies), soins réalisés, nombre de séances de prévention prévues, conseils d'hygiène et de chaussage donnés." },
  { cle: 'libre', lib: 'Courrier libre', desc: 'Une page à ton en-tête, à rédiger toi-même ou avec Claude.', destinataire: '', appel: 'Madame, Monsieur,', objet: '', politesse: "Je vous prie d'agréer, Madame, Monsieur, l'expression de mes salutations distinguées.",
    consigne: 'un courrier professionnel conforme aux consignes du praticien.' },
]

export const typeDe = (cle: string) => TYPES_COURRIER.find(t => t.cle === cle) || TYPES_COURRIER[TYPES_COURRIER.length - 1]
export const nomPatient = (p: any) => [p?.sexe === 'M' ? 'M.' : p?.sexe === 'F' ? 'Mme' : '', p?.nom ? String(p.nom).toUpperCase() : '', p?.prenom].filter(Boolean).join(' ')
