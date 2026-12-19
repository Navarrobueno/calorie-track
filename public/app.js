const $ = s => document.querySelector(s)
const meals = ['Café da manhã','Almoço','Lanche','Jantar']
const labels = {kcal:'Calorias',carbs:'Carboidratos',protein:'Proteínas',fat:'Gorduras'}
const fmt = n => Number(n).toLocaleString('pt-BR',{maximumFractionDigits:1})
const date = $('#date'), modal = $('dialog'), entry = $('#entry'), access = $('#access')
const notice = $('#notice')
let timer, version=0
function showError(message){
  ;(modal.open?modal:document.body).append(notice)
  notice.textContent=message
  notice.hidden=false
  clearTimeout(timer)
  timer=setTimeout(()=>notice.hidden=true,4500)
}
function el(tag,text,cls=''){
  const node=document.createElement(tag)
  node.textContent=text
  node.className=cls
  return node
}
function button(text,fn){
  const b=el('button',text)
  b.onclick=()=>fn()
  return b
}
function view(id){
  version++
  for(const s of document.querySelectorAll('main section')) s.hidden=s.id!==id
  $('nav').hidden=id==='auth'
  $('#diary').classList.toggle('active',id==='home')
  $('#history').classList.toggle('active',id==='past')
  $('#dashboard').classList.toggle('active',id==='panel')
}
async function api(path,method='GET',data){
  const r=await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
  if(r.status===204)return
  const result=await r.json().catch(()=>({}))
  if(!r.ok){
    if(r.status===401 && path!=='login'){modal.close();view('auth')}
    throw Error(result.error||'Não foi possível concluir a operação.')
  }
  return result
}
window.onunhandledrejection=e=>showError(e.reason.message)
function setDate(d){
  date.value=new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)
}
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
$('#toggle').onclick=()=>screen(mode==='login'?'register':'login')
$('#forgot').onclick=()=>screen('forgot')
function submit(form,action){
  form.onsubmit=async e=>{
    e.preventDefault()
    const b=form.querySelector('.primary')
    b.disabled=true
    try {await action(Object.fromEntries(new FormData(form)))}
    catch(err){showError(err.message)}
    finally{b.disabled=false}
  }
}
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
$('#logout').onclick=async()=>{
  await api('logout','POST')
  location.reload()
}
async function diary(){
  const request=++version
  const {items,totals,weight}=await api('entries?date='+date.value)
  if(request!==version)return
  view('home')
  showWeight('#dailyWeight',date.value,weight)
  cards('#stats',totals)
  $('#meals').replaceChildren(...meals.map(meal=>{
    const box=el('article',''),head=el('div','','row')
    const list=items.filter(r=>r.meal===meal)
    const add=button('+',()=>openEntry(meal))
    add.ariaLabel='Adicionar ao diário · '+meal
    head.append(el('h3',meal),el('strong',fmt(list.reduce((sum,r)=>sum+r.kcal,0))+' kcal'),add)
    box.append(head)
    for(const r of list){
      const line=el('div','','line')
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
date.onchange=()=>{if(date.value)diary()}
for(const [id,n] of [['#prev',-1],['#next',1]]) $(id).onclick=()=>{
  date.valueAsNumber=(date.valueAsNumber||Date.now())+86400000*n
  diary()
}
$('#history').onclick=async()=>{
  const request=++version
  const rows=await api('history')
  if(request!==version)return
  view('past')
  $('#records').replaceChildren(rows.length?'':'Nenhuma refeição registrada.')
  for(const r of rows){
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
function openEntry(meal){
  entry.reset()
  $('#search').reset()
  $('#results').replaceChildren()
  entry.elements.meal.value=meal
  modal.showModal()
}
$('#add').onclick=()=>openEntry(meals[0])
$('#close').onclick=()=>modal.close()
$('#brands').onclick=()=>{
  if($('#search').reportValidity()) runSearch($('#search').elements.q.value,'off').catch(e=>showError(e.message))
}
submit($('#search'),async({q})=>runSearch(q,'taco'))
async function runSearch(q,source){
  const results=$('#results')
  results.textContent='Buscando…'
  try{
    const items=await api('foods?source='+source+'&q='+encodeURIComponent(q))
    results.textContent=items.length?(source==='taco'?'TACO':'Open Food Facts'):
      (source==='taco'?'Sem resultados locais. Tente buscar produtos de marca.':'Nenhum produto com dados completos. Preencha abaixo.')
    for(const item of items){
      results.append(button(item.food+' · '+fmt(item.kcal)+' kcal/100 g',()=>{
        for(const k of Object.keys(item))entry.elements[k].value=item[k]
        results.replaceChildren()
        entry.elements.grams.select()
      }))
    }
  }catch(error){results.textContent=error.message}
}
submit(entry,async data=>{
  for(const k of ['grams',...Object.keys(labels)])data[k]=Number(data[k])
  await api('entries','POST',{...data,date:date.value})
  modal.close()
  await diary()
})
if(resetToken){
  window.history.replaceState(null,'',location.pathname)
  view('auth')
  screen('reset')
}else start().catch(err=>{view('auth');if(err.message!=='Entre para continuar.')showError(err.message)})
const colors=['#b9ee89','#edb85d','#7cb6eb','#e49a90']
function cards(selector,totals){
  $(selector).replaceChildren(...Object.keys(labels).map((k,i)=>{
    const box=el('article','')
    box.style.setProperty('--color',colors[i])
    box.append(el('div',labels[k]),el('b',fmt(totals[k])),i?' g':' kcal')
    return box
  }))
}
const weigh=$('#weigh'), anchor=$('#anchor')
const shortDate=day=>day.split('-').reverse().join('/')
const kg=n=>n==null?'—':n.toLocaleString('pt-BR',{maximumFractionDigits:2})+' kg'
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
async function saveWeight(value){
  const day=weigh.dataset.day
  const request=version
  if(value===null) await api('weight?date='+day,'DELETE')
  else await api('weight','PUT',{date:day,kg:value})
  if(request!==version)return
  if($('#panel').hidden) await diary()
  else await dashboard()
}
submit(weigh,data=>saveWeight(Number(data.kg)))
$('#removeWeight').onclick=()=>{
  if(confirm('Excluir a pesagem de '+shortDate(weigh.dataset.day)+'?'))return saveWeight(null)
}

let period='month'
const metrics={...labels,weight:'Peso'}
for(const [key,name] of Object.entries(metrics)) $('#metric').add(new Option(name,key))
$('#dashboard').onclick=()=>{
  anchor.value=date.value
  return dashboard()
}
anchor.onchange=()=>{if(anchor.value)dashboard()}
for(const b of $('#periods').children)b.onclick=()=>{
  period=b.dataset.period
  return dashboard()
}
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
$('#backPeriod').onclick=()=>movePeriod(-1)
$('#forwardPeriod').onclick=()=>movePeriod(1)

function buckets(day,foods,weights){
  const year=day.slice(0,4), month=day.slice(0,7)
  const last=new Date(month+'-01')
  last.setUTCMonth(last.getUTCMonth()+1,0)
  const count=period==='day'?meals.length:period==='month'?last.getUTCDate():12
  const groups=Array.from({length:count},(_,i)=>{
    const number=String(i+1).padStart(2,'0')
    const key=period==='year'?year+'-'+number:period==='month'?month+'-'+number:meals[i]
    const label=period==='year'?new Date(key+'-01').toLocaleString('pt-BR',{month:'short',timeZone:'UTC'}).replace('.',''):
      period==='month'?number:key
    return {key,label,recorded:false,kcal:0,protein:0,carbs:0,fat:0,weight:null,values:[]}
  })
  const groupFor=s=>groups[Number(s.slice(period==='year'?5:8,period==='year'?7:10))-1]
  for(const food of foods){
    const group=period==='day'?groups[meals.indexOf(food.meal)]:groupFor(food.meal_date)
    group.recorded=true
    for(const k of Object.keys(labels))group[k]+=food[k]
  }
  if(period!=='day'){
    for(const w of weights)groupFor(w.measured_on).values.push(w.kg)
    for(const g of groups)if(g.values.length)g.weight=g.values.reduce((a,b)=>a+b,0)/g.values.length
  }
  return groups
}

function draw(groups){
  const key=$('#metric').value
  const plot=$('#plot')
  const weight=key==='weight'
  const unit=key==='kcal'?' kcal':' g'
  const values=groups.map(g=>weight?g.weight:g.recorded?g[key]:null)
  const max=Math.max(...values)
  plot.replaceChildren()
  $('#hint').textContent=weight && period==='year'?'Média das pesagens de cada mês.':'Selecione uma barra para ver o valor.'
  if(values.every(v=>v===null)){
    $('#hint').textContent=weight?'Nenhuma pesagem neste período.':'Nenhuma refeição neste período.'
    return
  }
  const bars=el('div','','bars')
  groups.forEach((g,i)=>{
    const value=values[i]
    const text=g.label+' · '+(value===null?'Sem registro':weight?kg(value):fmt(value)+unit)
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
  metric.onchange=()=>draw(groups)
  draw(groups)
  details(groups)
  const latest=weights.at(-1)
  const summary=$('#weightSummary')
  summary.replaceChildren(el('h2',period==='day'?'Peso do dia':'Peso no período'),el('b',kg(average)))
  if(period!=='day')summary.append(el('p',latest?
    'Média de '+weights.length+(weights.length===1?' pesagem':' pesagens')+' · Último registro em '+shortDate(latest.measured_on)+': '+kg(latest.kg):
    'Sem pesagens no período.'))
  showWeight('#panelWeight',day,weights.find(w=>w.measured_on===day)?.kg)
}
