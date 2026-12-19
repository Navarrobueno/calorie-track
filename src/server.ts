import 'dotenv/config'
import {connect} from './db'
import {createApp} from './app'
import {mailer} from './mail'
import {startLocalMysql} from './local-mysql'

async function main(){
  const secret=process.env.JWT_SECRET
  if(!secret || secret.length<32) throw Error('Configure JWT_SECRET com pelo menos 32 caracteres.')
  await startLocalMysql()
  const db=await connect(process.env.DB_DRIVER==='sqlite'?'calorie.sqlite':undefined)
  console.log('Banco de dados:',process.env.DB_DRIVER==='sqlite'?'SQLite':'MySQL')
  const port=Number(process.env.PORT||3000)
  const origin=new URL(process.env.APP_URL||'http://localhost:'+port)
  if(process.env.NODE_ENV==='production' && origin.protocol!=='https:') throw Error('APP_URL precisa usar HTTPS.')
  createApp(db,secret,mailer(),origin.origin).listen(port,()=>console.log('CalorieTrack em '+origin.origin))
}
main().catch(e=>{console.error(e.message);process.exit(1)})
