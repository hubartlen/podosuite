// Connecteur MCP de PODian : permet à Claude de lire et de mettre à jour PODian directement.
// URL à ajouter comme connecteur personnalisé dans Claude : https://<domaine>/api/mcp/<PODIAN_MCP_TOKEN>
// Variables d'environnement (Vercel) : PODIAN_MCP_TOKEN, PODIAN_PRATICIEN_ID, SUPABASE_SERVICE_ROLE_KEY
import { timingSafeEqual } from 'crypto'
import { createClient } from '@supabase/supabase-js'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Json = Record<string, unknown>
type Outil = {
  name: string
  description: string
  inputSchema: Json
  run: (args: Json, ctx: { db: ReturnType<typeof admin>; praticienId: string }) => Promise<unknown>
}

const PROTOCOLES = ['2025-06-18', '2025-03-26', '2024-11-05']

function admin() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

function jetonValide(token: string) {
  const attendu = process.env.PODIAN_MCP_TOKEN || ''
  if (attendu.length < 32) return false
  const a = Buffer.from(token), b = Buffer.from(attendu)
  return a.length === b.length && timingSafeEqual(a, b)
}

const date = { type: 'string', description: 'Date au format AAAA-MM-JJ' }
const estDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const exiger = (cond: unknown, msg: string) => { if (!cond) throw new Error(msg) }

const OUTILS: Outil[] = [
  {
    name: 'journal_lire',
    description: "Lit les lignes du Journal (recettes) de PODian entre deux dates, avec patient, cabinet, actes, total, statut, présence et mode de paiement.",
    inputSchema: {
      type: 'object',
      properties: { date_debut: date, date_fin: date, cabinet: { type: 'string', description: 'Livry-Gargan ou Saint-Denis (facultatif)' } },
      required: ['date_debut', 'date_fin'],
    },
    async run(a, { db, praticienId }) {
      exiger(estDate(a.date_debut) && estDate(a.date_fin), 'date_debut et date_fin au format AAAA-MM-JJ')
      let q = db.from('factures')
        .select('id, date_facture, numero, patient_nom, cabinet, actes, total, statut, present, mode_paiement, source')
        .eq('praticien_id', praticienId).gte('date_facture', a.date_debut as string).lte('date_facture', a.date_fin as string)
        .order('date_facture').order('cle_import').limit(1000)
      if (typeof a.cabinet === 'string' && a.cabinet) q = q.eq('cabinet', a.cabinet)
      const { data, error } = await q
      if (error) throw new Error(error.message)
      return data
    },
  },
  {
    name: 'journal_resume',
    description: "Totaux du Journal entre deux dates, par cabinet : nombre de lignes payées et annulées, chiffre d'affaires encaissé.",
    inputSchema: { type: 'object', properties: { date_debut: date, date_fin: date }, required: ['date_debut', 'date_fin'] },
    async run(a, { db, praticienId }) {
      exiger(estDate(a.date_debut) && estDate(a.date_fin), 'date_debut et date_fin au format AAAA-MM-JJ')
      const { data, error } = await db.from('factures').select('cabinet, statut, total')
        .eq('praticien_id', praticienId).gte('date_facture', a.date_debut as string).lte('date_facture', a.date_fin as string).limit(10000)
      if (error) throw new Error(error.message)
      const parCabinet: Record<string, { payees: number; annulees: number; ca: number }> = {}
      for (const f of data || []) {
        const c = (parCabinet[f.cabinet || '—'] ||= { payees: 0, annulees: 0, ca: 0 })
        if (f.statut === 'annulee') c.annulees++
        else { c.payees++; c.ca += Number(f.total) || 0 }
      }
      return parCabinet
    },
  },
  {
    name: 'journal_modifier_ligne',
    description: "Modifie une ligne du Journal : mode de paiement, statut (payee ou annulee) ou présence. Ne touche à rien d'autre.",
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: "id de la ligne (donné par journal_lire)" },
        mode_paiement: { type: 'string', enum: ['Carte bancaire', 'Espèces', 'Chèque', 'Virement', 'Tiers payant'] },
        statut: { type: 'string', enum: ['payee', 'annulee'] },
        present: { type: 'boolean' },
      },
      required: ['id'],
    },
    async run(a, { db, praticienId }) {
      const maj: Json = {}
      if (typeof a.mode_paiement === 'string') maj.mode_paiement = a.mode_paiement
      if (a.statut === 'payee' || a.statut === 'annulee') maj.statut = a.statut
      if (typeof a.present === 'boolean') maj.present = a.present
      if (maj.statut === 'annulee') maj.present = null
      exiger(Object.keys(maj).length, 'Rien à modifier')
      const { data, error } = await db.from('factures').update(maj)
        .eq('id', a.id as string).eq('praticien_id', praticienId).select('id, date_facture, patient_nom, statut, present, mode_paiement')
      if (error) throw new Error(error.message)
      exiger(data && data.length, 'Ligne introuvable')
      return data![0]
    },
  },
  {
    name: 'synchroniser_doctolib',
    description: "Crée ou actualise les lignes du Journal à partir des rendez-vous Doctolib (une ligne par patient et par jour, tarif selon le motif). Ne modifie jamais une ligne retouchée à la main.",
    inputSchema: {
      type: 'object',
      properties: {
        days: { type: 'array', items: date, description: 'Jours couverts' },
        appts: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              agenda: { type: 'number' }, motive: { type: 'number' }, motive_name: { type: 'string' },
              start: { type: 'string' }, last: { type: 'string' }, first: { type: 'string' }, status: { type: 'string' },
            },
            required: ['agenda', 'start', 'last', 'status'],
          },
        },
      },
      required: ['days', 'appts'],
    },
    async run(a, { db, praticienId }) {
      exiger(Array.isArray(a.days) && (a.days as unknown[]).every(estDate), 'days : liste de dates AAAA-MM-JJ')
      exiger(Array.isArray(a.appts), 'appts : liste de rendez-vous')
      const { data, error } = await db.rpc('sync_doctolib', { p: { praticien_id: praticienId, days: a.days, appts: a.appts } })
      if (error) throw new Error(error.message)
      return data
    },
  },
  {
    name: 'motifs_lister',
    description: 'Liste la correspondance motif Doctolib → acte et tarif du Journal, par cabinet.',
    inputSchema: { type: 'object', properties: {} },
    async run(_a, { db }) {
      const { data, error } = await db.from('doctolib_motifs').select('*').order('cabinet').order('prix', { ascending: false })
      if (error) throw new Error(error.message)
      return data
    },
  },
  {
    name: 'motif_definir',
    description: "Ajoute ou modifie la correspondance d'un motif Doctolib (acte et prix inscrits au Journal).",
    inputSchema: {
      type: 'object',
      properties: {
        visit_motive_id: { type: 'number' }, agenda_id: { type: 'number', description: '2706602 = Livry-Gargan, 2446321 = Saint-Denis' },
        motif_doctolib: { type: 'string' }, cabinet: { type: 'string', enum: ['Livry-Gargan', 'Saint-Denis'] },
        designation: { type: 'string' }, prix: { type: 'number' }, ignore: { type: 'boolean' },
      },
      required: ['visit_motive_id', 'agenda_id', 'cabinet', 'designation', 'prix'],
    },
    async run(a, { db }) {
      exiger(typeof a.prix === 'number' && a.prix >= 0, 'prix invalide')
      const { data, error } = await db.from('doctolib_motifs').upsert({
        visit_motive_id: a.visit_motive_id, agenda_id: a.agenda_id, motif_doctolib: a.motif_doctolib ?? null,
        cabinet: a.cabinet, designation: a.designation, prix: a.prix, ignore: a.ignore === true,
      }).select()
      if (error) throw new Error(error.message)
      return data
    },
  },
  {
    name: 'patients_chercher',
    description: 'Cherche des patients dans PODian par nom ou prénom (20 résultats au plus).',
    inputSchema: { type: 'object', properties: { q: { type: 'string' } }, required: ['q'] },
    async run(a, { db, praticienId }) {
      const q = String(a.q || '').replace(/[%,()]/g, ' ').trim()
      exiger(q.length >= 2, 'Au moins 2 caractères')
      const { data, error } = await db.from('patients').select('id, nom, prenom, date_naissance, telephone')
        .eq('praticien_id', praticienId).or(`nom.ilike.%${q}%,prenom.ilike.%${q}%`).limit(20)
      if (error) throw new Error(error.message)
      return data
    },
  },
]

