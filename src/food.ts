import taco from './taco.json'

/** Padroniza acentos, espaços e maiúsculas para comparar a busca com os nomes do catálogo. */
function normalize(text:string) {
  return text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
    .replace(/[^a-z0-9]+/g,' ').trim()
}
// Guarda uma versão pesquisável de cada nome para evitar repetir a normalização a cada consulta.
const catalog=taco.map(item=>({item,name:normalize(item.food)}))

/** Encontra alimentos da TACO que contenham todos os termos relevantes, em qualquer ordem. */
export function searchLocal(query:string) {
  // Descarta termos muito curtos e preposições que restringiriam buscas como “peito de frango”.
  const words=normalize(query).split(' ').filter(word=>word.length>1 && !['de','da','do'].includes(word))
  if(!words.length) return []
  // Mantém o alimento somente quando cada palavra pesquisada aparece no nome normalizado.
  return catalog.filter(({name})=>words.every(word=>name.includes(word)))
    // Prioriza nomes que começam com o primeiro termo digitado.
    .sort((a,b)=>Number(b.name.startsWith(words[0]))-Number(a.name.startsWith(words[0])))
    // Retorna o item original para preservar a grafia e os acentos na interface.
    .map(({item})=>item)
}

export const nutrients = ['kcal','carbs','protein','fat'] as const
type Nutrition = Record<typeof nutrients[number],number>
/** Confere se cada valor por 100 g é finito, não negativo e está dentro dos limites aceitos. */
export const valid = (n: Nutrition) => nutrients.every(k =>
  Number.isFinite(n[k]) && n[k]>=0 && n[k]<=(k==='kcal'?1000:100))

interface Product {
  product_name?: string
  brands?: string
  nutriments?: Record<string, number>
}

/** Consulta o Open Food Facts com limite de tempo e adapta a resposta ao formato do diário. */
export async function search(query:string) {
  const params = new URLSearchParams({search_terms:query,search_simple:'1',action:'process',
    json:'1', page_size:'30',fields:'product_name,brands,nutriments'})
  const response = await fetch('https://br.openfoodfacts.org/cgi/search.pl?'+params,{
    headers:{'User-Agent':'CalorieTrack/1.0 ('+(process.env.OFF_CONTACT || 'local development')+')'},
    signal: AbortSignal.timeout(12000)
  })
  if (!response.ok) throw Error('OFF '+response.status)
  const data = await response.json() as {products:Product[]}
  // Descarta produtos incompletos e converte a energia de kJ para kcal quando necessário.
  return data.products.flatMap(p=>{
    const n = p.nutriments
    if (!p.product_name || !n) return []
    const food = [p.product_name,p.brands].filter(Boolean).join(' · ').slice(0,200)
    const values = {kcal:n['energy-kcal_100g'] ?? n.energy_100g/4.184,
      carbs:n.carbohydrates_100g, protein:n.proteins_100g, fat:n.fat_100g}
    return valid(values) ? [{food,...values}] : []
  })
}
