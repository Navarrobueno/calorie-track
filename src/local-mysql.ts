import {spawn} from 'node:child_process'
import {join} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import mysql from 'mysql2/promise'
import {mysqlOptions} from './db'

// Somente para a instância local configurada explicitamente no Windows.
/** Testa a conexão e, se a porta recusar a primeira tentativa, inicia o MySQL e aguarda sua disponibilidade. */
export async function startLocalMysql(){
  const env=process.env
  if(!env.MYSQL_LOCAL_EXE)return
  if(process.platform!=='win32'||!env.LOCALAPPDATA||env.DB_HOST!=='127.0.0.1')
    throw Error('Confira a configuração do MySQL local.')
  const config=join(env.LOCALAPPDATA,'CalorieTrack','MySQL','my.ini')
  for(let attempt=0;attempt<60;attempt++){
    try{
      const connection=await mysql.createConnection({
        ...mysqlOptions(),connectTimeout:2000
      })
      await connection.end()
      return
    }catch(error:any){
      if(error.code!=='ECONNREFUSED')throw error
      if(attempt===0){
        const child=spawn(env.MYSQL_LOCAL_EXE,['--defaults-file='+config],
          {windowsHide:true,stdio:'ignore',detached:true})
        // Aguarda o Windows criar o processo ou relatar uma falha antes de tentar conectar novamente.
        await new Promise<void>((resolve,reject)=>{
          child.once('error',reject)
          child.once('spawn',resolve)
        })
        child.unref()
      }
      await wait(500)
    }
  }
  throw Error('MySQL não iniciou. Consulte server.err na pasta do my.ini.')
}
