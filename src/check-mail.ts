import 'dotenv/config'
import {verifyMail} from './mail'

verifyMail().then(()=>console.log('Conexão e autenticação SMTP confirmadas. Nenhuma mensagem enviada.'))
  .catch(error=>{
    console.error(error.code==='EAUTH'?'Autenticação recusada. Confira o e-mail e a senha de app.':
      error.code?'Falha na conexão SMTP ('+error.code+').':error.message)
    process.exitCode=1
  })
