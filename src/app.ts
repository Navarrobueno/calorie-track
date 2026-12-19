import express, {ErrorRequestHandler} from 'express'
import { rateLimit } from 'express-rate-limit'
import jwt from 'jsonwebtoken'
import bcrypt from 'bcrypt'
import {randomBytes,createHash} from 'node:crypto'
import type {SendMail} from './mail'
import type {DB} from './db'
import {search,searchLocal,valid,nutrients} from './food'

/** Remove espaços nas pontas e trata entradas que não são texto como campos vazios. */
const clean = (s:unknown)=>typeof s==='string'?s.trim():''
const meals = ['Café da manhã','Almoço','Lanche','Jantar']
/** Confere o formato AAAA-MM-DD e rejeita datas que o JavaScript ajustaria, como 31 de abril. */
function dateOK(s:string) {
  return /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(Date.parse(s)) &&
    new Date(s).toISOString().slice(0,10)===s
}

/** Gera um resumo SHA-256 para comparar códigos de recuperação e versões de sessão sem expor o valor original. */
const digest=(s:string)=>createHash('sha256').update(s).digest('hex')
/** Verifica o formato básico do e-mail e o tamanho aceito pela coluna do banco. */
const emailOK=(email:string)=>/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(email) && email.length<=254
/** Exige oito caracteres e limita a senha a 72 bytes para evitar que o bcrypt ignore parte dela. */
const passwordOK=(p:unknown):p is string=>typeof p==='string' && p.length>=8 && Buffer.byteLength(p)<=72

