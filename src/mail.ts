import nodemailer from 'nodemailer'
import {mkdir,writeFile} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'

// Define o contrato comum para entrega por SMTP, gravação local e simulação nos testes.
export type SendMail = (to:string,subject:string,text:string)=>Promise<void>

/** Valida as credenciais e configura o transporte SMTP com TLS direto ou STARTTLS conforme a porta. */
function transport() {
  const env=process.env
  if(!env.SMTP_HOST || !env.APP_URL || !env.SMTP_USER || !env.SMTP_PASSWORD)
    throw Error('Complete as configurações de SMTP e APP_URL.')
  const port=Number(env.SMTP_PORT||587)
  const pass=env.SMTP_HOST==='smtp.gmail.com'?env.SMTP_PASSWORD.replace(/\s/g,''):env.SMTP_PASSWORD
  return nodemailer.createTransport({
    host:env.SMTP_HOST,port,secure:port===465,requireTLS:true,
    auth:{user:env.SMTP_USER,pass},
    connectionTimeout:10000,greetingTimeout:10000,socketTimeout:15000
  })
}

/** Testa a conexão e a autenticação do remetente sem enviar mensagens. */
export async function verifyMail(){
  await transport().verify()
}

/** Escolhe como entregar os e-mails de cadastro e recuperação conforme o ambiente. */
export function mailer():SendMail {
  const env=process.env
  if(!env.SMTP_HOST || (!env.SMTP_USER && !env.SMTP_PASSWORD)){
    if(env.NODE_ENV==='production') throw Error('Configure SMTP_HOST em produção.')
    console.warn('SMTP ausente. E-mails de teste salvos apenas em .mail/ nesta máquina.')
    // Grava a mensagem em arquivo privado para permitir testes locais sem uma conta SMTP.
    return async (to,subject,text)=>{
      await mkdir('.mail',{recursive:true,mode:0o700})
      await writeFile('.mail/'+Date.now()+'-'+randomUUID()+'.txt',
        'Para: '+to+'\nAssunto: '+subject+'\n\n'+text,{mode:0o600})
    }
  }
  const client=transport()
  const from=env.SMTP_FROM || {name:'CalorieTrack',address:env.SMTP_USER!}
  // Envia a mensagem de texto pelo servidor SMTP usando o remetente configurado.
  return async(to,subject,text)=>{
    await client.sendMail({from,to:{address:to,name:''},subject,text})
  }
}
