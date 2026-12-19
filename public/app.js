/** Localiza o primeiro elemento que corresponde ao seletor para facilitar o acesso à interface. */
const $ = s => document.querySelector(s)
const meals = ['Café da manhã','Almoço','Lanche','Jantar']
const labels = {kcal:'Calorias',carbs:'Carboidratos',protein:'Proteínas',fat:'Gorduras'}
/** Formata calorias e macronutrientes em português do Brasil com até uma casa decimal. */
const fmt = n => Number(n).toLocaleString('pt-BR',{maximumFractionDigits:1})
const date = $('#date'), modal = $('dialog'), entry = $('#entry'), access = $('#access')
const notice = $('#notice')
let timer, version=0
/** Exibe o erro sobre a tela ativa e reinicia o tempo de exibição a cada nova mensagem. */
function showError(message){
  ;(modal.open?modal:document.body).append(notice)
  notice.textContent=message
  notice.hidden=false
  clearTimeout(timer)
  // Oculta o aviso automaticamente para liberar o espaço na tela.
  timer=setTimeout(()=>notice.hidden=true,4500)
}
/** Cria um elemento com classe opcional e insere o conteúdo como texto, sem interpretar HTML. */
function el(tag,text,cls=''){
  const node=document.createElement(tag)
  node.textContent=text
  node.className=cls
  return node
}
/** Cria um botão reutilizável com o rótulo e a ação definidos por quem o chamou. */
function button(text,fn){
  const b=el('button',text)
  // Executa a ação sem repassar o evento de clique como argumento.
  b.onclick=()=>fn()
  return b
}
/** Mostra a seção escolhida, atualiza a navegação e invalida respostas pendentes da tela anterior. */
function view(id){
  version++
  for(const s of document.querySelectorAll('main section')) s.hidden=s.id!==id
  $('nav').hidden=id==='auth'
  $('#diary').classList.toggle('active',id==='home')
  $('#history').classList.toggle('active',id==='past')
  $('#dashboard').classList.toggle('active',id==='panel')
}
/** Envia requisições à API, interpreta respostas JSON e volta ao acesso quando a sessão expira. */
async function api(path,method='GET',data){
  const r=await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
  if(r.status===204)return
  // Usa um objeto vazio quando a resposta não contém JSON para permitir a mensagem de erro padrão.
  const result=await r.json().catch(()=>({}))
  if(!r.ok){
    if(r.status===401 && path!=='login'){modal.close();view('auth')}
    throw Error(result.error||'Não foi possível concluir a operação.')
  }
  return result
}
// Mostra falhas assíncronas que escaparam do tratamento de erros de cada tela.
window.onunhandledrejection=e=>showError(e.reason.message)
/** Ajusta o fuso antes de preencher a data do diário para preservar o dia local do usuário. */
function setDate(d){
  date.value=new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)
}
/** Obtém a conta autenticada e abre o diário de hoje com a saudação personalizada. */
async function start(){
  const user=await api('me')
  $('#hello').textContent='Olá, '+user.name
  setDate(new Date())
  await diary()
}
const screens={
  login:['Boas-vindas!','Entre para acessar seu diário.','Entrar'],
  register:['Criar conta','Comece seu diário alimentar.','Cadastrar'],
  forgot:['Recuperar senha','Informe seu e-mail de cadastro para receber um link de recuperação.','Enviar link'],
  reset:['Nova senha','Escolha uma senha de pelo menos 8 caracteres.','Salvar nova senha']
}
let mode='login'
let resetToken=new URLSearchParams(location.hash.slice(1)).get('reset')
/** Adapta campos, validações e textos do formulário ao login, cadastro ou fluxo de recuperação. */
function screen(next,message){
  mode=next
  const [title,description,action]=screens[next]
  $('#access h2').textContent=title
  $('#access p').textContent=message||description
  $('#access .primary').textContent=action
  $('#forgot').hidden=next!=='login'
  $('#toggle').textContent=next==='login'?'Criar uma conta':'Voltar ao login'
  const fields=access.elements
  fields.password.value=fields.confirmation.value=''
  fields.password.autocomplete=next==='login'?'current-password':'new-password'
  $('#passwordTitle').textContent=next==='reset'?'Nova senha':'Senha'
  for(const [key,visible] of Object.entries({name:next==='register',email:next!=='reset',password:next!=='forgot',confirmation:next==='reset'})){
    const input=fields[key]
    input.disabled=input.parentElement.hidden=!visible
    input.required=visible
  }
  if(next!=='reset') resetToken=null
  access.querySelector('input:enabled').focus()
}
// Alterna entre criar uma conta e voltar ao login.
$('#toggle').onclick=()=>screen(mode==='login'?'register':'login')
// Abre a solicitação de recuperação usando o e-mail já digitado.
$('#forgot').onclick=()=>screen('forgot')
/** Liga o formulário à ação fornecida e centraliza o tratamento de erros de envio. */
function submit(form,action){
  // Evita recarregar a página e bloqueia novos envios enquanto a ação estiver em andamento.
  form.onsubmit=async e=>{
    e.preventDefault()
    const b=form.querySelector('.primary')
    b.disabled=true
    try {await action(Object.fromEntries(new FormData(form)))}
    catch(err){showError(err.message)}
    finally{b.disabled=false}
  }
}
// Envia os campos da etapa de acesso atual e decide se deve abrir o diário ou voltar ao login.
submit(access,async data=>{
  if(mode==='reset'){
    if(data.password!==data.confirmation) throw Error('As senhas não coincidem.')
    await api('reset','POST',{token:resetToken,password:data.password})
    return screen('login','Senha alterada. Entre com a nova senha.')
  }
  const current=mode
  await api(current,'POST',data)
  if(current==='register') return screen('login','Conta criada! Digite sua senha para entrar.')
  if(current==='forgot') return screen('forgot','Se o e-mail estiver cadastrado, você receberá um link válido por 30 minutos. Confira também a pasta de spam.')
  access.reset()
  await start()
})
// Solicita a remoção do cookie e recarrega a página para limpar os dados exibidos.
$('#logout').onclick=async()=>{
  await api('logout','POST')
  location.reload()
}
/** Carrega o diário da data escolhida e ignora respostas antigas se a pessoa mudar de tela ou dia. */
async function diary(){
  const request=++version
  const {items,totals,weight}=await api('entries?date='+date.value)
  if(request!==version)return
  view('home')
  showWeight('#dailyWeight',date.value,weight)
  cards('#stats',totals)
  // Cria um cartão para cada refeição, inclusive as que ainda não têm lançamentos.
  $('#meals').replaceChildren(...meals.map(meal=>{
    const box=el('article',''),head=el('div','','row')
    // Separa os alimentos que pertencem à refeição do cartão atual.
    const list=items.filter(r=>r.meal===meal)
    // Abre o formulário com a refeição deste cartão já selecionada.
    const add=button('+',()=>openEntry(meal))
    add.ariaLabel='Adicionar ao diário · '+meal
    // Soma as calorias das porções da refeição para exibir o subtotal no cabeçalho.
    head.append(el('h3',meal),el('strong',fmt(list.reduce((sum,r)=>sum+r.kcal,0))+' kcal'),add)
    box.append(head)
    for(const r of list){
      const line=el('div','','line')
      // Pede confirmação antes de excluir o alimento e atualizar os totais do diário.
      const remove=button('×',async()=>{
        if(!confirm('Excluir '+r.food+'?'))return
        await api('entries/'+r.id,'DELETE')
        await diary()
      })
      remove.ariaLabel='Excluir '+r.food
      line.append(el('span',r.food+' · '+fmt(r.grams)+' g'),fmt(r.kcal)+' kcal',remove)
      box.append(line)
    }
    return box
  }))
}
$('#diary').onclick=diary
// Atualiza o diário assim que o seletor contém uma data válida.
date.onchange=()=>{if(date.value)diary()}
// Move a data em um dia para trás ou para frente conforme a seta acionada.
for(const [id,n] of [['#prev',-1],['#next',1]]) $(id).onclick=()=>{
  date.valueAsNumber=(date.valueAsNumber||Date.now())+86400000*n
  diary()
}
// Busca as refeições anteriores e cria atalhos para consultar os respectivos dias.
$('#history').onclick=async()=>{
  const request=++version
  const rows=await api('history')
  if(request!==version)return
  view('past')
  $('#records').replaceChildren(rows.length?'':'Nenhuma refeição registrada.')
  for(const r of rows){
    // Abre o diário na data da refeição escolhida no histórico.
    const b=button(r.meal_date.split('-').reverse().join('/')+' · '+r.meal,()=>{
      date.value=r.meal_date
      diary()
    })
    b.append(el('span',fmt(r.kcal)+' kcal ›'))
    $('#records').append(b)
  }
}
for(const m of meals)entry.elements.meal.add(new Option(m,m))
for(const [k,label] of Object.entries(labels)){
  const l=el('label',label+(k==='kcal'?' (kcal)':' (g)'))
  const input=document.createElement('input')
  Object.assign(input,{name:k,type:'number',min:0,max:k==='kcal'?1000:100,step:'any',required:true})
  l.append(input)
  $('#fields').append(l)
}
/** Limpa os dados da inclusão anterior e abre a janela com a refeição indicada. */
function openEntry(meal){
  entry.reset()
  $('#search').reset()
  $('#results').replaceChildren()
  entry.elements.meal.value=meal
  modal.showModal()
}
// Inicia um lançamento geral com a primeira refeição da lista selecionada.
$('#add').onclick=()=>openEntry(meals[0])
// Fecha a janela sem enviar os dados do formulário.
$('#close').onclick=()=>modal.close()
// Valida o termo e solicita a busca de marcas no catálogo externo.
$('#brands').onclick=()=>{
  // Exibe eventuais falhas da busca iniciada fora do envio padrão do formulário.
  if($('#search').reportValidity()) runSearch($('#search').elements.q.value,'off').catch(e=>showError(e.message))
}
// Usa a base local TACO ao enviar a pesquisa pelo botão Buscar.
submit($('#search'),async({q})=>runSearch(q,'taco'))
/** Consulta o catálogo selecionado e apresenta produtos, ausência de resultados ou falha da busca. */
async function runSearch(q,source){
  const results=$('#results')
  results.textContent='Buscando…'
  try{
    const items=await api('foods?source='+source+'&q='+encodeURIComponent(q))
    results.textContent=items.length?(source==='taco'?'TACO':'Open Food Facts'):
      (source==='taco'?'Sem resultados locais. Tente buscar produtos de marca.':'Nenhum produto com dados completos. Preencha abaixo.')
    for(const item of items){
      // Preenche os valores por 100 g do produto escolhido e seleciona o campo de porção para edição.
      results.append(button(item.food+' · '+fmt(item.kcal)+' kcal/100 g',()=>{
        for(const k of Object.keys(item))entry.elements[k].value=item[k]
        results.replaceChildren()
        entry.elements.grams.select()
      }))
    }
  }catch(error){results.textContent=error.message}
}
// Converte quantidades em números, salva o alimento na data aberta e recarrega o diário.
submit(entry,async data=>{
  for(const k of ['grams',...Object.keys(labels)])data[k]=Number(data[k])
  await api('entries','POST',{...data,date:date.value})
  modal.close()
  await diary()
})
// Com um código na URL, abre a redefinição de senha. Caso contrário, volta ao login se a sessão falhar.
if(resetToken){
  window.history.replaceState(null,'',location.pathname)
  view('auth')
  screen('reset')
}else start().catch(err=>{view('auth');if(err.message!=='Entre para continuar.')showError(err.message)})
const colors=['#b9ee89','#edb85d','#7cb6eb','#e49a90']
/** Renderiza os cartões de totais usados tanto no diário quanto no painel. */
function cards(selector,totals){
  // Associa a cada indicador sua cor, valor formatado e unidade de medida.
  $(selector).replaceChildren(...Object.keys(labels).map((k,i)=>{
    const box=el('article','')
    box.style.setProperty('--color',colors[i])
    box.append(el('div',labels[k]),el('b',fmt(totals[k])),i?' g':' kcal')
    return box
  }))
}
const weigh=$('#weigh'), anchor=$('#anchor')
/** Converte a data do banco para dia/mês/ano sem alterar o fuso horário. */
const shortDate=day=>day.split('-').reverse().join('/')
/** Mostra o peso em kg com até duas casas decimais ou um traço quando não houve pesagem. */
const kg=n=>n==null?'—':n.toLocaleString('pt-BR',{maximumFractionDigits:2})+' kg'
/** Move o formulário de peso para a tela ativa e o prepara para inserir ou corrigir a medição do dia. */
function showWeight(target,day,value){
  $(target).append(weigh)
  weigh.hidden=false
  weigh.dataset.day=day
  $('#weightLabel').textContent='Peso em '+shortDate(day)
  $('#weightStatus').textContent=value==null?'Sem pesagem':kg(value)+' registrado'
  weigh.elements.kg.value=value??''
  $('#removeWeight').hidden=value==null
  $('#weigh .primary').textContent=value==null?'Salvar peso':'Atualizar peso'
}
/** Salva a pesagem ou a exclui quando recebe null, atualizando somente a tela que iniciou a operação. */
async function saveWeight(value){
  const day=weigh.dataset.day
  const request=version
  if(value===null) await api('weight?date='+day,'DELETE')
  else await api('weight','PUT',{date:day,kg:value})
  if(request!==version)return
  if($('#panel').hidden) await diary()
  else await dashboard()
}
// Converte o peso digitado para número antes de enviá-lo à API.
submit(weigh,data=>saveWeight(Number(data.kg)))
// Solicita confirmação com a data da medição para evitar excluir o registro errado.
$('#removeWeight').onclick=()=>{
  if(confirm('Excluir a pesagem de '+shortDate(weigh.dataset.day)+'?'))return saveWeight(null)
}

