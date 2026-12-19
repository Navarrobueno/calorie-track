const test=require('node:test')
const assert=require('node:assert/strict')
const request=require('supertest')
const {createApp}=require('../dist/app.js')
const {connect}=require('../dist/db.js')
const {search}=require('../dist/food.js')

test('boas-vindas sem sessão, recuperação, expiração e revogação',async()=>{
  const db=await connect(':memory:')
  const messages=[]
  const app=createApp(db,'x'.repeat(40),async(to,subject,text)=>{messages.push({to,subject,text})},'https://app.example.org')
  const browser=request.agent(app)
  const user={name:'Ana',email:'ana@example.org',password:'senha1234'}
  await browser.post('/api/register').send(user).expect(204)
  await browser.get('/api/me').expect(401)
  assert.equal(messages[0].to,user.email)
  assert.match(messages[0].subject,/Boas-vindas/)
  await browser.post('/api/login').send(user).expect(204)
  await request(app).post('/api/forgot').send({email:'outra@example.org'}).expect(204)
  assert.equal(messages.length,1)
  async function link(){
    await request(app).post('/api/forgot').send({email:user.email}).expect(204)
    const url=new URL(messages.at(-1).text.split('\n')[2])
    assert.equal(url.origin,'https://app.example.org')
    return new URLSearchParams(url.hash.slice(1)).get('reset')
  }
  const password='novaSenha123'
  const reset=token=>request(app).post('/api/reset').send({token,password})
  const expired=await link()
  await db.run('UPDATE TB_REDEFINICOES_SENHA SET expira_em_ms=0')
  await reset(expired).expect(400)
  const old=await link()
  const token=await link()
  await reset(old).expect(400)
  await reset(token).expect(204)
  await reset(token).expect(400)
  await browser.get('/api/me').expect(401)
  await browser.post('/api/login').send(user).expect(401)
  await browser.post('/api/login').send({...user,password}).expect(204)
})

test('cadastro, login, diário, histórico e isolamento entre contas',async()=>{
  const app=createApp(await connect(':memory:'),'s'.repeat(40),async()=>{},'http://localhost:3000')
  const a=request.agent(app), b=request.agent(app)
  const user={name:'Ana',email:'ana@example.org',password:'teste1234'}
  await a.get('/').expect(200)
  await a.get('/api/history').expect(401)
  await a.post('/api/register').send(user).expect(204)
  await a.post('/api/register').send(user).expect(409)
  await a.post('/api/logout').expect(204)
  await a.get('/api/me').expect(401)
  await a.post('/api/login').send({...user,password:'incorreta'}).expect(401)
  await a.post('/api/login').send(user).expect(204)
  for(const [q,name] of [['arroz integral','Arroz, integral, cozido'],['feijao','Feijão'],['peito de frango','Frango, peito, sem pele, grelhado']]){
    const foods=await a.get('/api/foods').query({q,source:'taco'}).expect(200)
    assert.ok(foods.body.some(row=>row.food.includes(name) && row.kcal>0))
  }
  const item={food:'Teste',meal:'Almoço',grams:150,kcal:200,protein:10,carbs:30,fat:4,date:'2026-03-01'}
  for(const invalid of [{grams:-1},{date:'2026-02-29'},{fat:101}])
    await a.post('/api/entries').send({...item,...invalid}).expect(400)
  const {body:{id}}=await a.post('/api/entries').send(item).expect(201)
  await a.post('/api/entries').send({...item,grams:50}).expect(201)
  const day=await a.get('/api/entries?date='+item.date).expect(200)
  assert.deepEqual(day.body.totals,{kcal:400,protein:20,carbs:60,fat:8})
  assert.equal((await a.get('/api/history')).body[0].amount,2)
  await b.post('/api/register').send({...user,email:'b@example.org'}).expect(204)
  await b.post('/api/login').send({...user,email:'b@example.org'}).expect(204)
  await b.get('/api/history').expect(200,[])
  await b.delete('/api/entries/'+id).expect(404)
  await a.delete('/api/entries/'+id).expect(204)
  assert.equal((await a.get('/api/history')).body[0].kcal,100)
})
test('Open Food Facts simulado filtra resultados incompletos',async t=>{
  t.mock.method(global,'fetch',async()=>Response.json({products:[
    {product_name:'Sem dados'}, {product_name:'Teste',nutriments:{
      'energy-kcal_100g':100,carbohydrates_100g:12,proteins_100g:4,fat_100g:4}}
  ]}))
  assert.deepEqual(await search('teste'),[{food:'Teste',kcal:100,carbs:12,protein:4,fat:4}])
})
test('painel diário, mensal e anual, edição de peso e separação entre usuários',async()=>{
  const app=createApp(await connect(':memory:'),'z'.repeat(40),async()=>{},'http://localhost')
  const a=request.agent(app),b=request.agent(app)
  for(const [client,email] of [[a,'a@example.org'],[b,'b@example.org']]){
    const user={name:'Ana',email,password:'senha123'}
    await client.post('/api/register').send(user).expect(204)
    await client.post('/api/login').send(user).expect(204)
  }
  const day='2024-02-29'
  const put=(date,kg)=>a.put('/api/weight').send({date,kg})
  const panel=(client,period)=>client.get('/api/dashboard').query({date:day,period})
  await put('2023-02-29',70).expect(400)
  await put(day,-5).expect(400)
  await put(day,80).expect(204)
  await put(day,72.5).expect(204)
  await put('2024-02-10',71.5).expect(204)
  await put('2024-03-01',75).expect(204)
  await put('2025-01-01',90).expect(204)
  for(const date of [day,day,'2024-02-01','2024-12-31','2025-01-01']){
    await a.post('/api/entries').send({date,meal:'Almoço',food:'Teste',grams:50,kcal:200,carbs:30,protein:10,fat:4}).expect(201)
  }
  for(const [period,n,average] of [['day',2,72.5],['month',3,72],['year',4,73]]){
    const {body}=await panel(a,period).expect(200)
    assert.deepEqual(body.totals,{kcal:100*n,carbs:15*n,protein:5*n,fat:2*n})
    assert.equal(body.average,average)
  }
  const empty=(await panel(b,'year')).body
  assert.equal(empty.average,null)
  assert.equal(empty.foods.length,0)
  await b.delete('/api/weight?date='+day).expect(204)
  assert.equal((await a.get('/api/entries?date='+day)).body.weight,72.5)
  await a.delete('/api/weight?date='+day).expect(204)
  assert.equal((await panel(a,'day')).body.average,null)
})
