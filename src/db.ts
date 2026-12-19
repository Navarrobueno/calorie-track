import mysql from 'mysql2/promise'
import {readFileSync} from 'node:fs'

/** Lê a configuração do MySQL e carrega o certificado da autoridade local quando DB_CA está definido. */
export function mysqlOptions(): mysql.ConnectionOptions {
  const env=process.env
  return {
    host:env.DB_HOST,port:Number(env.DB_PORT||3306),user:env.DB_USER,
    password:env.DB_PASSWORD,database:env.DB_NAME,charset:'utf8mb4',
    ssl:env.DB_CA ? {ca:readFileSync(env.DB_CA),rejectUnauthorized:true} : undefined
  }
}

type Value = string | number
/** Prepara as tabelas no MySQL e permite usar uma conexão isolada nos testes. */
export async function connect(db: mysql.Pool | mysql.Connection = mysql.createPool({...mysqlOptions(),connectionLimit:8})) {
  const [legacy]=await db.query<mysql.RowDataPacket[]>("SHOW TABLES LIKE 'users'")
  if(legacy.length) throw Error('Execute migrations/001_portugues.sql antes de iniciar o servidor.')

  /** Executa comandos de escrita e retorna o identificador criado e a quantidade de linhas afetadas. */
  async function run(sql: string, args: Value[] = []) {
    const [result]=await db.execute<mysql.ResultSetHeader>(sql,args)
    return result
  }

  /** Retorna as linhas da consulta sem os metadados do MySQL. */
  async function rows<T>(sql: string, args: Value[]): Promise<T[]> {
    const [result]=await db.execute(sql,args)
    return result as T[]
  }

  await run(`CREATE TABLE IF NOT EXISTS TB_USUARIOS (
    id INT PRIMARY KEY AUTO_INCREMENT, nome VARCHAR(60) NOT NULL, email VARCHAR(254) UNIQUE NOT NULL,
    hash_senha VARCHAR(100) NOT NULL)`)
  await run(`CREATE TABLE IF NOT EXISTS TB_REGISTROS_ALIMENTARES (
    id INT PRIMARY KEY AUTO_INCREMENT, id_usuario INT NOT NULL, data_refeicao CHAR(10) NOT NULL,
    refeicao VARCHAR(30) NOT NULL, alimento VARCHAR(200) NOT NULL, quantidade_g DOUBLE NOT NULL,
    calorias_kcal DOUBLE NOT NULL, carboidratos_g DOUBLE NOT NULL, proteinas_g DOUBLE NOT NULL, gorduras_g DOUBLE NOT NULL,
    FOREIGN KEY (id_usuario) REFERENCES TB_USUARIOS(id) ON DELETE CASCADE,
    INDEX indice_diario(id_usuario,data_refeicao))`)
  await run(`CREATE TABLE IF NOT EXISTS TB_REDEFINICOES_SENHA (
    id_usuario INT PRIMARY KEY, hash_codigo CHAR(64) UNIQUE NOT NULL,
    expira_em_ms BIGINT NOT NULL, hash_senha_anterior VARCHAR(100) NOT NULL,
    FOREIGN KEY (id_usuario) REFERENCES TB_USUARIOS(id) ON DELETE CASCADE)`)
  await run(`CREATE TABLE IF NOT EXISTS TB_PESOS (
    id_usuario INT NOT NULL, data_pesagem CHAR(10) NOT NULL, peso_kg DOUBLE NOT NULL,
    PRIMARY KEY(id_usuario,data_pesagem),
    FOREIGN KEY (id_usuario) REFERENCES TB_USUARIOS(id) ON DELETE CASCADE)`)
  return {run, rows}
}
export type DB = Awaited<ReturnType<typeof connect>>
