require('dotenv/config')
const mysql=require('mysql2/promise')
const {connect,mysqlOptions}=require('../dist/db')
const {startLocalMysql}=require('../dist/local-mysql')

/** Usa uma conexão exclusiva no banco de testes para desfazer os dados de cada cenário. */
async function testDatabase(){
  const database='calorie_track_testes'
  if(process.env.DB_NAME?.toLowerCase()===database)throw Error('Separe o banco da aplicação do banco de testes.')
  await startLocalMysql()
  const connection=await mysql.createConnection({...mysqlOptions(),database})
  try{
    // O MySQL confirma operações de criação de tabelas antes de iniciar a transação de teste.
    const db=await connect(connection)
    await connection.beginTransaction()
    /** Desfaz os registros fictícios mesmo quando uma asserção falha. */
    async function close(){
      try{await connection.rollback()}finally{await connection.end()}
    }
    return {db,close}
  }catch(error){
    await connection.end()
    throw error
  }
}
module.exports={testDatabase}
