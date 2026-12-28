import nodemailer from 'nodemailer'
import { echapper } from '@/lib/serveur'
import { nomDe, signatureDe } from '@/lib/praticien'

const transport = nodemailer.createTransport({ service: 'gmail', auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_PASS } })

/* Seuls les comptes autorisés envoient depuis la boîte du serveur : les autres passent par leur messagerie. */
export async function peutEnvoyer(c: { supabase: any; user: any }) {
  const { data } = await c.supabase.from('acces').select('envoi_email').eq('praticien_id', c.user.id).maybeSingle()
  return !!data?.envoi_email
}

export async function envoyer({ praticien, to, sujet, corps, piece }: { praticien: any; to: string; sujet: string; corps: string; piece?: { filename: string; content: string } }) {
  const nom = nomDe(praticien)
  const signature = signatureDe(praticien)
  const e = echapper
  await transport.sendMail({
    from: { name: 'Cabinet ' + nom, address: process.env.GMAIL_USER! }, to, subject: `${sujet} — Cabinet ${nom}`,
    html: `<!DOCTYPE html><html lang="fr"><body style="margin:0;padding:0;background:#f5f2ee;font-family:Arial,sans-serif;">
<div style="max-width:580px;margin:32px auto;background:#fff;border-radius:8px;overflow:hidden;border:1px solid #e2dbd0;">
  <div style="background:#1a1410;padding:28px 32px;"><div style="font-family:Georgia,serif;font-size:22px;color:#c8b89a;">Cabinet de Podologie</div><div style="font-size:13px;color:#9b8f7e;margin-top:4px;">${e(nom)}, ${e(praticien.titre)}</div></div>
  <div style="padding:28px 32px;">${corps}
    <div style="border-top:1px solid #e2dbd0;padding-top:20px;">
      ${signature ? '<img src="cid:signature" alt="Signature" style="max-height:72px;max-width:200px;display:block;margin-bottom:12px;" />' : ''}
      <div style="font-size:14px;font-weight:bold;color:#1a1410;">${e(nom)}</div><div style="font-size:13px;color:#4a3f35;margin-top:2px;">${e(praticien.titre)}</div>
    </div>
  </div>
</div></body></html>`,
    attachments: [
      ...(signature ? [{ filename: 'signature.png', cid: 'signature', content: signature.split(',')[1], encoding: 'base64' as const }] : []),
      ...(piece ? [{ ...piece, encoding: 'base64' as const }] : []),
    ],
  })
}
