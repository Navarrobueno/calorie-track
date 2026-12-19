import nodemailer from 'nodemailer'
import {mkdir,writeFile} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'

export type SendMail = (to:string,subject:string,text:string)=>Promise<void>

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

export async function verifyMail(){
  await transport().verify()
}

export function mailer():SendMail {
  const env=process.env
  if(!env.SMTP_HOST || (!env.SMTP_USER && !env.SMTP_PASSWORD)){
    if(env.NODE_ENV==='production') throw Error('Configure SMTP_HOST em produção.')
    console.warn('SMTP ausente. E-mails de teste salvos apenas em .mail/ nesta máquina.')
    return async (to,subject,text)=>{
      await mkdir('.mail',{recursive:true,mode:0o700})
      await writeFile('.mail/'+Date.now()+'-'+randomUUID()+'.txt',
        'Para: '+to+'\nAssunto: '+subject+'\n\n'+text,{mode:0o600})
    }
  }
  const client=transport()
  const from=env.SMTP_FROM || {name:'CalorieTrack',address:env.SMTP_USER!}
  return async(to,subject,text)=>{
    await client.sendMail({from,to:{address:to,name:''},subject,text})
  }
}