let period='month'
const metrics={...labels,weight:'Peso'}
for(const [key,name] of Object.entries(metrics)) $('#metric').add(new Option(name,key))
// Abre o painel usando a data que estava selecionada no diário.
$('#dashboard').onclick=()=>{
  anchor.value=date.value
  return dashboard()
}
// Recalcula o painel quando a data de referência muda.
anchor.onchange=()=>{if(anchor.value)dashboard()}
// Troca a visualização entre dia, mês e ano e busca os totais correspondentes.
for(const b of $('#periods').children)b.onclick=()=>{
  period=b.dataset.period
  return dashboard()
}
/** Avança ou recua um período e limita o dia ao último válido do mês de destino. */
function movePeriod(step){
  if(!anchor.value)return
  const d=anchor.valueAsDate
  if(period==='day')d.setUTCDate(d.getUTCDate()+step)
  else{
    const day=d.getUTCDate()
    d.setUTCDate(1)
    d.setUTCMonth(d.getUTCMonth()+step*(period==='year'?12:1))
    const end=new Date(d)
    end.setUTCMonth(end.getUTCMonth()+1,0)
    d.setUTCDate(Math.min(day,end.getUTCDate()))
  }
  if(d.getUTCFullYear()<1||d.getUTCFullYear()>9999)return
  anchor.valueAsDate=d
  return dashboard()
}
// Consulta o período imediatamente anterior na escala selecionada.
$('#backPeriod').onclick=()=>movePeriod(-1)
// Consulta o próximo período na escala selecionada.
$('#forwardPeriod').onclick=()=>movePeriod(1)

