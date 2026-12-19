import 'dotenv/config'
import {connect} from './db'
import {createApp} from './app'
import {mailer} from './mail'
import {startLocalMysql} from './local-mysql'
import {spawn} from 'node:child_process'

/** Abre a página local no navegador padrão sem depender de uma extensão do editor. */
function openBrowser(url:string){
  const command=process.platform==='win32'?'explorer.exe':process.platform==='darwin'?'open':'xdg-open'
  const child=spawn(command,[url],{stdio:'ignore',windowsHide:true,detached:true})
  // Mantém o servidor disponível mesmo quando não há navegador configurado.
  child.on('error',()=>console.warn('Abra manualmente '+url))
  child.unref()
}

/** Valida a configuração, prepara o banco e inicia o servidor HTTP do CalorieTrack. */
async function main(){
  const secret=process.env.JWT_SECRET
  if(!secret || secret.length<32) throw Error('Configure JWT_SECRET com pelo menos 32 caracteres.')
  const port=Number(process.env.PORT||3000)
  const localUrl='http://localhost:'+port
  const open=process.argv.includes('--abrir')
  // Um segundo clique abre o servidor existente sem disputar a mesma porta.
  if(open){
    try{
      const response=await fetch(localUrl,{signal:AbortSignal.timeout(2000),redirect:'error'})
      if(response.ok && (await response.text()).includes('<title>CalorieTrack ·')){
        console.log('CalorieTrack já está em execução em '+localUrl)
        return openBrowser(localUrl)
      }
    }catch{ /* Sem servidor local disponível, continue com a inicialização. */ }
  }
  await startLocalMysql()
  const db=await connect()
  console.log('Banco de dados: MySQL')
  const origin=new URL(process.env.APP_URL||'http://localhost:'+port)
  if(process.env.NODE_ENV==='production' && origin.protocol!=='https:') throw Error('APP_URL precisa usar HTTPS.')
  // Informa o endereço de acesso quando o servidor começa a aceitar conexões.
  createApp(db,secret,mailer(),origin.origin).listen(port,()=>{
    console.log('CalorieTrack em '+origin.origin)
    if(open) openBrowser(localUrl)
  })
}
// Encerra o processo com código de erro se a aplicação não conseguir iniciar.
main().catch(e=>{console.error(e.message);process.exit(1)})
