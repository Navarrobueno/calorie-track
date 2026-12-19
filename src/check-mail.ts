import 'dotenv/config'
import {verifyMail} from './mail'

// Confirma que o servidor aceitou a conexão e as credenciais de envio.
verifyMail().then(()=>console.log('Conexão e autenticação SMTP confirmadas. Nenhuma mensagem enviada.'))
  // Distingue falhas de autenticação das demais e sinaliza o erro ao terminal.
  .catch(error=>{
    console.error(error.code==='EAUTH'?'Autenticação recusada. Confira o e-mail e a senha de app.':
      error.code?'Falha na conexão SMTP ('+error.code+').':error.message)
    process.exitCode=1
  })