/** Distribui os registros por refeição, dia ou mês para alimentar o gráfico e a tabela com os mesmos dados. */
function buckets(day,foods,weights){
  const year=day.slice(0,4), month=day.slice(0,7)
  const last=new Date(month+'-01')
  last.setUTCMonth(last.getUTCMonth()+1,0)
  const count=period==='day'?meals.length:period==='month'?last.getUTCDate():12
  // Reserva uma posição para cada intervalo, inclusive quando não há registros.
  const groups=Array.from({length:count},(_,i)=>{
    const number=String(i+1).padStart(2,'0')
    const key=period==='year'?year+'-'+number:period==='month'?month+'-'+number:meals[i]
    const label=period==='year'?new Date(key+'-01').toLocaleString('pt-BR',{month:'short',timeZone:'UTC'}).replace('.',''):
      period==='month'?number:key
    return {key,label,recorded:false,kcal:0,protein:0,carbs:0,fat:0,weight:null,values:[]}
  })
  // Converte o dia ou mês da data em um índice que começa em zero.
  const groupFor=s=>groups[Number(s.slice(period==='year'?5:8,period==='year'?7:10))-1]
  for(const food of foods){
    const group=period==='day'?groups[meals.indexOf(food.meal)]:groupFor(food.meal_date)
    group.recorded=true
    for(const k of Object.keys(labels))group[k]+=food[k]
  }
  if(period!=='day'){
    for(const w of weights)groupFor(w.measured_on).values.push(w.kg)
    // Soma as medições de cada grupo e divide pela quantidade de pesagens para obter a média.
    for(const g of groups)if(g.values.length)g.weight=g.values.reduce((a,b)=>a+b,0)/g.values.length
  }
  return groups
}

