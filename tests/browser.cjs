const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const {testDatabase}=require('./mysql.cjs')
const {createApp}=require('../dist/app')

/** Abre o Edge em duas larguras e verifica se as mudanças feitas no painel aparecem também no diário. */
async function run(){
  // Ignora as mensagens de cadastro para que o teste do navegador não envie e-mails reais.
  const {db,close}=await testDatabase()
  const app=createApp(db,'s'.repeat(40),async()=>{},'http://localhost')
  const server=app.listen(0,'127.0.0.1')
  let browser
  try{
    browser=await chromium.launch({channel:'msedge',headless:true})
    for(const width of [390,1280]){
      const page=await browser.newPage({viewport:{width,height:840}})
      page.setDefaultTimeout(4000)
      const errors=[]
      // Acumula erros de JavaScript da página para detectá-los mesmo que o teste consiga continuar.
      page.on('pageerror',e=>errors.push(e.message))
      const url='http://127.0.0.1:'+server.address().port
      const user={name:'Ana',email:'ana'+width+'@example.org',password:'senha1234'}
      await page.request.post(url+'/api/register',{data:user})
      await page.request.post(url+'/api/login',{data:user})
      await page.request.post(url+'/api/entries',{data:{date:'2024-02-29',meal:'Almoço',food:'Teste',grams:100,kcal:200,carbs:30,protein:10,fat:4}})
      await page.goto(url)
      await page.fill('#date','2024-02-29')
      await page.waitForSelector('#weightLabel:has-text("29/02/2024")')
      await page.fill('#weigh input','72.5')
      await page.click('#weigh .primary')
      await page.waitForSelector('#weightStatus:has-text("72,5")')
      await page.click('#dashboard')
      await page.waitForSelector('#summary b:has-text("200")')
      assert.equal(await page.locator('.bars button').count(),29)
      await page.selectOption('#metric','weight')
      await page.click('[data-period=year]')
      await page.waitForSelector('#chartTitle:has-text("Por mês")')
      assert.equal(await page.locator('.bars button').count(),12)
      // Compara a largura do documento com a janela para detectar rolagem horizontal da página.
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      await page.click('[data-period=day]')
      await page.waitForSelector('#chartTitle:has-text("Por refeição")')
      await page.fill('#weigh input','71.2')
      await page.click('#weigh .primary')
      await page.waitForSelector('#weightSummary b:has-text("71,2")')
      await page.click('#diary')
      await page.waitForSelector('#dailyWeight #weightStatus:has-text("71,2")')
      assert.deepEqual(errors,[])
      console.log('Painel OK em '+width+'px')
      await page.close()
    }
  } finally {
    await browser?.close()
    server.close()
    await close()
  }
}
// Relata falhas do navegador e devolve um código de erro ao processo que iniciou os testes.
run().catch(err=>{console.error(err);process.exitCode=1})