/** Monta a API com o banco e o serviço de e-mail recebidos, permitindo substituir ambos nos testes. */
export function createApp(db:DB, secret:string,send:SendMail,origin:string) {
  const app = express()
  app.disable('x-powered-by')
  app.use(express.static('public'))
  app.use(express.json({limit:'12kb'}))
  // Evita o cache das respostas pessoais e rejeita requisições identificadas como vindas de outro site.
  app.use('/api', (req,res,next)=>{
    res.set('Cache-Control','no-store')
    if (req.headers['sec-fetch-site']==='cross-site') return res.sendStatus(403)
    next()
  })
  const recoveryLimit=rateLimit({windowMs:60000,limit:8,message:{error:'Aguarde um minuto antes de tentar novamente.'}})
  // Substitui o código anterior e responde da mesma forma para e-mails cadastrados ou desconhecidos.
  app.post('/api/forgot',recoveryLimit,async(req,res)=>{
    const email=clean(req.body?.email).toLowerCase()
    if(!emailOK(email)) return res.status(400).json({error:'Informe um e-mail válido.'})
    const [user]=await db.rows<{id:number,hash:string}>('SELECT id,hash_senha AS hash FROM TB_USUARIOS WHERE email=?',[email])
    if(user){
      const token=randomBytes(32).toString('hex')
      await db.run('REPLACE INTO TB_REDEFINICOES_SENHA(id_usuario,hash_codigo,expira_em_ms,hash_senha_anterior) VALUES(?,?,?,?)',
        [user.id,digest(token),Date.now()+1800000,user.hash])
      void send(email,'Redefina sua senha do CalorieTrack',
        'Para escolher uma nova senha, abra o link abaixo em até 30 minutos.\n\n'+
        origin+'/#reset='+token+'\n\nSe você não solicitou a alteração, ignore este e-mail.')
        // Registra a falha de entrega sem revelar ao solicitante se o endereço existe.
        .catch(()=>console.error('Falha no envio de recuperação. Verifique o SMTP.'))
    }
    res.sendStatus(204)
  })
  // Troca a senha apenas se o código ainda for válido e a senha anterior continuar a mesma.
  app.post('/api/reset',recoveryLimit,async(req,res)=>{
    const token=clean(req.body?.token)
    const password=req.body?.password
    const invalid={error:'Link inválido ou expirado. Solicite outro link.'}
    if(!passwordOK(password)) return res.status(400).json({error:'Use pelo menos 8 caracteres e no máximo 72 bytes.'})
    if(!/^[a-f0-9]{64}$/.test(token)) return res.status(400).json(invalid)
    const key=digest(token)
    const [reset]=await db.rows<{user_id:number,previous_hash:string}>(
      'SELECT id_usuario AS user_id,hash_senha_anterior AS previous_hash FROM TB_REDEFINICOES_SENHA WHERE hash_codigo=? AND expira_em_ms>?',[key,Date.now()])
    if(!reset) return res.status(400).json(invalid)
    const hash=await bcrypt.hash(password,12)
    const changed=await db.run('UPDATE TB_USUARIOS SET hash_senha=? WHERE id=? AND hash_senha=? AND EXISTS (SELECT 1 FROM TB_REDEFINICOES_SENHA WHERE hash_codigo=? AND expira_em_ms>?)',
      [hash,reset.user_id,reset.previous_hash,key,Date.now()])
    if(!changed.affectedRows) return res.status(400).json(invalid)
    await db.run('DELETE FROM TB_REDEFINICOES_SENHA WHERE hash_codigo=?',[key])
    res.clearCookie('session').sendStatus(204)
  })
  // Cadastro e login compartilham a validação e o limite de tentativas. Só o login cria uma sessão.
  app.post(['/api/register','/api/login'],rateLimit({windowMs:60000,limit:15,
    message:{error:'Muitas tentativas. Aguarde um minuto.'}}),async(req,res)=>{
    const email=clean(req.body?.email).toLowerCase()
    const password=req.body?.password
    const name=clean(req.body?.name)
    if (!emailOK(email) || !passwordOK(password))
      return res.status(400).json({error:'Confira o e-mail e a senha (mínimo 8 caracteres e máximo 72 bytes).'})
    if(req.path.endsWith('register')){
      if (!name || name.length>60) return res.status(400).json({error:'Informe seu nome.'})
      try {
        await db.run('INSERT INTO TB_USUARIOS(nome,email,hash_senha) VALUES(?,?,?)',
          [name,email,await bcrypt.hash(password,12)])
      } catch(e:any) {
        if(e.code==='ER_DUP_ENTRY'||e.errcode===2067)
          return res.status(409).json({error:'E-mail já cadastrado.'})
        throw e
      }
      void send(email,'Boas-vindas ao CalorieTrack!',
        'Olá, '+name+'!\n\nSua conta foi criada. Entre para registrar sua primeira refeição e acompanhar seu diário alimentar.\n\n'+origin)
        // Mantém a conta criada mesmo se o provedor recusar a mensagem de boas-vindas.
        .catch(()=>console.error('Falha no envio de boas-vindas. Verifique o SMTP.'))
      return res.clearCookie('session').sendStatus(204)
    }
    const [user]=await db.rows<{id:number,hash:string}>('SELECT id,hash_senha AS hash FROM TB_USUARIOS WHERE email=?',[email])
    if(!user || !await bcrypt.compare(password,user.hash))
      return res.status(401).json({error:'E-mail ou senha incorretos.'})
    res.cookie('session',jwt.sign({id:user.id,version:digest(user.hash)},secret,{expiresIn:'7d'}),{
      httpOnly:true,sameSite:'strict',secure:process.env.NODE_ENV==='production',maxAge:604800000
    }).sendStatus(204)
  })
  // Remove o cookie do navegador para encerrar a sessão neste dispositivo.
  app.post('/api/logout',(_,res)=>res.clearCookie('session').sendStatus(204))
  // Valida o JWT e compara a versão da senha para bloquear sessões anteriores a uma redefinição.
  app.use('/api',async(req,res,next)=>{
    let session:jwt.JwtPayload
    try {
      const token=req.headers.cookie?.match(/(?:^|;\s*)session=([^;]+)/)?.[1]
      session=jwt.verify(token||'',secret,{algorithms:['HS256']}) as jwt.JwtPayload
    } catch {return res.status(401).json({error:'Entre para continuar.'})}
    const [user]=await db.rows<{hash:string}>('SELECT hash_senha AS hash FROM TB_USUARIOS WHERE id=?',[session.id])
    if(!user || session.version!==digest(user.hash)) return res.status(401).json({error:'Entre para continuar.'})
    res.locals.uid=session.id
    next()
  })
  // Fornece o nome da conta autenticada para a saudação do diário.
  app.get('/api/me',async(_,res)=>{
    const [user]=await db.rows('SELECT nome AS name FROM TB_USUARIOS WHERE id=?',[res.locals.uid])
    res.status(user?200:401).json(user||{error:'Entre novamente.'})
  })
  const cache=new Map<string,{until:number,items:Awaited<ReturnType<typeof search>>}>()
  const calls:number[]=[]
  // Busca na fonte escolhida e usa cache e limite de chamadas para poupar a cota do Open Food Facts.
  app.get('/api/foods',async(req,res)=>{
    const q=clean(req.query.q).toLowerCase()
    if(q.length<2||q.length>100) return res.status(400).json({error:'Digite entre 2 e 100 caracteres.'})
    if(req.query.source!=='off'){
      const local=searchLocal(q)
      if(local.length || req.query.source==='taco') return res.json(local)
    }
    const now=Date.now()
    for(const [key,value] of cache) if(value.until<=now) cache.delete(key)
    if(cache.has(q)) return res.json(cache.get(q)!.items)
    while(calls.length && calls[0]<=now-60000) calls.shift()
    if(calls.length>=10) return res.status(429).json({error:'Aguarde um minuto para pesquisar.'})
    calls.push(now)
    try {
      const items=await search(q)
      cache.set(q,{until:now+900000,items})
      res.json(items)
    } catch {res.status(502).json({error:'Busca indisponível. Tente novamente ou preencha manualmente.'})}
  })
  // Valida e grava a porção com seus nutrientes para que mudanças no catálogo não alterem o histórico.
  app.post('/api/entries',async(req,res)=>{
    const b=req.body||{}
    const food=clean(b.food)
    if(!food || food.length>200 || !dateOK(clean(b.date)) || !meals.includes(b.meal) ||
      !Number.isFinite(b.grams)||b.grams<0.1||b.grams>10000||!valid(b))
      return res.status(400).json({error:'Confira a data, a porção e os valores por 100 g.'})
    // Converte cada valor por 100 g para a quantidade consumida, na ordem das colunas do INSERT.
    const values=nutrients.map(k=>b[k]*b.grams/100)
    const result=await db.run('INSERT INTO TB_REGISTROS_ALIMENTARES(id_usuario,data_refeicao,refeicao,alimento,quantidade_g,calorias_kcal,carboidratos_g,proteinas_g,gorduras_g) VALUES(?,?,?,?,?,?,?,?,?)',
      [res.locals.uid,clean(b.date),b.meal,food,b.grams,...values])
    res.status(201).json({id:result.insertId})
  })
  // Reúne os lançamentos, os totais e a pesagem da data selecionada no diário.
  app.get('/api/entries',async(req,res)=>{
    const day=clean(req.query.date)
    if(!dateOK(day)) return res.status(400).json({error:'Data inválida.'})
    const items=await db.rows<Record<string,number>>('SELECT id,refeicao AS meal,alimento AS food,quantidade_g AS grams,calorias_kcal AS kcal,carboidratos_g AS carbs,proteinas_g AS protein,gorduras_g AS fat FROM TB_REGISTROS_ALIMENTARES WHERE id_usuario=? AND data_refeicao=? ORDER BY id',[res.locals.uid,day])
    // Para cada nutriente, soma o valor de todas as porções do dia antes de arredondar na tela.
    const totals=Object.fromEntries(nutrients.map(k=>[k,items.reduce((s,r)=>s+r[k],0)]))
    const [weight]=await db.rows<{kg:number}>('SELECT peso_kg AS kg FROM TB_PESOS WHERE id_usuario=? AND data_pesagem=?',[res.locals.uid,day])
    res.json({items,totals,weight:weight?.kg??null})
  })
  // Insere ou substitui a pesagem da conta na data informada, mantendo um único registro por dia.
  app.put('/api/weight',async(req,res)=>{
    const day=clean(req.body?.date)
    const kg=req.body?.kg
    if(!dateOK(day)||!Number.isFinite(kg)||kg<0.1||kg>1000)
      return res.status(400).json({error:'Confira a data e o peso em kg.'})
    await db.run('REPLACE INTO TB_PESOS(id_usuario,data_pesagem,peso_kg) VALUES(?,?,?)',
      [res.locals.uid,day,Math.round(kg*100)/100])
    res.sendStatus(204)
  })
  // Exclui somente a pesagem da data escolhida, sem alterar as refeições.
  app.delete('/api/weight',async(req,res)=>{
    const day=clean(req.query.date)
    if(!dateOK(day)) return res.status(400).json({error:'Data inválida.'})
    await db.run('DELETE FROM TB_PESOS WHERE id_usuario=? AND data_pesagem=?',[res.locals.uid,day])
    res.sendStatus(204)
  })
  // Seleciona o dia, mês ou ano pelo prefixo da data e reúne os dados para os gráficos do painel.
  app.get('/api/dashboard',async(req,res)=>{
    const day=clean(req.query.date)
    const period=clean(req.query.period)
    if(!dateOK(day)||!['day','month','year'].includes(period))
      return res.status(400).json({error:'Confira o período e a data.'})
    const prefix=day.slice(0,period==='year'?4:period==='month'?7:10)
    const args=[res.locals.uid,prefix+'%']
    // Agregar separadamente evita duplicar o peso quando há várias refeições.
    const [foods,weights]=await Promise.all([
      db.rows<{meal_date:string,meal:string}&Record<typeof nutrients[number],number>>(
        `SELECT data_refeicao AS meal_date,refeicao AS meal,SUM(calorias_kcal) AS kcal,SUM(carboidratos_g) AS carbs,
        SUM(proteinas_g) AS protein,SUM(gorduras_g) AS fat FROM TB_REGISTROS_ALIMENTARES
        WHERE id_usuario=? AND data_refeicao LIKE ? GROUP BY data_refeicao,refeicao ORDER BY data_refeicao`,args),
      db.rows<{measured_on:string,kg:number}>(
        'SELECT data_pesagem AS measured_on,peso_kg AS kg FROM TB_PESOS WHERE id_usuario=? AND data_pesagem LIKE ? ORDER BY data_pesagem',args)
    ])
    // Percorre os indicadores e soma os subtotais das refeições do período para os cartões.
    const totals=Object.fromEntries(nutrients.map(k=>[k,foods.reduce((sum,f)=>sum+f[k],0)]))
    // Soma apenas as pesagens existentes e devolve null quando não há medições para calcular a média.
    const average=weights.length?weights.reduce((sum,w)=>sum+w.kg,0)/weights.length:null
    res.json({foods,weights,totals,average})
  })
  // Agrupa os alimentos por data e refeição para exibir o histórico do mais recente ao mais antigo.
  app.get('/api/history',async(_,res)=>{
    res.json(await db.rows('SELECT data_refeicao AS meal_date,refeicao AS meal,SUM(calorias_kcal) AS kcal,COUNT(*) AS amount FROM TB_REGISTROS_ALIMENTARES WHERE id_usuario=? GROUP BY data_refeicao,refeicao ORDER BY data_refeicao DESC, MIN(id)',[res.locals.uid]))
  })
  // Restringe a exclusão ao dono do registro e informa quando o lançamento não foi encontrado.
  app.delete('/api/entries/:id',async(req,res)=>{
    const id=Number(req.params.id)
    if(!Number.isSafeInteger(id)) return res.sendStatus(400)
    const result=await db.run('DELETE FROM TB_REGISTROS_ALIMENTARES WHERE id=? AND id_usuario=?',[id,res.locals.uid])
    res.sendStatus(result.affectedRows?204:404)
  })
  // Registra a categoria do erro e envia uma mensagem genérica para proteger os detalhes internos.
  const errors:ErrorRequestHandler=(err,_,res,next)=>{
    console.error(err.code||err.name)
    res.status(err.status||500).json({error:'Não foi possível concluir a operação.'})
  }
  app.use(errors)
  return app
}