/** Desenha as barras do indicador escolhido e permite consultar o valor de cada intervalo. */
function draw(groups){
  const key=$('#metric').value
  const plot=$('#plot')
  const weight=key==='weight'
  const unit=key==='kcal'?' kcal':' g'
  // Seleciona o indicador de cada grupo e distingue a falta de dados de um valor igual a zero.
  const values=groups.map(g=>weight?g.weight:g.recorded?g[key]:null)
  const max=Math.max(...values)
  plot.replaceChildren()
  $('#hint').textContent=weight && period==='year'?'Média das pesagens de cada mês.':'Selecione uma barra para ver o valor.'
  // Se todos os intervalos estiverem vazios, mostra uma orientação no lugar do gráfico.
  if(values.every(v=>v===null)){
    $('#hint').textContent=weight?'Nenhuma pesagem neste período.':'Nenhuma refeição neste período.'
    return
  }
  const bars=el('div','','bars')
  // Cria uma barra por intervalo, com altura proporcional ao maior valor do período.
  groups.forEach((g,i)=>{
    const value=values[i]
    const text=g.label+' · '+(value===null?'Sem registro':weight?kg(value):fmt(value)+unit)
    // Destaca a barra selecionada e exibe o valor correspondente acima do gráfico.
    const bar=button('',()=>{
      $('#hint').textContent=text
      for(const other of bars.children)other.classList.toggle('chosen',other===bar)
    })
    bar.title=text
    bar.setAttribute('aria-label',text)
    const fill=el('span','')
    fill.style.height=value===null?'0':Math.max(2,max?value/max*150:0)+'px'
    bar.append(fill,el('small',g.label))
    bars.append(bar)
  })
  plot.append(bars)
}
/** Monta a tabela de detalhes com os intervalos que têm refeições ou medições de peso. */
function details(groups){
  const head=el('tr','')
  const cols=[{day:'Refeição',month:'Dia',year:'Mês'}[period],'Calorias (kcal)','Carboidratos (g)','Proteínas (g)','Gorduras (g)']
  if(period!=='day')cols.push(period==='year'?'Peso médio (kg)':'Peso (kg)')
  for(const col of cols)head.append(el('th',col))
  $('#panel thead').replaceChildren(head)
  const body=$('#panel tbody')
  body.replaceChildren()
  for(const g of groups){
    if(!g.recorded && g.weight===null)continue
    const row=el('tr','')
    const cell=el('th','')
    if(period==='day')cell.textContent=g.label
    // Abre o mês ou o dia selecionado para detalhar os dados da linha.
    else cell.append(button(g.label+' ›',()=>{
      anchor.value=g.key+(period==='year'?'-01':'')
      period=period==='year'?'month':'day'
      return dashboard()
    }))
    row.append(cell)
    for(const k of Object.keys(labels))row.append(el('td',g.recorded?fmt(g[k]):'—'))
    if(period!=='day')row.append(el('td',kg(g.weight).replace(' kg','')))
    body.append(row)
  }
  if(!body.children.length){
    const row=el('tr',''),cell=el('td','Nenhum registro para exibir.')
    cell.colSpan=cols.length
    row.append(cell)
    body.append(row)
  }
}
/** Consulta o período ativo e sincroniza os totais, o gráfico, a tabela e a pesagem da data escolhida. */
async function dashboard(){
  const day=anchor.value
  if(!day)return
  const request=++version
  const {foods,weights,totals,average}=await api('dashboard?period='+period+'&date='+day)
  if(request!==version)return
  view('panel')
  for(const b of $('#periods').children)b.setAttribute('aria-pressed',String(b.dataset.period===period))
  $('#periodTitle').textContent=period==='day'?shortDate(day):period==='year'?day.slice(0,4):
    new Date(day).toLocaleString('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'})
  cards('#summary',totals)
  const groups=buckets(day,foods,weights)
  $('#chartTitle').textContent={day:'Por refeição',month:'Por dia',year:'Por mês'}[period]
  const metric=$('#metric')
  metric.options[4].disabled=period==='day'
  if(period==='day' && metric.value==='weight')metric.value='kcal'
  // Redesenha o gráfico com os dados já carregados para evitar outra chamada à API.
  metric.onchange=()=>draw(groups)
  draw(groups)
  details(groups)
  const latest=weights.at(-1)
  const summary=$('#weightSummary')
  summary.replaceChildren(el('h2',period==='day'?'Peso do dia':'Peso no período'),el('b',kg(average)))
  if(period!=='day')summary.append(el('p',latest?
    'Média de '+weights.length+(weights.length===1?' pesagem':' pesagens')+' · Último registro em '+shortDate(latest.measured_on)+': '+kg(latest.kg):
    'Sem pesagens no período.'))
  // Localiza a medição do dia selecionado para que o formulário edite o peso real, sem usar a média.
  showWeight('#panelWeight',day,weights.find(w=>w.measured_on===day)?.kg)
}