function reponse(id: unknown, result: unknown) { return { jsonrpc: '2.0', id, result } }
function erreur(id: unknown, code: number, message: string) { return { jsonrpc: '2.0', id: id ?? null, error: { code, message } } }

async function traiter(msg: Json, ctx: { db: ReturnType<typeof admin>; praticienId: string }) {
  const { id, method, params } = msg as { id?: unknown; method?: string; params?: Json }
  if (id === undefined || id === null) return null // notification
  switch (method) {
    case 'initialize': {
      const demande = String((params as Json)?.protocolVersion || '')
      return reponse(id, {
        protocolVersion: PROTOCOLES.includes(demande) ? demande : PROTOCOLES[0],
        capabilities: { tools: {} },
        serverInfo: { name: 'podian', version: '1.0.0' },
        instructions: "PODian : logiciel du cabinet de pédicurie-podologie d'Arthur Le Neué (Livry-Gargan, Saint-Denis). Données de santé confidentielles.",
      })
    }
    case 'ping':
      return reponse(id, {})
    case 'tools/list':
      return reponse(id, { tools: OUTILS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) })
    case 'tools/call': {
      const nom = String((params as Json)?.name || '')
      const outil = OUTILS.find(o => o.name === nom)
      if (!outil) return erreur(id, -32602, 'Outil inconnu : ' + nom)
      try {
        const res = await outil.run(((params as Json)?.arguments as Json) || {}, ctx)
        return reponse(id, { content: [{ type: 'text', text: JSON.stringify(res) }] })
      } catch (e) {
        return reponse(id, { content: [{ type: 'text', text: (e as Error).message }], isError: true })
      }
    }
    default:
      return erreur(id, -32601, 'Méthode non prise en charge : ' + method)
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  if (!jetonValide(token)) return new Response('Not found', { status: 404 })
  const praticienId = process.env.PODIAN_PRATICIEN_ID
  if (!praticienId || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return Response.json(erreur(null, -32603, 'Connecteur PODian non configuré'), { status: 500 })
  }
  let corps: unknown
  try { corps = await request.json() } catch { return Response.json(erreur(null, -32700, 'JSON invalide'), { status: 400 }) }
  const ctx = { db: admin(), praticienId }
  if (Array.isArray(corps)) {
    const res = (await Promise.all(corps.map(m => traiter(m as Json, ctx)))).filter(Boolean)
    return res.length ? Response.json(res) : new Response(null, { status: 202 })
  }
  const res = await traiter(corps as Json, ctx)
  return res ? Response.json(res) : new Response(null, { status: 202 })
}

export async function GET() {
  return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'POST' } })
}

export async function DELETE() {
  return new Response(null, { status: 204 })
}
